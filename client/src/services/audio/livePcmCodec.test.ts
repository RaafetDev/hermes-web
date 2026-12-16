import { describe, expect, it } from "vitest";
import {
  PlaybackBargeInTracker,
  decodePcm16Le,
  encodePcm16Le,
  pcm16DurationMs,
  pcm16FromBase64,
  pcm16ToBase64,
  resamplePcm16,
  rmsLevel,
  rmsLevelLe
} from "./livePcmCodec";

describe("livePcmCodec", () => {
  it("encodes and decodes signed PCM16 little-endian samples", () => {
    const samples = Int16Array.from([-32768, -1, 0, 1, 32767]);
    const bytes = encodePcm16Le(samples);
    expect([...bytes]).toEqual([0, 128, 255, 255, 0, 0, 1, 0, 255, 127]);
    expect([...decodePcm16Le(bytes)]).toEqual([...samples]);
  });

  it("ignores a trailing odd byte and accepts ArrayBuffer input", () => {
    const bytes = Uint8Array.from([0x34, 0x12, 0xff]);
    expect([...decodePcm16Le(bytes)]).toEqual([0x1234]);
    expect([...decodePcm16Le(bytes.buffer)]).toEqual([0x1234]);
  });

  it("resamples with linear interpolation and preserves the source when rates match", () => {
    expect([...resamplePcm16([0, 1000, 2000], 2, 4)]).toEqual([0, 500, 1000, 1500, 2000, 2000]);
    const original = Int16Array.from([-1, 2, 3]);
    const copy = resamplePcm16(original, 48_000, 48_000);
    expect([...copy]).toEqual([...original]);
    expect(copy).not.toBe(original);
  });

  it("clamps interpolated samples and rejects invalid sample rates", () => {
    expect([...resamplePcm16([32767, -32768], 2, 4)]).toEqual([32767, 0, -16384, -32768]);
    expect(() => resamplePcm16([1], 0, 24_000)).toThrow(/positive integers/);
  });

  it("round-trips base64 PCM bytes and rejects malformed data", () => {
    const bytes = Uint8Array.from([0, 1, 127, 128, 255]);
    const encoded = pcm16ToBase64(bytes);
    expect([...pcm16FromBase64(encoded)]).toEqual([...bytes]);
    expect(() => pcm16FromBase64("not base64!")).toThrow(/base64/);
  });

  it("computes PCM duration and normalized RMS levels", () => {
    expect(pcm16DurationMs(48 * 2, 24_000)).toBe(2);
    expect(pcm16DurationMs(-1)).toBe(0);
    expect(rmsLevel([])).toBe(0);
    expect(rmsLevel([32767, 32767])).toBeCloseTo(32767 / 32768, 5);
    expect(rmsLevelLe(encodePcm16Le([0, 32767]))).toBeCloseTo(Math.sqrt((32767 ** 2) / 2) / 32768, 5);
  });
});

describe("PlaybackBargeInTracker", () => {
  it("tracks queued audio, played frames and the heard duration at interruption", () => {
    const tracker = new PlaybackBargeInTracker();
    tracker.enqueueMs(500);
    tracker.enqueueMs(250);
    tracker.advancePlayedFrames(2_400, 24_000);
    expect(tracker.queuedMs).toBe(750);
    expect(tracker.playedMs).toBe(100);
    expect(tracker.heardMs).toBe(100);
    expect(tracker.interruptAndReset()).toBe(100);
    expect(tracker.queuedMs).toBe(0);
    expect(tracker.playedMs).toBe(0);
  });

  it("never counts more playback than was queued", () => {
    const tracker = new PlaybackBargeInTracker();
    tracker.enqueueMs(25);
    tracker.advancePlayedMs(100);
    expect(tracker.heardMs).toBe(25);
    tracker.advancePlayedMs(-1);
    expect(tracker.heardMs).toBe(25);
  });
});
