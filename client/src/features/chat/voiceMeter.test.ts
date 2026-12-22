import { describe, expect, it } from "vitest";
import { appendMicLevel, normalizeMicLevel } from "./voiceMeter";

describe("voice meter", () => {
  it("reports silence as zero and clamps loud samples", () => {
    expect(normalizeMicLevel(new Uint8Array(8).fill(128))).toBe(0);
    expect(normalizeMicLevel(new Uint8Array(8).fill(255))).toBe(1);
  });

  it("handles empty samples and keeps a bounded rolling history", () => {
    expect(normalizeMicLevel([])).toBe(0);
    expect(appendMicLevel([0.1, 0.2, 0.3], 0.4, 3)).toEqual([0.2, 0.3, 0.4]);
    expect(appendMicLevel([0.1], Number.NaN, 3)).toEqual([0.1, 0]);
  });
});
