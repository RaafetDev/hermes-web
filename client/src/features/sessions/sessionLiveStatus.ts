import type { ParsedGatewayEvent } from "../../services/gateway/eventParser";

export type SessionLiveStatus = "working" | "waiting" | "waiting_approval" | "waiting_clarify";

export interface LiveSessionSnapshot {
  statusByStoredId: Record<string, SessionLiveStatus>;
  storedIdByRuntimeId: Record<string, string>;
}

export interface SessionLiveTrackingState extends LiveSessionSnapshot {}

export const emptySessionLiveTrackingState = (): SessionLiveTrackingState => ({
  statusByStoredId: {},
  storedIdByRuntimeId: {}
});

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function nonEmptyString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

export function decodeLiveSessionSnapshot(raw: unknown): LiveSessionSnapshot | null {
  if (!isRecord(raw) || !Array.isArray(raw.sessions)) return null;
  const statusByStoredId: Record<string, SessionLiveStatus> = {};
  const storedIdByRuntimeId: Record<string, string> = {};
  for (const value of raw.sessions) {
    if (!isRecord(value)) continue;
    const runtimeId = nonEmptyString(value.id);
    const storedId = nonEmptyString(value.session_key);
    if (!runtimeId || !storedId) continue;
    storedIdByRuntimeId[runtimeId] = storedId;
    const status = nonEmptyString(value.status)?.toLowerCase();
    if (status === "working") statusByStoredId[storedId] = "working";
    else if (status === "waiting") statusByStoredId[storedId] = "waiting";
  }
  return { statusByStoredId, storedIdByRuntimeId };
}

export function applyLiveSessionSnapshot(
  state: SessionLiveTrackingState,
  snapshot: LiveSessionSnapshot
): SessionLiveTrackingState {
  const statusByStoredId: Record<string, SessionLiveStatus> = {};
  for (const [storedId, status] of Object.entries(snapshot.statusByStoredId)) {
    const previous = state.statusByStoredId[storedId];
    statusByStoredId[storedId] = status === "waiting" &&
      (previous === "waiting" || previous === "waiting_approval" || previous === "waiting_clarify")
      ? previous
      : status;
  }
  return {
    statusByStoredId,
    storedIdByRuntimeId: { ...snapshot.storedIdByRuntimeId }
  };
}

function markStatus(
  state: SessionLiveTrackingState,
  runtimeId: string | null,
  status: SessionLiveStatus
): SessionLiveTrackingState {
  if (!runtimeId) return state;
  const storedId = state.storedIdByRuntimeId[runtimeId];
  if (!storedId) return state;
  if (state.statusByStoredId[storedId] === status) return state;
  return { ...state, statusByStoredId: { ...state.statusByStoredId, [storedId]: status } };
}

function removeStatus(state: SessionLiveTrackingState, storedId: string | null): SessionLiveTrackingState {
  if (!storedId || !(storedId in state.statusByStoredId)) return state;
  const next = { ...state.statusByStoredId };
  delete next[storedId];
  return { ...state, statusByStoredId: next };
}

function resumeWorking(state: SessionLiveTrackingState, runtimeId: string | null): SessionLiveTrackingState {
  if (!runtimeId) return state;
  const storedId = state.storedIdByRuntimeId[runtimeId];
  if (!storedId) return state;
  const current = state.statusByStoredId[storedId];
  if (current !== "waiting" && current !== "waiting_approval" && current !== "waiting_clarify") return state;
  return { ...state, statusByStoredId: { ...state.statusByStoredId, [storedId]: "working" } };
}

export function reduceSessionLiveEvent(
  state: SessionLiveTrackingState,
  event: ParsedGatewayEvent
): SessionLiveTrackingState {
  const runtimeId = event.sessionId?.trim() || null;
  switch (event.type) {
    case "session.info": {
      const data = event.data ?? event.payload;
      if (!data) return state;
      const storedId = nonEmptyString(data.stored_session_id) ?? (runtimeId ? state.storedIdByRuntimeId[runtimeId] ?? null : null);
      const nextRuntimeId = nonEmptyString(data.session_id) ?? runtimeId;
      if (!storedId) {
        if (!nextRuntimeId) return state;
        return state;
      }
      const mapping = { ...state.storedIdByRuntimeId };
      const previousStoredId = nextRuntimeId ? mapping[nextRuntimeId] : undefined;
      if (nextRuntimeId) mapping[nextRuntimeId] = storedId;
      let next: SessionLiveTrackingState = { ...state, storedIdByRuntimeId: mapping };
      if (previousStoredId && previousStoredId !== storedId &&
        !Object.values(mapping).includes(previousStoredId)) {
        next = removeStatus(next, previousStoredId);
      }
      if (data.running === true) return markStatus(next, nextRuntimeId, "working");
      if (data.running === false) return removeStatus(next, storedId);
      return next;
    }

    case "message.start":
      return markStatus(state, runtimeId, "working");

    case "message.complete": {
      const storedId = event.storedSessionId ?? (runtimeId ? state.storedIdByRuntimeId[runtimeId] ?? null : null);
      return removeStatus(state, storedId);
    }

    case "message.done": {
      const storedId = runtimeId ? state.storedIdByRuntimeId[runtimeId] ?? null : null;
      return removeStatus(state, storedId);
    }

    case "approval.request":
      return markStatus(state, runtimeId, "waiting_approval");

    case "clarify.request":
      return markStatus(state, runtimeId, "waiting_clarify");

    case "sudo.request":
    case "secret.request":
    case "vault.unlock.request":
    case "vault.save_login.request":
    case "vault.code.request":
      return markStatus(state, runtimeId, "waiting");

    case "clarify.expire":
    case "sudo.expire":
    case "secret.expire":
    case "vault.unlock.expire":
    case "vault.save_login.expire":
    case "vault.code.expire":
    case "request.cancel":
    case "server.request.cancelled":
    case "message.token":
    case "message.delta":
    case "reasoning.delta":
    case "thinking.delta":
    case "tool.start":
      return resumeWorking(state, runtimeId);

    case "session.reclaimed": {
      const reclaimedId = event.runtimeSessionId ?? runtimeId;
      if (!reclaimedId) return state;
      const storedId = state.storedIdByRuntimeId[reclaimedId];
      if (!storedId) return state;
      const mapping = { ...state.storedIdByRuntimeId };
      delete mapping[reclaimedId];
      const stillLive = Object.values(mapping).includes(storedId);
      const next = { ...state, storedIdByRuntimeId: mapping };
      return stillLive ? next : removeStatus(next, storedId);
    }

    default:
      return state;
  }
}
