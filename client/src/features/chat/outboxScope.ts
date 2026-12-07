/**
 * Derive a stable, non-reversible browser outbox scope from a dashboard endpoint
 * and the authenticated identity. Raw tokens/passwords are never returned or persisted.
 */
export async function deriveOutboxScope(endpoint: string, authIdentity: string): Promise<string> {
  const canonicalEndpoint = new URL(endpoint).toString();
  const input = new TextEncoder().encode(`${canonicalEndpoint}\u0000${authIdentity}`);

  if (typeof crypto !== "undefined" && crypto.subtle) {
    try {
      const digest = await crypto.subtle.digest("SHA-256", input);
      const fingerprint = Array.from(new Uint8Array(digest), (byte) =>
        byte.toString(16).padStart(2, "0")
      ).join("");
      return `${canonicalEndpoint}#${fingerprint}`;
    } catch {
      // Fall through to a per-tab scope if WebCrypto is unavailable or blocked.
    }
  }

  const ephemeral = typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
    ? crypto.randomUUID()
    : `${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
  return `${canonicalEndpoint}#ephemeral-${ephemeral}`;
}
