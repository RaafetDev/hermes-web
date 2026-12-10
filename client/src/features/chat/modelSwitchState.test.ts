import { describe, expect, it } from "vitest";
import { normalizeModelSwitchResponseValue } from "./modelSwitchState";

describe("model switch response normalization", () => {
  it("ignores a reset command echo instead of treating it as a model label", () => {
    expect(normalizeModelSwitchResponseValue("reset", true)).toBeNull();
    expect(normalizeModelSwitchResponseValue(" RESET ", true)).toBeNull();
  });

  it("preserves a valid resolved model and normal model switch result", () => {
    expect(normalizeModelSwitchResponseValue(" openai/gpt-5 ", true)).toBe("openai/gpt-5");
    expect(normalizeModelSwitchResponseValue("openai/gpt-5", false)).toBe("openai/gpt-5");
  });

  it("ignores empty and non-string response values", () => {
    expect(normalizeModelSwitchResponseValue("  ", false)).toBeNull();
    expect(normalizeModelSwitchResponseValue(null, true)).toBeNull();
    expect(normalizeModelSwitchResponseValue(42, false)).toBeNull();
  });
});
