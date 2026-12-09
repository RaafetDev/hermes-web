export interface ReplyFailure {
  id: string;
  details: string;
}

/** The gateway's terminal interruption strings are system notices, never assistant prose. */
export const REPETITION_LOOP_INTERRUPTED =
  "[the reply degenerated into a repetition loop and was interrupted]";
export const CONTINUING_NOTICE = "Continuing…";
export const OPERATION_INTERRUPTED_NOTICE = "Operation interrupted.";

const OPERATION_INTERRUPTED = /^Operation interrupted(?:\.|(?::| during) [^\n]*\.)$/;

export function isGatewayInterruptSentinel(text: string): boolean {
  const trimmed = text.trim();
  return trimmed === REPETITION_LOOP_INTERRUPTED || OPERATION_INTERRUPTED.test(trimmed);
}

export function isTitleGenerationFailure(text: string | null | undefined): boolean {
  const value = text?.toLowerCase();
  return !!value && value.includes("title") &&
    (value.includes("generat") || value.includes("auxiliary"));
}

/** A terminal status=error is a failed reply; RPC and transport errors are separate. */
export function replyFailureFromPayload(
  payload: Record<string, unknown> | null,
  fallback: string,
  completionId?: string | null,
  eventSeq?: number | null
): ReplyFailure | null {
  if (payload?.status !== "error") return null;
  const surface = isRecord(payload.error_surface) ? payload.error_surface : null;
  const details: string[] = [];
  for (const key of ["layer", "code", "provider", "model"]) {
    const value = surface?.[key];
    if (typeof value === "string" && value.trim()) details.push(key + ": " + value);
  }
  const error = typeof payload.error === "string" && payload.error.trim()
    ? payload.error
    : payload.partial === true ? "Unknown gateway error" : fallback;
  details.push(error);
  return {
    id: completionId?.trim()
      ? "reply-failure-" + completionId.trim()
      : typeof eventSeq === "number" ? "reply-failure-seq-" + eventSeq : "reply-failure-current",
    details: sanitizeReplyErrorDetails(details.join("\n"))
  };
}

/** Best-effort credential scrubbing before a terminal error is shown or copied. */
export function sanitizeReplyErrorDetails(raw: string | null | undefined): string {
  if (!raw?.trim()) return "Unknown gateway error";
  let safe = raw.slice(0, 8192);
  safe = safe.replace(PRIVATE_KEY, "[REDACTED]");
  safe = safe.replace(HEADER, (_match, prefix: string) => prefix + "[REDACTED]");
  safe = safe.replace(URL, "[REDACTED URL]");
  safe = safe.replace(SECRET_ASSIGNMENT, (_match, prefix: string) => prefix + "[REDACTED]");
  safe = safe.replace(BEARER, "Bearer [REDACTED]");
  safe = safe.replace(PROVIDER_KEY, "[REDACTED]");
  return safe.slice(0, 8192);
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

const PRIVATE_KEY = /-----BEGIN [^-]*PRIVATE KEY-----[\s\S]*?(?:-----END [^-]*PRIVATE KEY-----|$)/g;
const HEADER = /^([ \t]*(?:authorization|proxy-authorization|set-cookie|cookie)\s*:\s*)[^\r\n]*/gim;
const URL = /(?:https?|wss?):\/\/[^\s<>"']+/gi;
const SECRET_ASSIGNMENT = /((?<![\w-])["']?[\w-]{0,128}(?:token|secret|password|passwd|api[_-]?key|authorization|cookie)[\w-]{0,128}["']?\s*[:=]\s*)(?:"[^"]*"?|'[^']*'?|[^\r\n,;}]+)/gi;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const PROVIDER_KEY = /\b(?:sk-[A-Za-z0-9_-]+|gh[pousr]_[A-Za-z0-9_]+|github_pat_[A-Za-z0-9_]+)\b/g;

export interface ReplyFailureProjectionIdentity {
  messageId: string | null;
  failureId: string;
  completionId: string | null;
}

/** Mirrors the Android reducer's single transient failed-reply identity for this session lifecycle. */
export function resolveReplyFailureProjectionIdentity(args: {
  sessionIdentity: string;
  completionId?: string | null;
  candidateFailureId: string;
  existing?: ReplyFailureProjectionIdentity | null;
  hasPartial: boolean;
}): ReplyFailureProjectionIdentity {
  const eventCompletionId = args.completionId?.trim() || null;
  const completionId = eventCompletionId ?? args.existing?.completionId ?? null;
  const failureId = args.existing?.failureId ??
    (eventCompletionId
      ? "reply-failure-" + args.sessionIdentity + "-" + eventCompletionId
      : args.candidateFailureId);
  const messageId = args.existing?.messageId ??
    (eventCompletionId
      ? "reply-failure-message-" + eventCompletionId
      : args.hasPartial ? "reply-failure-message-" + failureId : null);
  return { messageId, failureId, completionId };
}
