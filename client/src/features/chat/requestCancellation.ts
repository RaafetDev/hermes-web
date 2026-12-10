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
