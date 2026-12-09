export const SESSION_TITLE_MAX = 40;

/** Matches ChatWsEventReducer.shortSessionTitle exactly, including word-boundary fallback. */
export function shortSessionTitle(title: string): string {
  const trimmed = title.trim();
  if (trimmed.length <= SESSION_TITLE_MAX) return trimmed;

  const cut = trimmed.slice(0, SESSION_TITLE_MAX);
  const lastSpace = cut.lastIndexOf(" ");
  const word = lastSpace >= SESSION_TITLE_MAX / 2 ? cut.slice(0, lastSpace) : cut;
  return word.replace(/[ ,.;:]+$/g, "") + "…";
}

/** Ignore reclaim notices for a different runtime or a mismatched stored-session alias. */
export function isCurrentSessionReclaimed(
  currentRuntimeSessionId: string | null | undefined,
  selectedStoredSessionId: string | null | undefined,
  eventRuntimeSessionId: string | null | undefined,
  eventStoredSessionId: string | null | undefined
): boolean {
  if (!currentRuntimeSessionId || eventRuntimeSessionId !== currentRuntimeSessionId) return false;
  if (eventStoredSessionId && selectedStoredSessionId && eventStoredSessionId !== selectedStoredSessionId) {
    return false;
  }
  return true;
}

export function shouldApplySessionTitle(
  storedSessionId: string | null | undefined,
  title: string | null | undefined,
  selectedSessionId: string,
  knownSessionIds: readonly string[]
): boolean {
  const id = storedSessionId?.trim();
  return Boolean(id && title?.trim() && (id === selectedSessionId || knownSessionIds.includes(id)));
}
