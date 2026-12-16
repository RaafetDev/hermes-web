import { describe, expect, it, vi } from "vitest";
import { BrowserLiveAudioEngine, floatSamplesToPcm16 } from "./browserLiveAudioEngine";

function makeFakeContext() {
  let processor: { onaudioprocess: ((event: AudioProcessingEvent) => void) | null; connect: () => void; disconnect: () => void } | null = null;
  const sources: Array<{ start: (when?: number) => void; stop: () => void; disconnect: () => void; onended: (() => void) | null }> = [];
  const context = {
    state: "running",
    sampleRate: 48_000,
    currentTime: 0,
    destination: {},
    resume: vi.fn(async () => undefined),
    close: vi.fn(async () => undefined),
    createMediaStreamSource: vi.fn(() => ({ connect: vi.fn(), disconnect: vi.fn() })),
    createScriptProcessor: vi.fn(() => {
      processor = { onaudioprocess: null, connect: vi.fn(), disconnect: vi.fn() };
      return processor;
    }),
    createGain: vi.fn(() => ({ gain: { value: 1 }, connect: vi.fn(), disconnect: vi.fn() })),
    createBuffer: vi.fn((_channels: number, length: number) => {
      const channel = new Float32Array(length);
      return { getChannelData: () => channel };
    }),
    createBufferSource: vi.fn(() => {
      const source = {
        start: vi.fn(),
        connect: vi.fn(),
        stop: vi.fn(() => source.onended?.()),
        disconnect: vi.fn(),
        onended: null as (() => void) | null
      };
      sources.push(source);
      return source;
    })
  };
  return {
    context: context as unknown as AudioContext,
    get processor() { return processor; },
    sources,
    raw: context
  };
}

function fakeStream() {
  const stop = vi.fn();
  return { stream: { getTracks: () => [{ stop }] } as unknown as MediaStream, stop };
}

describe("floatSamplesToPcm16", () => {
  it("clamps normalized float samples and converts them to signed PCM16", () => {
    expect([...floatSamplesToPcm16(new Float32Array([-1, -0.5, 0, 0.5, 1, 2]))])
      .toEqual([-32768, -16384, 0, 16384, 32767, 32767]);
  });
});

describe("BrowserLiveAudioEngine", () => {
  it("captures microphone PCM, resamples to the vendor rate and reports mic levels", async () => {
    const fake = makeFakeContext();
    const media = fakeStream();
    const getUserMedia = vi.fn(async () => media.stream);
    const engine = new BrowserLiveAudioEngine({
      mediaDevices: { getUserMedia } as unknown as MediaDevices,
      audioContextFactory: () => fake.context,
      captureBufferSize: 1024
    });
    const chunks: Uint8Array[] = [];
    const levels: number[] = [];
    await engine.startCapture(24_000, chunk => chunks.push(chunk), level => levels.push(level));
    expect(getUserMedia).toHaveBeenCalledWith({
      audio: { channelCount: { ideal: 1 }, echoCancellation: true, noiseSuppression: true, autoGainControl: true }
    });
    fake.processor!.onaudioprocess!({
      inputBuffer: { getChannelData: () => new Float32Array([0, 0.5, -0.5, 1]) }
    } as unknown as AudioProcessingEvent);
    expect(chunks).toHaveLength(1);
    expect(chunks[0]!.length).toBe(4);
    expect(levels[0]).toBeGreaterThan(0);
    engine.setMuted(true);
    fake.processor!.onaudioprocess!({
      inputBuffer: { getChannelData: () => new Float32Array([1, 1, 1, 1]) }
    } as unknown as AudioProcessingEvent);
    expect(chunks).toHaveLength(1);
    expect(levels.at(-1)).toBe(0);
    engine.stopCapture();
    expect(media.stop).toHaveBeenCalledOnce();
    await engine.close();
  });

  it("queues PCM playback, accounts for heard audio at barge-in and flushes scheduled sources", () => {
    const fake = makeFakeContext();
    const engine = new BrowserLiveAudioEngine({ audioContextFactory: () => fake.context });
    const levels: number[] = [];
    const pcm = new Uint8Array(24_000 / 10 * 2);
    pcm.fill(0xff);
    engine.enqueuePlayback(pcm, level => levels.push(level));
    expect(engine.playback.queuedMs).toBe(100);
    expect(levels[0]).toBeGreaterThan(0);
    fake.raw.currentTime = 0.06;
    const heard = engine.playback.heardMs;
    engine.flushPlayback();
    expect(heard).toBeCloseTo(50, 0);
    expect(fake.sources[0]!.stop).toHaveBeenCalledOnce();
    expect(engine.playback.queuedMs).toBe(0);
    expect(levels.at(-1)).toBe(0);
  });

  it("advances the playback ledger when a scheduled source ends naturally", () => {
    const fake = makeFakeContext();
    const engine = new BrowserLiveAudioEngine({ audioContextFactory: () => fake.context });
    const pcm = new Uint8Array(24_000 / 10 * 2);
    engine.enqueuePlayback(pcm);
    fake.sources[0]!.onended?.();
    expect(engine.playback.heardMs).toBe(100);
  });

  it("fails with a clear message when microphone capture is unavailable", async () => {
    const engine = new BrowserLiveAudioEngine({ mediaDevices: undefined, audioContextFactory: () => makeFakeContext().context });
    await expect(engine.startCapture(16_000, () => undefined, () => undefined)).rejects.toThrow(/Microphone capture is unavailable/);
    await engine.close();
  });

  it("closes the audio context and rejects future capture", async () => {
    const fake = makeFakeContext();
    const engine = new BrowserLiveAudioEngine({ audioContextFactory: () => fake.context });
    engine.enqueuePlayback(new Uint8Array([0, 0]));
    await engine.close();
    expect(fake.raw.close).toHaveBeenCalledOnce();
    await expect(engine.startCapture(16_000, () => undefined, () => undefined)).rejects.toThrow(/closed/);
  });
});
