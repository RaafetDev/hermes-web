import type { SegmentStamp } from "./streamSegmentGate.js";

export type GatewayRecord = Record<string, unknown>;

export interface ParsedClarifyQuestion {
  qid: string;
  question: string;
  choices: string[];
  multiSelect: boolean;
}

export interface ParsedGatewayEvent {
  type: string;
  sessionId: string | null;
  seq: number | null;
  payload: GatewayRecord | null;
  raw: GatewayRecord;
  turnId?: string | null;
  token?: string;
  stamp?: SegmentStamp | null;
  text?: string | null;
  alreadyStreamed?: boolean;
  reasoning?: string | null;
  completionId?: string | null;
  paused?: boolean;
  admissionId?: string | null;
  epoch?: string | null;
  name?: string | null;
  toolId?: string | null;
  preview?: string | null;
  risk?: string;
  findings?: string[];
  redacted?: boolean;
  storedSessionId?: string | null;
  data?: GatewayRecord | null;
  runtimeSessionId?: string | null;
  title?: string | null;
  taskId?: string | null;
  requestId?: string | null;
  requestMethod?: string | null;
  serverRequestId?: string | null;
  envVar?: string | null;
  prompt?: string | null;
  backend?: string | null;
  displayName?: string | null;
  origin?: string | null;
  site?: string | null;
  hint?: string | null;
  command?: string | null;
  description?: string | null;
  patternKeys?: string[];
  choices?: string[];
  revision?: number | null;
  todos?: unknown;
  rowId?: number | null;
  reactions?: Array<{ emoji: string; author: string }>;
  reactionRole?: string;
  pluginId?: string;
  cardId?: string;
  directiveName?: string | null;
  directiveAttrs?: Record<string, string>;
  allowPermanent?: boolean | null;
  allowSession?: boolean | null;
  smartDenied?: boolean | null;
  approvalKind?: string;
  path?: string | null;
  access?: string | null;
  host?: string | null;
  label?: string | null;
  approvalRisk?: string | null;
  question?: string | null;
  questionId?: string | null;
  clarifyId?: string | null;
  questions?: ParsedClarifyQuestion[];
  multiSelect?: boolean;
  executionGeneration?: number | null;
  lockedAnswers?: Record<string, string>;
  settled?: boolean;
  reason?: string | null;
  roomIds?: string[] | null;
  broadcastId?: string | null;
  [key: string]: unknown;
}

function isRecord(value: unknown): value is GatewayRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringValue(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function nonEmptyString(value: unknown): string | null {
  const result = stringValue(value);
  return result !== null && result.length > 0 ? result : null;
}

function nonNegativeInteger(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/** Mirrors EventParser.segmentStampOf: invalid turn/segment means no stamp; invalid offset becomes null. */
export function segmentStampOf(
  turnId: unknown,
  segment: unknown,
  offset: unknown
): SegmentStamp | null {
  const id = nonEmptyString(turnId);
  const segmentIndex = nonNegativeInteger(segment);
  if (id === null || segmentIndex === null) return null;
  return { turnId: id, segment: segmentIndex, offset: nonNegativeInteger(offset) };
}

/**
 * Parse the params object from an upstream JSON-RPC event notification.
 * The original envelope and payload are retained so feature-specific reducers
 * can consume fields not yet modeled by the web client.
 */
export function parseGatewayEvent(params: unknown): ParsedGatewayEvent | null {
  if (!isRecord(params)) return null;
  const type = nonEmptyString(params.type);
  if (type === null) return null;

  const payload = isRecord(params.payload) ? params.payload : null;
  const sessionId = stringValue(params.session_id) ?? stringValue(payload?.session_id);
  const seq = nonNegativeInteger(params.seq);
  const event: ParsedGatewayEvent = { type, sessionId, seq, payload, raw: params };

  switch (type) {
    case "gateway.ready":
      event.epoch = nonEmptyString(payload?.replay_epoch) ?? nonEmptyString(payload?.epoch);
      return event;

    case "session.info":
      event.data = isRecord(payload?.data) ? payload.data : payload;
      return event;

    case "message.start":
      event.turnId = nonEmptyString(payload?.turn_id);
      return event;

    case "message.delta":
    case "message.token":
      event.token = stringValue(payload?.text) ?? "";
      event.turnId = nonEmptyString(payload?.turn_id);
      event.stamp = segmentStampOf(payload?.turn_id, payload?.segment, payload?.offset);
      return event;

    case "message.interim":
      event.text = stringValue(payload?.text) ?? "";
      event.alreadyStreamed = payload?.already_streamed === true;
      event.turnId = nonEmptyString(payload?.turn_id);
      event.stamp = segmentStampOf(payload?.turn_id, payload?.segment, null);
      return event;

    case "thinking.delta":
    case "reasoning.delta":
      event.token = stringValue(payload?.text) ?? "";
      return event;

    case "reasoning.available":
      event.text = stringValue(payload?.text);
      return event;

    case "message.complete":
      event.turnId = nonEmptyString(payload?.turn_id);
      event.storedSessionId = nonEmptyString(payload?.stored_session_id);
      event.text = stringValue(payload?.text) ?? "";
      event.reasoning = stringValue(payload?.reasoning);
      event.completionId = nonEmptyString(payload?.completion_id);
      event.paused = payload?.paused === true;
      event.admissionId = stringValue(payload?.admission_id);
      return event;

    case "tool.start":
    case "tool.complete":
      event.name = stringValue(payload?.name);
      event.toolId = stringValue(payload?.tool_id);
      return event;

    case "tool.progress":
    case "tool.generating":
      event.name = stringValue(payload?.name);
      event.toolId = stringValue(payload?.tool_id);
      if (type === "tool.progress") event.preview = stringValue(payload?.preview);
      return event;

    case "tool.output_risk":
      event.toolId = stringValue(payload?.tool_id) ?? "";
      event.name = stringValue(payload?.name) ?? "";
      event.risk = (stringValue(payload?.risk) ?? "low").toLowerCase();
      event.redacted = payload?.redacted === true;
      event.findings = Array.isArray(payload?.findings)
        ? payload.findings.filter((item): item is string => typeof item === "string")
        : [];
      return event;

    case "session.title": {
      const storedId = stringValue(payload?.session_id)?.trim();
      const title = stringValue(payload?.title)?.trim();
      event.storedSessionId = storedId ? storedId : null;
      event.title = title ? title : null;
      return event;
    }

    case "session.reclaimed": {
      const runtimeId = stringValue(payload?.session_id)?.trim();
      const storedId = stringValue(payload?.stored_session_id)?.trim();
      const reason = stringValue(payload?.reason)?.trim();
      event.runtimeSessionId = runtimeId ? runtimeId : null;
      event.storedSessionId = storedId ? storedId : null;
      event.reason = reason ? reason : null;
      return event;
    }

    case "session.updated":
    case "message.done":
      return event;

    case "clarify.request": {
      const rawQuestions = Array.isArray(payload?.questions) ? payload.questions : [];
      const questions = rawQuestions.flatMap((item, index): ParsedClarifyQuestion[] => {
        if (!isRecord(item) || typeof item.question !== "string") return [];
        return [{
          qid: typeof item.qid === "string" ? item.qid : "q" + index,
          question: item.question,
          choices: Array.isArray(item.choices)
            ? item.choices.filter((choice): choice is string => typeof choice === "string")
            : [],
          multiSelect: item.multi_select === true
        }];
      });
      const primary = questions[0];
      const rawOptions = payload?.choices ?? payload?.options;
      const legacyOptions = Array.isArray(rawOptions)
        ? rawOptions.filter((option): option is string => typeof option === "string")
        : null;
      const rawGeneration = payload?.execution_generation;
      event.clarifyId = nonEmptyString(payload?.clarify_id)
        ?? nonEmptyString(payload?.request_id)
        ?? nonEmptyString(payload?.prompt_id);
      event.executionGeneration = typeof rawGeneration === "number" && Number.isFinite(rawGeneration)
        ? Math.trunc(rawGeneration)
        : null;
      event.serverRequestId = nonEmptyString(payload?.server_request_id)
        ?? nonEmptyString(params.server_request_id);
      event.questions = questions;
      event.question = questions.length > 1
        ? questions.map((question, index) => (index + 1) + ". " + question.question).join("\n\n")
        : primary?.question ?? stringValue(payload?.question) ?? stringValue(payload?.text);
      event.choices = primary?.choices ?? legacyOptions ?? [];
      event.questionId = primary?.qid
        ?? stringValue(payload?.qid)
        ?? stringValue(payload?.question_id)
        ?? null;
      event.multiSelect = primary?.multiSelect ?? (payload?.multi_select === true);
      const rawLockedAnswers = payload?.locked_answers;
      if (isRecord(rawLockedAnswers)) {
        event.lockedAnswers = Object.fromEntries(
          Object.entries(rawLockedAnswers).filter((entry): entry is [string, string] => typeof entry[1] === "string")
        );
      } else {
        event.lockedAnswers = {};
      }
      return event;
    }

    case "clarify.expire":
    case "clarify.settled":
      event.clarifyId = nonEmptyString(payload?.request_id)
        ?? nonEmptyString(payload?.clarify_id)
        ?? nonEmptyString(payload?.prompt_id);
      event.settled = type === "clarify.settled";
      return event;

    case "request.cancel":
    case "server.request.cancelled":
      event.requestId = nonEmptyString(payload?.id) ?? nonEmptyString(payload?.request_id);
      event.requestMethod = nonEmptyString(payload?.method);
      event.reason = stringValue(payload?.reason);
      return event;

    case "approval.request": {
      if (!payload) return null;
      const rawKind = payload.kind;
      const kind = rawKind == null ? "command" : stringValue(rawKind);
      if (!kind || !["command", "access", "network"].includes(kind)) return null;
      const path = nonEmptyString(payload.path);
      const host = nonEmptyString(payload.host);
      if ((kind === "access" && !path) || (kind === "network" && !host)) return null;
      const smartDenied = typeof payload.smart_denied === "boolean" ? payload.smart_denied : null;
      const allowPermanent = typeof payload.allow_permanent === "boolean" ? payload.allow_permanent : null;
      const allowSession = typeof payload.allow_session === "boolean" ? payload.allow_session : null;
      const rawChoices = Array.isArray(payload.choices) ? payload.choices.filter((item): item is string => typeof item === "string") : null;
      const choices = rawChoices ?? (smartDenied === true ? ["once", "deny"] : ["once", ...(allowSession === false ? [] : ["session", ...(allowPermanent === false ? [] : ["always"])]), "deny"]);
      event.requestId = nonEmptyString(payload.request_id) ?? nonEmptyString(payload.prompt_id);
      event.serverRequestId = nonEmptyString(payload.server_request_id) ?? nonEmptyString(params.server_request_id);
      event.command = stringValue(payload.command);
      event.description = stringValue(payload.description);
      event.patternKeys = Array.isArray(payload.pattern_keys) ? payload.pattern_keys.filter((item): item is string => typeof item === "string") : [];
      event.choices = choices;
      event.allowPermanent = allowPermanent;
      event.allowSession = allowSession;
      event.smartDenied = smartDenied;
      event.approvalKind = kind;
      event.path = path;
      event.access = stringValue(payload.access);
      event.host = host;
      event.label = stringValue(payload.label);
      event.approvalRisk = stringValue(payload.risk);
      return event;
    }

    case "sudo.request":
    case "sudo.expire":
      event.requestId = stringValue(payload?.request_id);
      event.serverRequestId = nonEmptyString(payload?.server_request_id) ?? nonEmptyString(params.server_request_id);
      return event;

    case "secret.request":
    case "secret.expire":
      event.requestId = stringValue(payload?.request_id);
      event.serverRequestId = nonEmptyString(payload?.server_request_id) ?? nonEmptyString(params.server_request_id);
      event.envVar = stringValue(payload?.env_var);
      event.prompt = stringValue(payload?.prompt);
      return event;

    case "vault.unlock.request":
    case "vault.unlock.expire":
    case "vault.save_login.request":
    case "vault.save_login.expire":
    case "vault.code.request":
    case "vault.code.expire":
      event.requestId = stringValue(payload?.request_id);
      event.serverRequestId = nonEmptyString(payload?.server_request_id) ?? nonEmptyString(params.server_request_id);
      if (type.startsWith("vault.unlock.")) {
        event.backend = stringValue(payload?.backend);
        event.displayName = stringValue(payload?.display_name);
      } else if (type.startsWith("vault.save_login.")) {
        event.origin = stringValue(payload?.origin);
        event.site = stringValue(payload?.site);
      } else if (type.startsWith("vault.code.")) {
        event.site = stringValue(payload?.site);
        event.hint = stringValue(payload?.hint);
      }
      return event;

    case "subagent.spawn_requested":
    case "subagent.start":
    case "subagent.progress":
    case "subagent.complete":
      return event;

    case "review.summary":
      event.text = (stringValue(payload?.text) ?? "").trim();
      return event;

    case "background.complete":
      event.label = stringValue(payload?.label) ?? stringValue(payload?.name);
      return event;

    case "todo.updated": {
      const rawRevision = payload?.revision ?? params.revision;
      event.revision = typeof rawRevision === "number" && Number.isFinite(rawRevision) ? Math.trunc(rawRevision) : null;
      const candidates = [
        payload?.todos,
        isRecord(payload?.args) ? payload.args.todos : undefined,
        isRecord(payload?.parameters) ? payload.parameters.todos : undefined,
        isRecord(payload?.result) ? payload.result.todos : undefined,
        params.todos,
        isRecord(params.args) ? params.args.todos : undefined,
        isRecord(params.parameters) ? params.parameters.todos : undefined,
        isRecord(params.result) ? params.result.todos : undefined
      ];
      event.todos = candidates.find(Array.isArray) ?? [];
      return event;
    }

    case "session.usage":
      return event;

    case "message.reaction": {
      const rowId = payload?.row_id;
      event.rowId = typeof rowId === "number" && Number.isSafeInteger(rowId) && rowId >= 0 ? rowId : null;
      event.reactionRole = stringValue(payload?.role) ?? "";
      event.reactions = Array.isArray(payload?.reactions)
        ? payload.reactions.flatMap((item) => {
            if (!isRecord(item)) return [];
            const emoji = nonEmptyString(item.emoji);
            if (!emoji) return [];
            return [{ emoji, author: stringValue(item.author) ?? "" }];
          })
        : [];
      return event.rowId === null ? null : event;
    }

    case "plugin.card": {
      const pluginId = nonEmptyString(payload?.plugin_id)?.trim();
      const cardId = nonEmptyString(payload?.card_id)?.trim();
      const text = stringValue(payload?.text);
      if (!pluginId || !cardId || !text?.trim()) return null;
      event.pluginId = pluginId;
      event.cardId = cardId;
      event.text = text;
      const directive = isRecord(payload?.directive) ? payload.directive : null;
      event.directiveName = nonEmptyString(directive?.name);
      event.directiveAttrs = {};
      if (isRecord(directive?.attrs)) {
        for (const [key, value] of Object.entries(directive.attrs)) {
          if (typeof value === "string") event.directiveAttrs[key] = value;
        }
      }
      return event;
    }

    case "btw.complete":
      event.taskId = nonEmptyString(payload?.task_id);
      event.question = stringValue(payload?.question) ?? "";
      event.text = (stringValue(payload?.text) ?? "").trim();
      return event;

    case "prompt.suggestion":
      event.text = (stringValue(payload?.text) ?? "").trim();
      event.turnId = nonEmptyString(payload?.turn_id);
      return event;

    case "groups.changed":
      event.roomIds = Array.isArray(payload?.room_ids)
        ? payload.room_ids.filter((item): item is string => typeof item === "string")
        : null;
      event.broadcastId = nonEmptyString(payload?.broadcast_id);
      return event;

    default:
      // Keep unknown and feature-specific event payloads intact. Individual
      // feature reducers can add stricter validation without losing wire data.
      return event;
  }
}

const SERVER_REQUEST_EVENT_TYPES: Readonly<Record<string, string>> = {
  clarify: "clarify.request",
  approval: "approval.request",
  "vault.unlock_prompt": "vault.unlock.request",
  "vault.save_login": "vault.save_login.request",
  "vault.code": "vault.code.request",
  sudo: "sudo.request",
  secret: "secret.request"
};

/**
 * Convert supported gateway JSON-RPC server requests into the same typed
 * events used by legacy notifications, retaining the original JSON-RPC id
 * so the chat can answer on that exact request.
 */
export function parseGatewayServerRequest(
  id: string,
  method: string,
  params: GatewayRecord
): ParsedGatewayEvent | null {
  const type = SERVER_REQUEST_EVENT_TYPES[method];
  if (!type || !id.trim()) return null;
  return parseGatewayEvent({
    type,
    session_id: params.session_id,
    payload: { ...params, server_request_id: id }
  });
}
