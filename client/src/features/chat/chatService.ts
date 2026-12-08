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
    params: Record<string, unknown>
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
