/** Mono signed 16-bit little-endian PCM helpers shared by the browser live transports. */
export const LIVE_PLAYBACK_SAMPLE_RATE = 24_000;

export function resamplePcm16(input: ArrayLike<number>, fromRate: number, toRate: number): Int16Array {
  if (!Number.isInteger(fromRate) || !Number.isInteger(toRate) || fromRate <= 0 || toRate <= 0) {
    throw new RangeError(`Sample rates must be positive integers: ${fromRate} -> ${toRate}`);
  }
  if (input.length === 0) return new Int16Array(0);
  if (fromRate === toRate) return Int16Array.from(input);
  const outputSize = Math.max(1, Math.floor((input.length * toRate + fromRate / 2) / fromRate));
  const output = new Int16Array(outputSize);
  const step = fromRate / toRate;
  const lastIndex = input.length - 1;
  for (let index = 0; index < outputSize; index++) {
    const position = index * step;
    const base = Math.floor(position);
    if (base >= lastIndex) {
      output[index] = clampPcm16(input[lastIndex] ?? 0);
    } else {
      const fraction = position - base;
      const left = Number(input[base] ?? 0);
      const right = Number(input[base + 1] ?? left);
      output[index] = clampPcm16(Math.round(left + (right - left) * fraction));
    }
  }
  return output;
}

function clampPcm16(value: number): number {
  return Math.max(-32768, Math.min(32767, Math.round(value)));
}

export function encodePcm16Le(samples: ArrayLike<number>): Uint8Array {
  const output = new Uint8Array(samples.length * 2);
  const view = new DataView(output.buffer);
  for (let index = 0; index < samples.length; index++) view.setInt16(index * 2, clampPcm16(Number(samples[index] ?? 0)), true);
  return output;
}

export function decodePcm16Le(bytes: Uint8Array | ArrayBuffer): Int16Array {
  const view = bytes instanceof ArrayBuffer
    ? new DataView(bytes)
    : new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const count = Math.floor(view.byteLength / 2);
  const output = new Int16Array(count);
  for (let index = 0; index < count; index++) output[index] = view.getInt16(index * 2, true);
  return output;
}

export function pcm16ToBase64(bytes: Uint8Array): string {
  let binary = "";
  const chunkSize = 0x8000;
  for (let offset = 0; offset < bytes.length; offset += chunkSize) {
    binary += String.fromCharCode(...bytes.subarray(offset, Math.min(offset + chunkSize, bytes.length)));
  }
  return btoa(binary);
}

export function pcm16FromBase64(encoded: string): Uint8Array {
  if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encoded)) {
    throw new TypeError("Invalid base64 PCM audio payload");
  }
  const binary = atob(encoded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index++) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function pcm16DurationMs(byteCount: number, sampleRate = LIVE_PLAYBACK_SAMPLE_RATE): number {
  if (!Number.isInteger(sampleRate) || sampleRate <= 0) throw new RangeError("Sample rate must be a positive integer");
  if (byteCount <= 0) return 0;
  return Math.floor((byteCount * 1000) / (sampleRate * 2));
}

export function rmsLevel(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let sum = 0;
  for (let index = 0; index < samples.length; index++) {
    const value = Number(samples[index] ?? 0);
    sum += value * value;
  }
  return Math.min(1, Math.sqrt(sum / samples.length) / 32768);
}

export function rmsLevelLe(bytes: Uint8Array | ArrayBuffer): number {
  const samples = decodePcm16Le(bytes);
  return rmsLevel(samples);
}

/** Tracks queued versus actually played audio for accurate barge-in transcript truncation. */
export class PlaybackBargeInTracker {
  private queued = 0;
  private played = 0;

  get queuedMs(): number { return this.queued; }
  get playedMs(): number { return this.played; }
  get heardMs(): number { return Math.min(this.played, this.queued); }

  enqueueMs(durationMs: number): void {
    if (durationMs > 0) this.queued += durationMs;
  }

  advancePlayedMs(deltaMs: number): void {
    if (deltaMs > 0) this.played = Math.min(this.queued, this.played + deltaMs);
  }

  advancePlayedFrames(frames: number, sampleRate: number): void {
    if (frames > 0 && sampleRate > 0) this.advancePlayedMs(Math.floor((frames * 1000) / sampleRate));
  }

  reset(): void {
    this.queued = 0;
    this.played = 0;
  }

  interruptAndReset(): number {
    const heard = this.heardMs;
    this.reset();
    return heard;
  }
}
