import { describe, expect, it, vi } from "vitest";
import { GatewayReplayTracker, type ReplayEventRecord } from "./replayTracker";

interface TestEvent extends ReplayEventRecord {
  type: string;
  session_id?: string;
  seq?: number;
}

function createTracker(
  fetchEventsSince: (params: { session_id: string; last_seen: number }) => Promise<{
    events?: readonly unknown[] | null;
    latest_seq?: number | null;
    truncated?: boolean | null;
    epoch?: string | null;
  }>
) {
  const emitted: TestEvent[] = [];
  const tracker = new GatewayReplayTracker<TestEvent>(
    fetchEventsSince,
    (event) => event as TestEvent,
    (event) => emitted.push(event),
    (sessionId) => ({ type: "transcript-resync-required", session_id: sessionId })
  );
  return { tracker, emitted };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("GatewayReplayTracker", () => {
  it("drops duplicate live events and advances each session watermark", () => {
    const { tracker, emitted } = createTracker(async () => ({ events: [] }));

    tracker.acceptLiveEvent("session-a", 1, { type: "one" });
    tracker.acceptLiveEvent("session-a", 1, { type: "duplicate" });
    tracker.acceptLiveEvent("session-a", 2, { type: "two" });

    expect(emitted.map((event) => event.type)).toEqual(["one", "two"]);
    expect(tracker.getSequenceWatermarks().get("session-a")).toBe(2);
  });

  it("replays only events newer than the last seen sequence", async () => {
    const fetch = vi.fn(async () => ({
      events: [
        { type: "old", session_id: "session-a", seq: 2 },
        { type: "new", session_id: "session-a", seq: 3 }
      ]
    }));
    const { tracker, emitted } = createTracker(fetch);

    tracker.acceptLiveEvent("session-a", 2, { type: "live-2" });
    await tracker.triggerReplay();

    expect(fetch).toHaveBeenCalledWith({ session_id: "session-a", last_seen: 2 });
    expect(emitted.map((event) => event.type)).toEqual(["live-2", "new"]);
    expect(tracker.getSequenceWatermarks().get("session-a")).toBe(3);
  });

  it("holds live events while replay is in flight and drains them after replay", async () => {
    const pending = deferred<{ events: readonly unknown[] }>();
    const { tracker, emitted } = createTracker(() => pending.promise);

    tracker.acceptLiveEvent("session-a", 1, { type: "initial" });
    const replay = tracker.triggerReplay();
    tracker.acceptLiveEvent("session-a", 3, { type: "live-3" });
    pending.resolve({ events: [{ type: "replayed-2", session_id: "session-a", seq: 2 }] });
    await replay;

    expect(emitted.map((event) => event.type)).toEqual(["initial", "replayed-2", "live-3"]);
    expect(tracker.getSequenceWatermarks().get("session-a")).toBe(3);
    expect(tracker.isReplaying).toBe(false);
  });

  it("requests transcript resync and fast-forwards when the replay buffer is truncated", async () => {
    const { tracker, emitted } = createTracker(async () => ({ truncated: true, latest_seq: 19 }));

    tracker.acceptLiveEvent("session-a", 4, { type: "initial" });
    await tracker.triggerReplay();

    expect(emitted.map((event) => event.type)).toEqual(["initial", "transcript-resync-required"]);
    expect(tracker.getSequenceWatermarks().get("session-a")).toBe(19);
  });

  it("requests transcript resync when the gateway epoch changes", async () => {
    const { tracker, emitted } = createTracker(async () => ({
      epoch: "new-epoch",
      latest_seq: 25,
      events: [{ type: "should-not-partially-replay", seq: 20 }]
    }));

    tracker.updateEpoch("old-epoch");
    tracker.acceptLiveEvent("session-a", 7, { type: "initial" });
    await tracker.triggerReplay();

    expect(emitted.map((event) => event.type)).toEqual(["initial", "transcript-resync-required"]);
    expect(tracker.getSequenceWatermarks().has("session-a")).toBe(false);
  });

  it("emits a resync request and reports failures without rejecting the whole replay", async () => {
    const failure = vi.fn();
    const emitted: TestEvent[] = [];
    const tracker = new GatewayReplayTracker<TestEvent>(
      async () => { throw new Error("offline"); },
      (event) => event as TestEvent,
      (event) => emitted.push(event),
      (sessionId) => ({ type: "transcript-resync-required", session_id: sessionId }),
      (event) => event,
      failure
    );

    tracker.acceptLiveEvent("session-a", 1, { type: "initial" });
    await expect(tracker.triggerReplay()).resolves.toBeUndefined();

    expect(failure).toHaveBeenCalledWith("session-a", expect.objectContaining({ message: "offline" }));
    expect(emitted.at(-1)?.type).toBe("transcript-resync-required");
  });

  it("forgets deleted sessions and resets epoch/watermarks on clear", () => {
    const { tracker } = createTracker(async () => ({ events: [] }));
    tracker.updateEpoch("epoch-1");
    tracker.acceptLiveEvent("session-a", 3, { type: "initial" });
    tracker.acceptLiveEvent("session-b", 5, { type: "initial" });
    tracker.forget(new Set(["session-a"]));

    expect([...tracker.getSequenceWatermarks().keys()]).toEqual(["session-b"]);
    tracker.clear();
    expect(tracker.getSequenceWatermarks().size).toBe(0);
    expect(tracker.isReplaying).toBe(false);
  });
});
