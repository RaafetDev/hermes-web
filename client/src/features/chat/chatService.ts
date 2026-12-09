import { mobileGatewayMethods, type MobileGatewayMethod } from "../../services/gateway/methods";

/** Gateway-visible image reference accepted by the upstream prompt.submit contract. */
export interface PromptImageRef {
  path: string;
  mime: string;
}

/**
 * Wire fields mirror upstream data/ws/contract/SessionPrompt.kt.
 * False/empty optional values are omitted exactly as the Android transport does.
 */
export interface PromptSubmitInput {
  sessionId: string;
  text: string;
  queued?: boolean;
  attachments?: readonly PromptImageRef[];
  submissionId?: string;
  /** Local validation escape hatch for sessions where attachments were attached separately. */
  allowEmptyText?: boolean;
}

export interface PromptSubmitResult {
  status?: string;
  admission_id?: string;
  user_row_id?: number;
}

export interface GatewayRpcSender {
  sendRpc<T = unknown>(
    method: MobileGatewayMethod,
    params: Record<string, unknown>,
    timeoutMs?: number
  ): Promise<T>;
}

/**
 * Submit one prompt through the existing Hermes JSON-RPC gateway.
 *
 * This is intentionally a transport adapter, not a chat state machine:
 * it does not retry, infer delivery, create optimistic transcript rows, or
 * acknowledge a send before the gateway returns. Those behaviors require
 * the Android ChatViewModel/ChatSendStore reconciliation flow.
 */
export async function submitPrompt(
  gateway: GatewayRpcSender,
  input: PromptSubmitInput
): Promise<PromptSubmitResult> {
  if (!input.sessionId.trim()) {
    throw new TypeError("A runtime session ID is required");
  }
  if (!input.text.trim() && !input.allowEmptyText && !input.attachments?.length) {
    throw new TypeError("Prompt text must not be blank unless an attachment is being submitted");
  }

  const attachments = input.attachments?.map((attachment) => {
    if (!attachment.path.trim() || !attachment.mime.trim()) {
      throw new TypeError("Prompt image references require a path and MIME type");
    }
    return { path: attachment.path, mime: attachment.mime };
  });

  const params: Record<string, unknown> = {
    session_id: input.sessionId,
    text: input.text
  };

  // Android serializes queued=false as null, so the key is absent on the wire.
  if (input.queued === true) params.queued = true;
  if (attachments && attachments.length > 0) params.attachments = attachments;
  // Preserve the caller's exact ID after checking blankness, matching takeIf(String::isNotBlank).
  if (input.submissionId?.trim()) params.submission_id = input.submissionId;

  // clarify_batch is intentionally not set: it is only sent by Android after
  // session-authority + canonical-clarify-batch capability negotiation.
  return gateway.sendRpc<PromptSubmitResult>(mobileGatewayMethods.PROMPT_SUBMIT, params);
}

/** Mirrors upstream SessionInterruptParams / SessionInterruptResult. */
export interface SessionInterruptResult {
  status?: string;
}

/** Interrupt only the current runtime session; terminal state still comes from gateway events. */
export async function interruptSession(
  gateway: GatewayRpcSender,
  runtimeSessionId: string
): Promise<SessionInterruptResult> {
  if (!runtimeSessionId.trim()) {
    throw new TypeError("A runtime session ID is required");
  }
  return gateway.sendRpc<SessionInterruptResult>(
    mobileGatewayMethods.SESSION_INTERRUPT,
    { session_id: runtimeSessionId }
  );
}

export interface SessionCorrectionResult {
  status?: string;
  text?: string;
  user_row_id?: number;
}

/** Redirect the active turn with a corrective replacement, matching SessionCorrectionParams. */
export async function redirectSession(
  gateway: GatewayRpcSender,
  runtimeSessionId: string,
  text: string
): Promise<SessionCorrectionResult> {
  if (!runtimeSessionId.trim()) throw new TypeError("A runtime session ID is required");
  if (!text.trim()) throw new TypeError("A correction prompt is required");
  return gateway.sendRpc<SessionCorrectionResult>(mobileGatewayMethods.SESSION_REDIRECT, {
    session_id: runtimeSessionId,
    text
  });
}

/** Steer the active turn without replacing its current instruction. */
export async function steerSession(
  gateway: GatewayRpcSender,
  runtimeSessionId: string,
  text: string
): Promise<SessionCorrectionResult> {
  if (!runtimeSessionId.trim()) throw new TypeError("A runtime session ID is required");
  if (!text.trim()) throw new TypeError("A steering instruction is required");
  return gateway.sendRpc<SessionCorrectionResult>(mobileGatewayMethods.SESSION_STEER, {
    session_id: runtimeSessionId,
    text
  });
}

/** Generate the exact per-submit identity used on the session-authority route. */
export function createSubmissionId(): string {
  if (typeof crypto === "undefined" || typeof crypto.randomUUID !== "function") {
    throw new Error("Secure prompt submission IDs require Web Crypto");
  }
  return crypto.randomUUID();
}

/** Execute a slash command through command.dispatch only (for source-defined dedicated handlers). */
export function dispatchSlashCommand(
  gateway: GatewayRpcSender,
  sessionId: string,
  command: string
): Promise<Record<string, unknown>> {
  if (!sessionId.trim()) throw new TypeError("A runtime session ID is required");
  const [head = "", ...tail] = command.trim().split(/\s+/);
  const name = head.toLowerCase().replace(/^\//, "");
  if (!name) throw new TypeError("A slash command name is required");
  return gateway.sendRpc<Record<string, unknown>>(mobileGatewayMethods.COMMAND_DISPATCH, {
    name,
    arg: tail.join(" "),
    session_id: sessionId
  });
}

/**
 * Switch the active runtime session model through the gateway config API.
 * Android routes /model here (not command.dispatch or prompt.submit).
 */
export async function switchSessionModel(
  gateway: GatewayRpcSender,
  runtimeSessionId: string,
  spec: string,
  confirmExpensive = false
): Promise<Record<string, unknown>> {
  if (!runtimeSessionId.trim()) throw new TypeError("A runtime session ID is required");
  const value = spec.trim();
  if (!value) throw new TypeError("A model specification is required");
  const params: Record<string, unknown> = {
    key: "model",
    value,
    session_id: runtimeSessionId
  };
  if (confirmExpensive) params.confirm_expensive_model = true;
  const result = await gateway.sendRpc<Record<string, unknown>>(mobileGatewayMethods.CONFIG_SET, params);
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    throw new Error("Invalid model config.set response.");
  }
  if (typeof result.key === "string" && result.key !== "model") {
    throw new Error("Gateway returned a config.set response for a different key.");
  }
  return result;
}

/** Run context compression against the active runtime session (Android timeout: 5 minutes). */
export async function compressSessionContext(
  gateway: GatewayRpcSender,
  runtimeSessionId: string,
  focusTopic = ""
): Promise<Record<string, unknown>> {
  if (!runtimeSessionId.trim()) throw new TypeError("A runtime session ID is required");
  const params: Record<string, unknown> = { session_id: runtimeSessionId };
  if (focusTopic.trim()) params.focus_topic = focusTopic.trim();
  const result = await gateway.sendRpc<Record<string, unknown>>(mobileGatewayMethods.SESSION_COMPRESS, params, 300_000);
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    throw new Error("Invalid session.compress response.");
  }
  return result;
}

/** Dispatch a context-aware side question without submitting it to the session transcript. */
export interface SideQuestionResult {
  task_id?: string | null;
}

export async function submitSideQuestion(
  gateway: GatewayRpcSender,
  runtimeSessionId: string,
  question: string
): Promise<SideQuestionResult> {
  if (!runtimeSessionId.trim()) throw new TypeError("A runtime session ID is required");
  const text = question.trim();
  if (!text) throw new TypeError("A side question is required");
  const result = await gateway.sendRpc<SideQuestionResult>(mobileGatewayMethods.PROMPT_BTW, {
    session_id: runtimeSessionId,
    text
  });
  if (typeof result !== "object" || result === null || Array.isArray(result)) {
    throw new Error("Invalid prompt.btw response.");
  }
  if (result.task_id != null && typeof result.task_id !== "string") {
    throw new Error("Invalid prompt.btw task ID.");
  }
  return result;
}

export interface SessionBranchResult {
  session_id: string;
  stored_session_id?: string;
  title?: string;
}

/** Fork the current runtime session, falling back only for gateways without branch_whole. */
export async function createSessionBranch(
  gateway: GatewayRpcSender,
  runtimeSessionId: string,
  name?: string
): Promise<SessionBranchResult> {
  if (!runtimeSessionId.trim()) throw new TypeError("A runtime session ID is required");
  const params: Record<string, unknown> = { session_id: runtimeSessionId };
  if (name?.trim()) params.name = name.trim();

  let result: Record<string, unknown>;
  try {
    result = await gateway.sendRpc<Record<string, unknown>>(mobileGatewayMethods.SESSION_BRANCH_WHOLE, params);
  } catch (cause) {
    const code = typeof cause === "object" && cause !== null && "code" in cause
      ? (cause as { code?: unknown }).code
      : null;
    if (code !== -32601) throw cause;
    result = await gateway.sendRpc<Record<string, unknown>>(mobileGatewayMethods.SESSION_BRANCH, params);
  }

  const runtimeId = typeof result.session_id === "string" ? result.session_id.trim() : "";
  if (!runtimeId) throw new Error("Gateway branch response did not include a runtime session ID.");
  const storedId = typeof result.stored_session_id === "string" && result.stored_session_id.trim()
    ? result.stored_session_id.trim()
    : runtimeId;
  const title = typeof result.title === "string" && result.title.trim() ? result.title.trim() : undefined;
  return { session_id: runtimeId, stored_session_id: storedId, ...(title ? { title } : {}) };
}
