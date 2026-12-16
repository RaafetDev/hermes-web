import { describe, expect, it } from "vitest";
import { voiceLiveContextWindow } from "./voiceLiveTypes";

describe("voiceLiveContextWindow", () => {
  it("keeps the newest transcript window relative to the latest event timestamp", () => {
    const fragments = [
      { speaker: "user" as const, text: "old", startMs: 0, endMs: 1 },
      { speaker: "assistant" as const, text: "recent one", startMs: 100, endMs: 100 },
      { speaker: "user" as const, text: "recent two", startMs: 200, endMs: 200 },
      { speaker: "assistant" as const, text: "outside", startMs: 400_000, endMs: 400_000 }
    ];
    expect(voiceLiveContextWindow(fragments, 300_000).map(x => x.text)).toEqual(["outside"]);
  });

  it("stops at the first old or over-budget fragment and preserves order", () => {
    const fragments = [
      { speaker: "user" as const, text: "first", startMs: 0, endMs: 10 },
      { speaker: "assistant" as const, text: "second", startMs: 1, endMs: 11 },
      { speaker: "user" as const, text: "third", startMs: 2, endMs: 12 }
    ];
    expect(voiceLiveContextWindow(fragments, 100, 10).map(x => x.text)).toEqual(["second", "third"]);
    expect(voiceLiveContextWindow([], 100, 10)).toEqual([]);
  });
});
