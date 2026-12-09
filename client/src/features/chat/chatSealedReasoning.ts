/**
 * Removes reasoning traces that were already sealed into earlier segments of
 * the current turn. The gateway may resend the entire turn trace after a tool
 * call; only the leading, already-rendered traces are removed.
 */
export function stripSealedReasoning(reasoning: string, sealedReasoning: readonly string[]): string {
  if (sealedReasoning.length === 0 || reasoning.trim().length === 0) return reasoning;
  let rest = reasoning.trim();
  let stripped = false;
  for (const sealed of sealedReasoning) {
    const trace = sealed.trim();
    if (trace && rest.startsWith(trace)) {
      rest = rest.slice(trace.length).trimStart();
      stripped = true;
    }
  }
  return stripped ? rest : reasoning;
}

/**
 * Resolve reasoning.available without duplicating assistant narration or a
 * segment that has already been sealed into the live transcript.
 */
export function projectReasoningAvailable(
  text: string | null | undefined,
  sealedReasoning: readonly string[],
  liveAssistantText: string,
  lastSealedAssistantText: string
): string | null {
  if (!text?.trim()) return null;
  const projected = stripSealedReasoning(text, sealedReasoning);
  const normalized = projected.trim();
  if (!normalized) return null;
  if (normalized === liveAssistantText.trim()) return null;
  if (normalized === lastSealedAssistantText.trim()) return null;
  return projected;
}
