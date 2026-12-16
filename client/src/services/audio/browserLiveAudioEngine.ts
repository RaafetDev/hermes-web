import {
  PlaybackBargeInTracker,
  decodePcm16Le,
  encodePcm16Le,
  pcm16DurationMs,
  resamplePcm16,
  rmsLevel,
  rmsLevelLe
} from "./livePcmCodec";

export interface BrowserLiveAudioEngineOptions {
  mediaDevices?: Pick<MediaDevices, "getUserMedia">;
  audioContextFactory?: () => AudioContext;
  captureBufferSize?: number;
}

interface ScheduledPlayback {
  source: AudioBufferSourceNode;
  startAt: number;
  durationMs: number;
  countedMs: number;
  onLevel: (level: number) => void;
}

class BrowserPlaybackBargeInTracker extends PlaybackBargeInTracker {
  constructor(private readonly sync: () => void) { super(); }
  override get playedMs(): number { this.sync(); return super.playedMs; }
  override get heardMs(): number { this.sync(); return super.heardMs; }
  override interruptAndReset(): number { this.sync(); return super.interruptAndReset(); }
}

function defaultAudioContextFactory(): AudioContext {
  const scope = globalThis as typeof globalThis & { webkitAudioContext?: typeof AudioContext };
  const AudioContextConstructor = globalThis.AudioContext ?? scope.webkitAudioContext;
  if (!AudioContextConstructor) throw new Error("This browser does not support Web Audio.");
  return new AudioContextConstructor({ latencyHint: "interactive" });
}

function floatSamplesToPcm16(input: Float32Array): Int16Array {
  const output = new Int16Array(input.length);
  for (let index = 0; index < input.length; index++) {
    const sample = Math.max(-1, Math.min(1, input[index] ?? 0));
    output[index] = Math.round(sample < 0 ? sample * 32768 : sample * 32767);
  }
  return output;
}

/**
 * Browser full-duplex PCM engine. Capture requires HTTPS and an active tab; unlike Android it
 * cannot promise a foreground microphone service, lock-screen call controls or background lifetime.
 */
export class BrowserLiveAudioEngine {
  readonly playback: PlaybackBargeInTracker;

  private readonly mediaDevices: Pick<MediaDevices, "getUserMedia"> | undefined;
  private readonly audioContextFactory: () => AudioContext;
  private readonly captureBufferSize: number;
  private context: AudioContext | null = null;
  private stream: MediaStream | null = null;
  private inputSource: MediaStreamAudioSourceNode | null = null;
  private processor: ScriptProcessorNode | null = null;
  private silentGain: GainNode | null = null;
  private readonly scheduled = new Map<AudioBufferSourceNode, ScheduledPlayback>();
  private nextPlaybackTime = 0;
  private muted = false;
  private closed = false;

  constructor(options: BrowserLiveAudioEngineOptions = {}) {
    this.mediaDevices = options.mediaDevices ?? globalThis.navigator?.mediaDevices;
    this.audioContextFactory = options.audioContextFactory ?? defaultAudioContextFactory;
    this.playback = new BrowserPlaybackBargeInTracker(() => this.syncPlaybackProgress());
    this.captureBufferSize = options.captureBufferSize ?? 1024;
    if (![256, 512, 1024, 2048, 4096, 8192, 16384].includes(this.captureBufferSize)) {
      throw new RangeError("Capture buffer size is not supported by ScriptProcessorNode.");
    }
  }

  async startCapture(
    targetSampleRate: number,
    onChunk: (bytes: Uint8Array) => void,
    onMicLevel: (level: number) => void
  ): Promise<void> {
    if (this.closed) throw new Error("Live audio engine is closed.");
    if (!Number.isInteger(targetSampleRate) || targetSampleRate <= 0) {
      throw new RangeError("Target sample rate must be a positive integer.");
    }
    this.stopCapture();
    if (!this.mediaDevices?.getUserMedia) {
      throw new Error("Microphone capture is unavailable. Use HTTPS and a browser that supports mediaDevices.");
    }
    const stream = await this.mediaDevices.getUserMedia({
      audio: {
        channelCount: { ideal: 1 },
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true
      }
    });
    try {
      const context = this.context ?? (this.context = this.audioContextFactory());
      if (context.state === "closed") throw new Error("Audio context is closed.");
      if (context.state !== "running") await context.resume();
      const source = context.createMediaStreamSource(stream);
      const processor = context.createScriptProcessor(this.captureBufferSize, 1, 1);
      const silentGain = context.createGain();
      silentGain.gain.value = 0;
      processor.onaudioprocess = event => {
        if (this.muted || this.closed) {
          onMicLevel(0);
          return;
        }
        const floatInput = event.inputBuffer.getChannelData(0);
        const nativePcm = floatSamplesToPcm16(floatInput);
        const targetPcm = resamplePcm16(nativePcm, context.sampleRate, targetSampleRate);
        const bytes = encodePcm16Le(targetPcm);
        onChunk(bytes);
        onMicLevel(rmsLevel(targetPcm));
      };
      source.connect(processor);
      processor.connect(silentGain);
      silentGain.connect(context.destination);
      this.stream = stream;
      this.inputSource = source;
      this.processor = processor;
      this.silentGain = silentGain;
    } catch (error) {
      stream.getTracks().forEach(track => track.stop());
      throw error;
    }
  }

  stopCapture(): void {
    if (this.processor) {
      this.processor.onaudioprocess = null;
      try { this.processor.disconnect(); } catch { /* already disconnected */ }
    }
    if (this.inputSource) {
      try { this.inputSource.disconnect(); } catch { /* already disconnected */ }
    }
    if (this.silentGain) {
      try { this.silentGain.disconnect(); } catch { /* already disconnected */ }
    }
    this.processor = null;
    this.inputSource = null;
    this.silentGain = null;
    this.stream?.getTracks().forEach(track => track.stop());
    this.stream = null;
  }

  enqueuePlayback(pcmBytes: Uint8Array, onLevel: (level: number) => void = () => undefined): void {
    if (this.closed || pcmBytes.length === 0) return;
    const context = this.context ?? (this.context = this.audioContextFactory());
    if (context.state === "closed") return;
    const samples = decodePcm16Le(pcmBytes);
    if (!samples.length) return;
    const durationMs = pcm16DurationMs(pcmBytes.length);
    const buffer = context.createBuffer(1, samples.length, 24_000);
    const channel = buffer.getChannelData(0);
    for (let index = 0; index < samples.length; index++) channel[index] = (samples[index] ?? 0) / 32768;
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    const startAt = Math.max(context.currentTime + 0.01, this.nextPlaybackTime);
    this.nextPlaybackTime = startAt + samples.length / 24_000;
    const item: ScheduledPlayback = { source, startAt, durationMs, countedMs: 0, onLevel };
    this.scheduled.set(source, item);
    this.playback.enqueueMs(durationMs);
    onLevel(rmsLevelLe(pcmBytes));
    source.onended = () => {
      const current = this.scheduled.get(source);
      if (!current) return;
      this.syncPlaybackProgress();
      this.playback.advancePlayedMs(current.durationMs - current.countedMs);
      current.countedMs = current.durationMs;
      current.onLevel(0);
      this.scheduled.delete(source);
      try { source.disconnect(); } catch { /* already disconnected */ }
      if (this.scheduled.size === 0) this.nextPlaybackTime = context.currentTime;
    };
    source.start(startAt);
  }

  /** Stop queued output and reset the barge-in ledger after callers snapshot heardMs. */
  flushPlayback(): void {
    const context = this.context;
    this.syncPlaybackProgress();
    for (const [source, item] of [...this.scheduled]) {
      this.scheduled.delete(source);
      item.onLevel(0);
      try { source.stop(); } catch { /* already ended */ }
      try { source.disconnect(); } catch { /* already disconnected */ }
    }
    this.nextPlaybackTime = context?.currentTime ?? 0;
    this.playback.reset();
  }

  private syncPlaybackProgress(): void {
    const context = this.context;
    if (!context || this.scheduled.size === 0) return;
    for (const item of this.scheduled.values()) {
      const elapsedMs = Math.max(0, Math.min(item.durationMs, (context.currentTime - item.startAt) * 1000));
      const deltaMs = Math.max(0, elapsedMs - item.countedMs);
      if (deltaMs > 0) {
        this.playback.advancePlayedMs(deltaMs);
        item.countedMs = elapsedMs;
      }
    }
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
  }

  async close(): Promise<void> {
    if (this.closed) return;
    this.closed = true;
    this.stopCapture();
    this.flushPlayback();
    const context = this.context;
    this.context = null;
    if (context && context.state !== "closed") await context.close();
  }
}

export { floatSamplesToPcm16 };
