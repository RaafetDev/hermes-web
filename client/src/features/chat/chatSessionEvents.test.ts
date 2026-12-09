import { describe, expect, it } from "vitest";
import { isCurrentSessionReclaimed, shortSessionTitle, shouldApplySessionTitle } from "./chatSessionEvents";

describe("chat session lifecycle events", () => {
  it("trims short titles and preserves titles at the 40-character boundary", () => {
    expect(shortSessionTitle("  A short session  ")).toBe("A short session");
    const exact = "x".repeat(40);
    expect(shortSessionTitle(exact)).toBe(exact);
  });

  it("cuts long titles at a sufficiently late word boundary", () => {
    expect(shortSessionTitle("123456789012345678901234567890 " + "x".repeat(20)))
      .toBe("123456789012345678901234567890…");
  });

  it("falls back to the 40-character cut when the last word boundary is too early", () => {
    expect(shortSessionTitle("short " + "x".repeat(50)))
      .toBe("short " + "x".repeat(34) + "…");
  });

  it("updates a title only for the selected or known stored session", () => {
    expect(shouldApplySessionTitle("stored-1", "A title", "stored-2", ["stored-1"])).toBe(true);
    expect(shouldApplySessionTitle("stored-2", "A title", "stored-2", [])).toBe(true);
    expect(shouldApplySessionTitle("unknown", "A title", "stored-2", ["stored-1"])).toBe(false);
    expect(shouldApplySessionTitle("stored-1", " ", "stored-1", [])).toBe(false);
    expect(shouldApplySessionTitle(null, "A title", "stored-1", ["stored-1"])).toBe(false);
  });

  it("only reclaims the currently bound runtime and matching stored session", () => {
    expect(isCurrentSessionReclaimed("runtime-1", "stored-1", "runtime-1", "stored-1")).toBe(true);
    expect(isCurrentSessionReclaimed("runtime-1", "stored-1", "runtime-2", "stored-1")).toBe(false);
    expect(isCurrentSessionReclaimed("runtime-1", "stored-1", "runtime-1", "stored-2")).toBe(false);
    expect(isCurrentSessionReclaimed("runtime-1", null, "runtime-1", "stored-2")).toBe(true);
    expect(isCurrentSessionReclaimed(null, "stored-1", "runtime-1", "stored-1")).toBe(false);
  });
});
