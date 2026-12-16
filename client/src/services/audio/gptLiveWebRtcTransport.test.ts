import { describe, expect, it, vi } from "vitest";
import type { HermesVoiceLiveService } from "./voiceLiveService";
import { GptLiveWebRtcTransport } from "./gptLiveWebRtcTransport";

class FakeDataChannel {
  readyState: RTCDataChannelState = "connecting";
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: Event) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  readonly send = vi.fn((_data: string) => undefined);
  readonly close = vi.fn(() => { this.readyState = "closed"; this.onclose?.({} as Event); });
  open(): void { this.readyState = "open"; this.onopen?.({} as Event); }
  message(value: unknown): void { this.onmessage?.({ data: JSON.stringify(value) } as MessageEvent); }
}

class FakePeer {
  connectionState: RTCPeerConnectionState = "new";
  iceConnectionState: RTCIceConnectionState = "new";
  iceGatheringState: RTCIceGatheringState = "complete";
  localDescription: RTCSessionDescriptionInit | null = null;
  ontrack: ((event: RTCTrackEvent) => void) | null = null;
  onconnectionstatechange: (() => void) | null = null;
  oniceconnectionstatechange: (() => void) | null = null;
  readonly channel = new FakeDataChannel();
  readonly addTrack = vi.fn();
  readonly createOffer = vi.fn(async () => ({ type: "offer" as const, sdp: "offer-sdp\r\n" }));
  readonly setLocalDescription = vi.fn(async (description: RTCSessionDescriptionInit) => { this.localDescription = description; });
  readonly setRemoteDescription = vi.fn(async (_description: RTCSessionDescriptionInit) => undefined);
  readonly createDataChannel = vi.fn(() => this.channel);
  readonly close = vi.fn(() => { this.connectionState = "closed"; });
  addEventListener(): void {}
  removeEventListener(): void {}
}

function fixture(response: Record<string, unknown> = {
  ok: true, engine: "gpt-live", release_id: "release-1", protocol: "live",
  greeting: "Hello", session: { id: "session-1" }, transport: { type: "answer", sdp: "answer-sdp" }
}) {
  const peer = new FakePeer();
  const track = { enabled: true, stop: vi.fn(), onmute: null, onunmute: null, onended: null };
  const stream = {
    getAudioTracks: () => [track],
    getTracks: () => [track]
  };
  const mediaDevices = { getUserMedia: vi.fn(async () => stream) };
  const audio = { autoplay: false, playsInline: false, srcObject: null as MediaStream | null, play: vi.fn(async () => undefined), pause: vi.fn() };
  const service = {
    createSession: vi.fn(async () => response),
    releaseSession: vi.fn(async () => ({ ok: true, outcome: "confirmed" }))
  };
  const handlers = {
    onDelegation: vi.fn(),
    onError: vi.fn(),
    onClosed: vi.fn(),
    onTranscript: vi.fn(),
    onAuthFallback: vi.fn(),
    onSpeakingChange: vi.fn()
  };
  const transport = new GptLiveWebRtcTransport({
    service: service as unknown as HermesVoiceLiveService,
    handlers,
    mediaDevices: mediaDevices as unknown as MediaDevices,
    peerConnectionFactory: () => peer as unknown as RTCPeerConnection,
    audioElement: audio as unknown as HTMLAudioElement
  });
  return { transport, peer, track, mediaDevices, service, handlers, audio };
}

describe("GptLiveWebRtcTransport", () => {
  it("creates an SDP session, starts on session.started and handles transcripts/delegation", async () => {
    const f = fixture();
    const history = [{ type: "message", role: "user", content: [{ type: "input_text", text: "hello" }] }];
    await f.transport.start(history);
    expect(f.service.createSession).toHaveBeenCalledWith("gpt-live", { sdp: "offer-sdp\r\n", history });
    expect(f.peer.setRemoteDescription).toHaveBeenCalledWith({ type: "answer", sdp: "answer-sdp" });
    expect(f.mediaDevices.getUserMedia).toHaveBeenCalledOnce();
    f.peer.channel.open();
    f.peer.channel.message({ type: "session.started", session: { id: "session-live" } });
    expect(f.transport.connected).toBe(true);
    expect(f.transport.sessionId).toBe("session-live");
    f.peer.channel.message({ type: "session.input_transcript.delta", delta: "do this", start_ms: Date.now(), end_ms: Date.now() });
    expect(f.handlers.onTranscript).toHaveBeenCalledWith(expect.objectContaining({ speaker: "user", text: "do this" }));
    f.peer.channel.message({ type: "session.delegation.created", delegation: { id: "delegation-1" } });
    expect(f.handlers.onDelegation).toHaveBeenCalledWith("delegation-1", expect.any(Array), null);
    f.peer.channel.send.mockClear();
    f.transport.speak("delegation-1", "Working now.");
    expect(JSON.parse(f.peer.channel.send.mock.calls[0]![0])).toMatchObject({
      type: "session.commentary.append", delegation_id: "delegation-1", content: "Working now."
    });
  });

  it("maps commentary and mute controls to the frameless subscription protocol", async () => {
    const f = fixture({ ok: true, engine: "gpt-live", release_id: "r2", protocol: "frameless_bidi", transport: { sdp: "answer" } });
    await f.transport.start([]);
    f.peer.channel.open();
    f.peer.channel.message({ type: "session.started" });
    f.transport.speak(null, "Hello there.");
    f.transport.setMuted(true);
    const sent = f.peer.channel.send.mock.calls.map(call => JSON.parse(call[0]));
    expect(sent[0]).toMatchObject({ type: "session.context.append", channel: "speakable", content: [{ text: "Hello there." }] });
    expect(sent[1]).toMatchObject({ type: "input_audio.pause" });
    expect(f.track.enabled).toBe(false);
  });

  it("releases the billed session once and closes media after session.closed", async () => {
    const f = fixture();
    await f.transport.start([]);
    f.peer.channel.open();
    f.peer.channel.message({ type: "session.started" });
    f.transport.close();
    expect(f.service.releaseSession).toHaveBeenCalledWith("gpt-live", "release-1");
    expect(f.track.stop).toHaveBeenCalledOnce();
    f.peer.channel.message({ type: "session.closed", reason: "closed", usage: { seconds: 4 } });
    expect(f.handlers.onClosed).toHaveBeenCalledWith("closed", 4);
    expect(f.peer.close).toHaveBeenCalledOnce();
    expect(f.service.releaseSession).toHaveBeenCalledOnce();
  });

  it("fails clearly when microphone permission is unavailable", async () => {
    const f = fixture();
    const transport = new GptLiveWebRtcTransport({
      service: f.service as unknown as HermesVoiceLiveService,
      handlers: f.handlers,
      mediaDevices: undefined,
      peerConnectionFactory: () => f.peer as unknown as RTCPeerConnection
    });
    await expect(transport.start([])).rejects.toThrow(/Microphone capture is unavailable/);
    expect(f.service.createSession).not.toHaveBeenCalled();
  });

  it("releases a session if the peer closes before the broker answer is applied", async () => {
    const f = fixture();
    f.peer.setRemoteDescription.mockRejectedValueOnce(new Error("bad answer"));
    await expect(f.transport.start([])).rejects.toThrow("bad answer");
    expect(f.service.releaseSession).toHaveBeenCalledWith("gpt-live", "release-1");
    expect(f.peer.close).toHaveBeenCalledOnce();
  });
});
