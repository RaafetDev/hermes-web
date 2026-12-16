import type { VoiceLiveHistoryMessage } from "@hermes-web/shared/types";
import { HermesVoiceLiveService } from "./voiceLiveService";
import { decodeVoiceLiveServerEvent, encodeVoiceLiveClientEvent, parseVoiceLiveProtocol, voiceLiveChunkForCommentary } from "./voiceLiveWireCodec";
import {
  VOICE_LIVE_COMMENTARY_LIMIT,
  voiceLiveGreetingInstruction,
  voiceLiveProgressInstruction,
  voiceLiveWrapUpLine,
  type LiveTranscriptFragment,
  type VoiceLiveHandlers,
  type VoiceLiveTransport
} from "./voiceLiveTypes";

export interface GptLiveWebRtcTransportOptions {
  service: HermesVoiceLiveService;
  handlers: VoiceLiveHandlers;
  mediaDevices?: Pick<MediaDevices, "getUserMedia">;
  peerConnectionFactory?: () => RTCPeerConnection;
  audioElement?: HTMLAudioElement;
  audioElementFactory?: () => HTMLAudioElement;
  now?: () => number;
  iceGatherTimeoutMs?: number;
  closeTimeoutMs?: number;
}

async function waitForIceGathering(peer: RTCPeerConnection, timeoutMs: number): Promise<void> {
  if (peer.iceGatheringState === "complete") return;
  await new Promise<void>(resolve => {
    let finished = false;
    const finish = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      peer.removeEventListener("icegatheringstatechange", onStateChange);
      resolve();
    };
    const onStateChange = () => {
      if (peer.iceGatheringState === "complete") finish();
    };
    const timer = setTimeout(finish, timeoutMs);
    peer.addEventListener("icegatheringstatechange", onStateChange);
  });
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** GPT-Live WebRTC transport, including the gateway's negotiated live/frameless data-channel dialect. */
export class GptLiveWebRtcTransport implements VoiceLiveTransport {
  private readonly service: HermesVoiceLiveService;
  private readonly handlers: VoiceLiveHandlers;
  private readonly mediaDevices: Pick<MediaDevices, "getUserMedia"> | undefined;
  private readonly peerConnectionFactory: () => RTCPeerConnection;
  private readonly audioElement: HTMLAudioElement | undefined;
  private readonly audioElementFactory: () => HTMLAudioElement;
  private readonly now: () => number;
  private readonly iceGatherTimeoutMs: number;
  private readonly closeTimeoutMs: number;
  private peer: RTCPeerConnection | null = null;
  private dataChannel: RTCDataChannel | null = null;
  private stream: MediaStream | null = null;
  private started = false;
  private hangingUp = false;
  private finalized = false;
  private released = false;
  private releaseId: string | null = null;
  private protocol: "live" | "frameless_bidi" = "live";
  private greeting = "";
  private greeted = false;
  private relaying = false;
  private heldNote: { delegationId: string | null; text: string } | null = null;
  private counter = 0;
  private closeTimer: ReturnType<typeof setTimeout> | null = null;
  private sessionIdValue: string | null = null;
  private delegationIdValue: string | null = null;
  private readonly transcript: LiveTranscriptFragment[] = [];
  private audio: HTMLAudioElement | null = null;

  constructor(options: GptLiveWebRtcTransportOptions) {
    this.service = options.service;
    this.handlers = options.handlers;
    this.mediaDevices = options.mediaDevices ?? globalThis.navigator?.mediaDevices;
    this.peerConnectionFactory = options.peerConnectionFactory ?? (() => new RTCPeerConnection({ iceServers: [] }));
    this.audioElement = options.audioElement;
    this.audioElementFactory = options.audioElementFactory ?? (() => new Audio());
    this.now = options.now ?? Date.now;
    this.iceGatherTimeoutMs = options.iceGatherTimeoutMs ?? 400;
    this.closeTimeoutMs = options.closeTimeoutMs ?? 15_000;
  }

  get connected(): boolean {
    return this.started && this.dataChannel?.readyState === "open";
  }
  get sessionId(): string | null { return this.sessionIdValue; }
  get activeDelegationId(): string | null { return this.delegationIdValue; }

  contextWindow(): LiveTranscriptFragment[] {
    const cutoff = this.now() - 5 * 60_000;
    return this.transcript.filter(fragment => fragment.endMs >= cutoff).slice(-200);
  }

  userWordsSettled(): boolean { return true; }

  async start(history: readonly VoiceLiveHistoryMessage[]): Promise<void> {
    if (this.peer) throw new Error("GPT-Live session already started");
    if (!this.mediaDevices?.getUserMedia) {
      throw new Error("Microphone capture is unavailable. Use HTTPS and allow microphone access.");
    }
    const peer = this.peerConnectionFactory();
    this.peer = peer;
    try {
      const stream = await this.mediaDevices.getUserMedia({
        audio: { channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
      });
      this.stream = stream;
      if (this.hangingUp || this.finalized) {
        this.stopLocalMedia();
        peer.close();
        return;
      }
      for (const track of stream.getAudioTracks()) peer.addTrack(track, stream);
      const channel = peer.createDataChannel("oai-events");
      this.dataChannel = channel;
      channel.onmessage = event => this.handleServerEvent(String(event.data));
      channel.onclose = () => { if (!this.finalized) this.finish("connection_lost"); };
      peer.ontrack = event => this.attachRemoteAudio(event);
      peer.onconnectionstatechange = () => {
        if (!this.finalized && (peer.connectionState === "failed" || peer.connectionState === "disconnected")) {
          this.finish("connection_lost");
        }
      };
      peer.oniceconnectionstatechange = () => {
        if (!this.finalized && (peer.iceConnectionState === "failed" || peer.iceConnectionState === "disconnected")) {
          this.finish("connection_lost");
        }
      };

      const offer = await peer.createOffer();
      await peer.setLocalDescription(offer);
      await waitForIceGathering(peer, this.iceGatherTimeoutMs);
      if (this.finalized || this.hangingUp) {
        peer.close();
        return;
      }
      const sdp = peer.localDescription?.sdp ?? offer.sdp ?? "";
      if (!sdp) throw new Error("Browser did not produce a WebRTC SDP offer.");
      const response = await this.service.createSession("gpt-live", {
        sdp,
        history: history.length ? [...history] : undefined
      });
      this.releaseId = response.release_id?.trim() || null;
      if (this.finalized || this.hangingUp) {
        this.triggerReleaseOnce();
        peer.close();
        return;
      }
      const answer = response.transport?.sdp;
      if (!response.ok || !answer?.trim()) throw new Error("GPT-Live session creation failed.");
      this.sessionIdValue = response.session?.id ?? null;
      this.protocol = parseVoiceLiveProtocol(response.protocol);
      this.greeting = response.greeting?.trim() ?? "";
      if (response.auth_fallback) this.handlers.onAuthFallback?.(response.auth_fallback);
      await peer.setRemoteDescription({ type: "answer", sdp: answer });
    } catch (error) {
      this.triggerReleaseOnce();
      this.cleanupPeer();
      if (this.finalized) return;
      throw error;
    }
  }

  think(delegationId: string | null, content: string): void {
    const text = content.replace(/\s+/g, " ").trim().slice(0, VOICE_LIVE_COMMENTARY_LIMIT);
    if (text) this.heldNote = { delegationId, text };
  }

  speak(delegationId: string | null, content: string): void {
    this.relaying = true;
    this.appendCommentary(delegationId, content);
  }

  progress(delegationId: string | null, note: string | null): void {
    this.relaying = false;
    this.appendThinking(delegationId, voiceLiveProgressInstruction(note).slice(0, VOICE_LIVE_COMMENTARY_LIMIT));
  }

  wrapUp(delegationId: string | null, _fullAnswer: string, remainingItems: number): void {
    this.speak(delegationId, voiceLiveWrapUpLine(remainingItems));
  }

  instruct(content: string): void {
    const text = content.trim().slice(0, VOICE_LIVE_COMMENTARY_LIMIT);
    if (text) this.sendEvent({ type: "session.instructions.append", event_id: this.nextEventId("instr"), content: text });
  }

  setMuted(muted: boolean): void {
    this.stream?.getAudioTracks().forEach(track => { track.enabled = !muted; });
    this.sendEvent({ type: muted ? "session.input_audio.mute" : "session.input_audio.unmute", event_id: this.nextEventId(muted ? "mute" : "unmute") });
  }

  dropQueuedSpeech(): void {
    this.heldNote = null;
    this.relaying = false;
  }

  close(): void {
    if (this.finalized || this.hangingUp) return;
    this.hangingUp = true;
    this.stopLocalMedia();
    this.triggerReleaseOnce();
    if (!this.sendEvent({ type: "session.close", event_id: this.nextEventId("close") })) {
      this.finish("close_requested");
      return;
    }
    this.closeTimer = setTimeout(() => this.finish("close_requested"), this.closeTimeoutMs);
  }

  private attachRemoteAudio(event: RTCTrackEvent): void {
    this.audio = this.audioElement ?? this.audio ?? this.audioElementFactory();
    const audio = this.audio;
    audio.autoplay = true;
    audio.playsInline = true;
    const remoteStream = event.streams[0] ?? new MediaStream([event.track]);
    audio.srcObject = remoteStream;
    event.track.onunmute = () => this.handlers.onSpeakingChange?.(true);
    event.track.onmute = () => this.handlers.onSpeakingChange?.(false);
    event.track.onended = () => this.handlers.onSpeakingChange?.(false);
    void audio.play().catch(() => this.handlers.onError("Tap the page to allow Live Voice audio playback.", false));
  }

  private handleServerEvent(raw: string): void {
    let parsed: unknown;
    try { parsed = JSON.parse(raw); } catch { return; }
    if (!isRecord(parsed)) return;
    const event = decodeVoiceLiveServerEvent(parsed);
    const type = typeof event.type === "string" ? event.type : "";
    if (this.hangingUp && type !== "session.closed") return;
    if (type === "session.started") {
      const session = isRecord(event.session) ? event.session : null;
      if (!this.greeted && this.greeting) {
        this.greeted = true;
        this.appendCommentary(null, voiceLiveGreetingInstruction(this.greeting));
      }
      this.started = true;
      if (typeof session?.id === "string" && session.id) this.sessionIdValue = session.id;
      return;
    }
    if (type === "session.input_transcript.delta" || type === "session.output_transcript.delta") {
      this.handleTranscript(type, event);
      return;
    }
    if (type === "session.delegation.created") {
      const delegation = isRecord(event.delegation) ? event.delegation : null;
      const id = typeof delegation?.id === "string" ? delegation.id : null;
      if (id) {
        this.delegationIdValue = id;
        void this.handlers.onDelegation(id, this.contextWindow(), null);
      }
      return;
    }
    if (type === "error") {
      const detail = isRecord(event.error) ? event.error : null;
      const code = typeof detail?.code === "string" ? detail.code : "";
      if (code === "context_injection_incomplete") return;
      this.handlers.onError(typeof detail?.message === "string" ? detail.message : "GPT-Live error", false);
      return;
    }
    if (type === "session.closed") {
      const usage = isRecord(event.usage) && typeof event.usage.seconds === "number" ? event.usage.seconds : null;
      this.finish(typeof event.reason === "string" ? event.reason : "closed", usage);
    }
  }

  private handleTranscript(type: string, event: Record<string, unknown>): void {
    const isUser = type === "session.input_transcript.delta";
    const fragment: LiveTranscriptFragment = {
      speaker: isUser ? "user" : "assistant",
      text: typeof event.delta === "string" ? event.delta : "",
      startMs: typeof event.start_ms === "number" ? event.start_ms : this.now(),
      endMs: typeof event.end_ms === "number" ? event.end_ms : this.now(),
      relayed: !isUser && this.relaying
    };
    this.transcript.push(fragment);
    if (this.transcript.length > 2_000) this.transcript.splice(0, this.transcript.length - 1_500);
    if (isUser && fragment.text.trim()) {
      this.relaying = false;
      this.deliverHeldNote();
    }
    this.handlers.onTranscript?.(fragment);
  }

  private deliverHeldNote(): void {
    const note = this.heldNote;
    this.heldNote = null;
    if (note) this.appendThinking(note.delegationId, note.text);
  }

  private appendThinking(delegationId: string | null, content: string): void {
    this.sendEvent({
      type: "session.thinking.append",
      event_id: this.nextEventId("think"),
      ...(delegationId ? { delegation_id: delegationId } : {}),
      content
    });
  }

  private appendCommentary(delegationId: string | null, content: string): void {
    for (const chunk of voiceLiveChunkForCommentary(content)) {
      this.sendEvent({
        type: "session.commentary.append",
        event_id: this.nextEventId("say"),
        ...(delegationId ? { delegation_id: delegationId } : {}),
        content: chunk
      });
    }
  }

  private sendEvent(event: Record<string, unknown>): boolean {
    const channel = this.dataChannel;
    if (!channel || channel.readyState !== "open") return false;
    let sent = false;
    for (const frame of encodeVoiceLiveClientEvent(this.protocol, event)) {
      try { channel.send(JSON.stringify(frame)); sent = true; } catch { return sent; }
    }
    return sent;
  }

  private nextEventId(prefix: string): string {
    this.counter++;
    return `${prefix}_${this.counter}`;
  }

  private triggerReleaseOnce(): void {
    const id = this.releaseId;
    if (!id || this.released) return;
    this.released = true;
    void this.service.releaseSession("gpt-live", id).catch(() => undefined);
  }

  private stopLocalMedia(): void {
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
  }

  private cleanupPeer(): void {
    if (this.closeTimer !== null) clearTimeout(this.closeTimer);
    this.closeTimer = null;
    const channel = this.dataChannel;
    this.dataChannel = null;
    if (channel) {
      channel.onmessage = null;
      channel.onclose = null;
      try { channel.close(); } catch { /* already closed */ }
    }
    const peer = this.peer;
    this.peer = null;
    if (peer) {
      peer.ontrack = null;
      peer.onconnectionstatechange = null;
      peer.oniceconnectionstatechange = null;
      try { peer.close(); } catch { /* already closed */ }
    }
    this.stopLocalMedia();
    const audio = this.audio ?? this.audioElement;
    if (audio) {
      audio.pause();
      audio.srcObject = null;
      this.audio = null;
    }
  }

  private finish(reason: string, usageSeconds: number | null = null): void {
    if (this.finalized) return;
    this.finalized = true;
    this.triggerReleaseOnce();
    this.cleanupPeer();
    this.handlers.onClosed(reason, usageSeconds);
  }
}
