import { describe, expect, it } from "vitest";
import { projectReasoningAvailable, stripSealedReasoning } from "./chatSealedReasoning";

describe("sealed reasoning projection", () => {
  it("removes only leading sealed traces in their original order", () => {
    expect(stripSealedReasoning("R1 text", ["R1 text"])).toBe("");
    expect(stripSealedReasoning("R1 text\n\nR2 text", ["R1 text"])).toBe("R2 text");
    expect(stripSealedReasoning("R1 R2 R3", ["R1", "R2"])).toBe("R3");
  });

  it("leaves the original trace unchanged when no sealed prefix matches", () => {
    const reasoning = "new trace before an unrelated old trace";
    expect(stripSealedReasoning(reasoning, ["old trace"])).toBe(reasoning);
  });

  it("does not strip anything for an empty trace or empty sealed list", () => {
    expect(stripSealedReasoning("", ["R1"])).toBe("");
    expect(stripSealedReasoning("R1", [])).toBe("R1");
  });

  it("drops reasoning.available echoes of the current assistant narration", () => {
    expect(projectReasoningAvailable("Narrating the next step", [], "Narrating the next step", "")).toBeNull();
  });

  it("drops a trace already represented by the most recently sealed assistant segment", () => {
    expect(projectReasoningAvailable("sealed narration", [], "", "sealed narration")).toBeNull();
  });

  it("keeps only the new suffix after previously sealed reasoning", () => {
    expect(projectReasoningAvailable("R1\n\nR2", ["R1"], "", "")).toBe("R2");
  });
});
