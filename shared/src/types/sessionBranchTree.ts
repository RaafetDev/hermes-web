import type { SessionInfo, SessionTreeItem } from "./sessions.js";

function recency(session: SessionInfo): number {
  return session.last_active ?? session.started_at ?? 0;
}

function forkParentId(session: SessionInfo): string | null {
  if (session._reset_from?.trim()) return null;
  const branchedFrom = session._branched_from?.trim();
  if (branchedFrom) return branchedFrom;
  const parent = session.parent_session_id?.trim();
  return parent || null;
}

function treeItem(session: SessionInfo, depth: number, siblingIndex: number, siblingCount: number): SessionTreeItem {
  const isFork = forkParentId(session) !== null;
  const title = (session.title?.trim() ? session.title : null)
    || (session.display_name?.trim() ? session.display_name : null)
    || (isFork && depth > 0 ? `branch ${siblingIndex + 1}` : session.preview?.trim() ? session.preview.slice(0, 80) : "Untitled");
  return {
    session,
    depth,
    branchStem: depth === 0 ? null : siblingIndex === siblingCount - 1 ? "└─" : "├─",
    isFork,
    forkDepth: depth > 0 ? depth : 0,
    displayTitle: title
  };
}

/** Port of session-branch-tree.ts#flattenSessionsWithBranches. */
export function flattenSessionsWithBranches(sessions: SessionInfo[], preserveOrder = false): SessionTreeItem[] {
  if (sessions.length < 2) return sessions.map((session) => treeItem(session, 0, 0, 1));

  const byVisibleId = new Map<string, SessionInfo>();
  for (const session of sessions) {
    byVisibleId.set(session.id, session);
    const lineageRoot = session._lineage_root_id?.trim();
    if (lineageRoot) byVisibleId.set(lineageRoot, session);
  }

  const childrenByParent = new Map<string, SessionInfo[]>();
  const nestedIds = new Set<string>();
  for (const session of sessions) {
    const parentId = forkParentId(session);
    if (!parentId) continue;
    const parent = byVisibleId.get(parentId);
    if (!parent || parent.id === session.id) continue;
    nestedIds.add(session.id);
    const children = childrenByParent.get(parent.id) ?? [];
    children.push(session);
    childrenByParent.set(parent.id, children);
  }
  for (const children of childrenByParent.values()) children.sort((a, b) => recency(b) - recency(a));

  const groupRecencyMemo = new Map<string, number>();
  function groupRecency(session: SessionInfo): number {
    const cached = groupRecencyMemo.get(session.id);
    if (cached !== undefined) return cached;
    groupRecencyMemo.set(session.id, recency(session));
    const result = (childrenByParent.get(session.id) ?? []).reduce(
      (max, child) => Math.max(max, groupRecency(child)),
      recency(session)
    );
    groupRecencyMemo.set(session.id, result);
    return result;
  }

  const output: SessionTreeItem[] = [];
  const seen = new Set<string>();
  function emit(session: SessionInfo, depth: number, siblingIndex: number, siblingCount: number): void {
    if (seen.has(session.id)) return;
    seen.add(session.id);
    output.push(treeItem(session, depth, siblingIndex, siblingCount));
    const children = childrenByParent.get(session.id) ?? [];
    children.forEach((child, index) => emit(child, depth + 1, index, children.length));
  }

  const roots = sessions.map((session, index) => ({ session, index })).filter(({ session }) => !nestedIds.has(session.id));
  const ordered = preserveOrder
    ? roots
    : [...roots].sort((a, b) => groupRecency(b.session) - groupRecency(a.session) || a.index - b.index);
  ordered.forEach(({ session }, index) => emit(session, 0, index, ordered.length));
  sessions.filter((session) => !seen.has(session.id)).forEach((session) => emit(session, 0, 0, 1));
  return output;
}
