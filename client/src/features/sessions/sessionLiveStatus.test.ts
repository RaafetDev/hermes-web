import { describe, expect, it } from "vitest";
import { parseGatewayEvent } from "../../services/gateway/eventParser";
import {
  applyLiveSessionSnapshot,
  decodeLiveSessionSnapshot,
  emptySessionLiveTrackingState,
  reduceSessionLiveEvent,
  type SessionLiveTrackingState
} from "./sessionLiveStatus";

describe("session live status snapshot", () => {
  it("decodes only known live statuses with runtime-to-stored identity", () => {
    expect(decodeLiveSessionSnapshot({
      sessions: [
        { id: "runtime-1", session_key: "stored-1", status: "working" },
        { id: "runtime-2", session_key: "stored-2", status: "waiting" },
        { id: "runtime-3", session_key: "stored-3", status: "idle" },
        { id: "", session_key: "bad", status: "working" }
      ]
    })).toEqual({
      statusByStoredId: { "stored-1": "working", "stored-2": "waiting" },
      storedIdByRuntimeId: {
        "runtime-1": "stored-1",
        "runtime-2": "stored-2",
        "runtime-3": "stored-3"
      }
    });
    expect(decodeLiveSessionSnapshot({ nope: [] })).toBeNull();
  });

  it("preserves specific waiting reasons when an active-list poll reports generic waiting", () => {
    const state = {
      statusByStoredId: { "stored-1": "waiting_approval" as const },
      storedIdByRuntimeId: { "runtime-1": "stored-1" }
    };
    expect(applyLiveSessionSnapshot(state, {
      statusByStoredId: { "stored-1": "waiting" },
      storedIdByRuntimeId: { "runtime-1": "stored-1" }
    }).statusByStoredId["stored-1"]).toBe("waiting_approval");
  });
});

describe("session live status event reducer", () => {
  it("maps runtime session events to stored sessions and tracks waiting/resume/completion", () => {
    let state = emptySessionLiveTrackingState();
    const info = parseGatewayEvent({
      type: "session.info",
      session_id: "runtime-1",
      payload: { data: { session_id: "runtime-1", stored_session_id: "stored-1", running: true } }
    })!;
    state = reduceSessionLiveEvent(state, info);
    expect(state.statusByStoredId["stored-1"]).toBe("working");

    state = reduceSessionLiveEvent(state, parseGatewayEvent({
      type: "approval.request", session_id: "runtime-1", payload: { kind: "command", command: "ls" }
    })!);
    expect(state.statusByStoredId["stored-1"]).toBe("waiting_approval");

    state = reduceSessionLiveEvent(state, parseGatewayEvent({
      type: "message.token", session_id: "runtime-1", payload: { text: "done" }
    })!);
    expect(state.statusByStoredId["stored-1"]).toBe("working");

    state = reduceSessionLiveEvent(state, parseGatewayEvent({
      type: "message.complete", session_id: "runtime-1", payload: { stored_session_id: "stored-1" }
    })!);
    expect(state.statusByStoredId["stored-1"]).toBeUndefined();
  });

  it("keeps waiting reasons and removes reclaimed runtime mappings", () => {
    let state: SessionLiveTrackingState = {
      statusByStoredId: { "stored-1": "waiting_clarify" },
      storedIdByRuntimeId: { "runtime-1": "stored-1" }
    };
    state = reduceSessionLiveEvent(state, parseGatewayEvent({
      type: "session.reclaimed",
      payload: { session_id: "runtime-1", stored_session_id: "stored-1" }
    })!);
    expect(state.statusByStoredId["stored-1"]).toBeUndefined();
    expect(state.storedIdByRuntimeId["runtime-1"]).toBeUndefined();
  });
});
