export interface ServerRequestIdentity {
  requestId: string | null;
  serverRequestId: string | null;
}

/** Match a request.cancel id against either modern JSON-RPC or legacy prompt identity. */
export function matchesCancelledServerRequest(
  prompt: ServerRequestIdentity | null | undefined,
  cancelledId: string | null | undefined
): boolean {
  if (!prompt || !cancelledId) return false;
  return prompt.serverRequestId === cancelledId || prompt.requestId === cancelledId;
}

export interface PromptEventIdentity {
  requestId?: string | null;
  serverRequestId?: string | null;
}

/** Match expiry against the strongest available identity, as Android does. */
export function matchesPromptExpiry(
  prompt: ServerRequestIdentity | null | undefined,
  event: PromptEventIdentity
): boolean {
  if (!prompt) return false;
  if (event.serverRequestId !== null && event.serverRequestId !== undefined) {
    return prompt.serverRequestId === event.serverRequestId;
  }
  if (event.requestId !== null && event.requestId !== undefined) {
    return prompt.requestId === event.requestId;
  }
  return true;
}
