import { describe, expect, it } from "vitest";
import { StreamSegmentGate, type StreamSegmentEvent } from "./streamSegmentGate";

interface TestEvent extends StreamSegmentEvent {
  type: "message.start" | "message.delta" | "message.interim" | "message.done";
  sessionId?: string | null;
  turnId?: string | null;
  token?: string;
  stamp?: { turnId: string; segment: number; offset: number | null } | null;
}

const start = (turnId: string, sessionId = "s1"): TestEvent => ({
  type: "message.start", sessionId, turnId
});
const delta = (
  token: string,
  segment: number,
  offset: number | null,
  turnId = "t1",
  sessionId = "s1"
): TestEvent => ({
  type: "message.delta", sessionId, token, stamp: { turnId, segment, offset }
});
const seal = (segment: number, turnId = "t1", sessionId = "s1"): TestEvent => ({
  type: "message.interim", sessionId, stamp: { turnId, segment, offset: null }
});
const appliedText = (gate: StreamSegmentGate, ...events: TestEvent[]) =>
  events.map((event) => gate.admit(event)).filter((event): event is TestEvent => event !== null)
    .filter((event) => event.type === "message.delta").map((event) => event.token ?? "").join("");

describe("StreamSegmentGate", () => {
  it("passes fresh stamped deltas and drops full repeats", () => {
    const gate = new StreamSegmentGate();
    expect(gate.admit(delta("Hel", 0, 0))).not.toBeNull();
    expect(gate.admit(delta("lo", 0, 3))).not.toBeNull();
    expect(gate.admit(delta("Hel", 0, 0))).toBeNull();
    expect(gate.admit(delta("lo", 0, 3))).toBeNull();
  });

  it("keeps only the unseen tail of an overlapping chunk", () => {
    const gate = new StreamSegmentGate();
    gate.admit(delta("Hel", 0, 0));
    const result = gate.admit(delta("Hello world", 0, 0));
    expect(result?.token).toBe("lo world");
    expect(gate.admit(delta("world", 0, 6))).toBeNull();
  });

  it("counts offsets in UTF-16 code units, including surrogate pairs", () => {
    const gate = new StreamSegmentGate();
    expect(appliedText(gate, delta("🌙 ", 0, 0), delta("🌙 hi", 0, 0), delta("!", 0, 5)))
      .toBe("🌙 hi!");
  });

  it("reports a gap and quarantines the turn until completion", () => {
    const gate = new StreamSegmentGate();
    gate.admit(delta("He", 0, 0));
    const result = gate.evaluate(delta("world", 0, 6));
    expect(result).toMatchObject({ kind: "gap", expectedOffset: 2, incomingOffset: 6 });
    expect(gate.admit(delta("llo ", 0, 2))).toBeNull();
  });

  it("requires a new segment to start at offset zero", () => {
    const gate = new StreamSegmentGate();
    const result = gate.evaluate(delta("later", 1, 3));
    expect(result).toMatchObject({ kind: "gap", expectedOffset: 0, incomingOffset: 3 });
  });

  it("drops duplicate seals and older segments after a seal", () => {
    const gate = new StreamSegmentGate();
    expect(gate.admit(delta("Checking.", 0, 0))?.token).toBe("Checking.");
    expect(gate.admit(seal(0))?.type).toBe("message.interim");
    expect(gate.admit(seal(0))).toBeNull();
    expect(gate.admit(delta("Done", 1, 0))?.token).toBe("Done");
    expect(gate.admit(delta("Checking.", 0, 0))).toBeNull();
  });

  it("allows repeated text in a later segment", () => {
    const gate = new StreamSegmentGate();
    expect(appliedText(gate, delta("ok ", 0, 0), seal(0), delta("ok", 1, 0))).toBe("ok ok");
  });

  it("drops repeated starts and stale starts after a newer turn was observed", () => {
    const gate = new StreamSegmentGate();
    expect(gate.admit(start("turnA"))).not.toBeNull();
    expect(gate.admit(start("turnA"))).toBeNull();
    expect(gate.admit(start("turnB"))).not.toBeNull();
    expect(gate.admit(start("turnA"))).toBeNull();
  });

  it("does not let a duplicate older delta rewind the newest turn pointer", () => {
    const gate = new StreamSegmentGate();
    expect(gate.admit(delta("msgA", 0, 0, "turnA"))).not.toBeNull();
    expect(gate.admit(start("turnB"))).not.toBeNull();
    expect(gate.admit(delta("msgA", 0, 0, "turnA"))).toBeNull();
    expect(gate.admit(start("turnA"))).toBeNull();
  });

  it("keeps cursors isolated per session", () => {
    const gate = new StreamSegmentGate();
    expect(appliedText(gate, delta("A", 0, 0, "t1", "s1"), delta("B", 0, 0, "t1", "s2"))).toBe("AB");
    expect(gate.admit(delta("A", 0, 0, "t1", "s1"))).toBeNull();
  });

  it("supports legacy unstamped events without deduplicating them", () => {
    const gate = new StreamSegmentGate();
    const oldStart = { type: "message.start", sessionId: "s1" } as TestEvent;
    const oldDelta = { type: "message.delta", sessionId: "s1", token: "Hi" } as TestEvent;
    expect(gate.admit(oldStart)).toBe(oldStart);
    expect(gate.admit(oldStart)).toBe(oldStart);
    expect(gate.admit(oldDelta)).toBe(oldDelta);
    expect(gate.admit(oldDelta)).toBe(oldDelta);
  });

  it("passes empty segment boundary chunks without advancing the text cursor", () => {
    const gate = new StreamSegmentGate();
    gate.admit(delta("Hi", 0, 0));
    const boundary = delta("", 0, 2);
    expect(gate.admit(boundary)).toBe(boundary);
    expect(gate.admit(delta("!", 0, 2))?.token).toBe("!");
  });

  it("resets all dedupe state when the active server/profile scope changes", () => {
    let scope = "server-a/profile-a";
    const gate = new StreamSegmentGate(() => scope);
    const first = delta("hello", 0, 0);
    expect(gate.admit(first)).toBe(first);
    expect(gate.admit(first)).toBeNull();
    scope = "server-b/profile-a";
    expect(gate.admit(first)).toBe(first);
  });

  it("preserves dedupe state across reconnects in the same scope", () => {
    const gate = new StreamSegmentGate(() => "same-scope");
    const event = delta("hello", 0, 0);
    gate.admit(event);
    expect(gate.admit(event)).toBeNull();
  });

  it("marks completed turns terminal and allows a new turn", () => {
    const gate = new StreamSegmentGate();
    const firstStart = start("turn1");
    const firstDelta = delta("hello", 0, 0, "turn1");
    expect(gate.admit(firstStart)).toBe(firstStart);
    expect(gate.admit(firstDelta)).toBe(firstDelta);
    gate.markTurnCompleted("s1", "turn1");
    expect(gate.admit(firstStart)).toBeNull();
    expect(gate.admit(firstDelta)).toBeNull();
    expect(gate.admit(seal(0, "turn1"))).toBeNull();
    expect(gate.admit(start("turn2"))).not.toBeNull();
  });

  it("bounds sessions and turns with LRU eviction", () => {
    const gate = new StreamSegmentGate(() => "default", 2, 2);
    gate.admit(delta("t1", 0, 0, "t1", "s1"));
    gate.admit(delta("t2", 0, 0, "t2", "s1"));
    gate.admit(delta("t3", 0, 0, "t3", "s1"));
    expect(gate.admit(delta("t1-again", 0, 0, "t1", "s1"))).not.toBeNull();

    gate.admit(delta("s2", 0, 0, "t1", "s2"));
    gate.admit(delta("s3", 0, 0, "t1", "s3"));
    expect(gate.admit(delta("s1-new", 0, 0, "t9", "s1"))).not.toBeNull();
  });

  it("can reset one session without affecting others", () => {
    const gate = new StreamSegmentGate();
    gate.admit(delta("one", 0, 0, "t1", "s1"));
    gate.admit(delta("two", 0, 0, "t1", "s2"));
    gate.resetSession("s1");
    expect(gate.admit(delta("one", 0, 0, "t1", "s1"))).not.toBeNull();
    expect(gate.admit(delta("two", 0, 0, "t1", "s2"))).toBeNull();
  });

  it("passes unrelated events unchanged", () => {
    const gate = new StreamSegmentGate();
    const event: TestEvent = { type: "message.done", sessionId: "s1" };
    expect(gate.admit(event)).toBe(event);
  });
});
