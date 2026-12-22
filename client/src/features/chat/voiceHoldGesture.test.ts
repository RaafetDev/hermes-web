import { describe, expect, it } from "vitest";
import { VOICE_HOLD_ARM_MS, classifyVoiceHoldMove, voiceHoldCancelProgress } from "./voiceHoldGesture";

describe("voice hold gesture", () => {
  it("uses the Android long-press arming threshold", () => {
    expect(VOICE_HOLD_ARM_MS).toBe(600);
  });

  it("locks on an upward slide and cancels on a left slide", () => {
    expect(classifyVoiceHoldMove(0, -72)).toBe("lock");
    expect(classifyVoiceHoldMove(-110, 0)).toBe("cancel");
    expect(classifyVoiceHoldMove(-120, -80)).toBe("lock");
    expect(classifyVoiceHoldMove(-120, 0, true)).toBe("none");
  });

  it("keeps the cancel hint progress inside 0..1", () => {
    expect(voiceHoldCancelProgress(0)).toBe(1);
    expect(voiceHoldCancelProgress(-55)).toBe(0.5);
    expect(voiceHoldCancelProgress(-200)).toBe(0);
    expect(voiceHoldCancelProgress(40)).toBe(1);
  });
});
