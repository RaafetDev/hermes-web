import { parseLenientNullableBoolean, type ProjectInfo, type SessionInfo, type SessionTreeItem } from "@hermes-web/shared";

export interface SessionProject {
  label: string;
  color: string | null;
  id: string | null;
}

export interface ProjectGroup {
  key: string;
  color: string | null;
  projectId: string | null;
  items: SessionTreeItem[];
}

export interface ProjectChoice {
  key: string;
  color: string | null;
  count: number;
}

export const NO_PROJECT_KEY = "";

function pathSegments(path: string): string[] {
  return path.trim().split(/[\\/]+/).filter(Boolean);
}

function isWindowsPath(path: string): boolean {
  const trimmed = path.trim();
  return /^[A-Za-z]:[\\/]/.test(trimmed) || trimmed.startsWith("\\\\") || trimmed.startsWith("//");
}

function comparisonSegments(path: string): string[] {
  const segments = pathSegments(path);
  return isWindowsPath(path) ? segments.map(segment => segment.toLowerCase()) : segments;
}

function isPathUnder(folder: string, target: string): boolean {
  const parent = comparisonSegments(folder);
  const child = comparisonSegments(target);
  return parent.length > 0 &&
    parent.length <= child.length &&
    parent.every((segment, index) => segment === child[index]);
}

function pathLeaf(path: string): string {
  return pathSegments(path).at(-1) ?? path.trim();
}

export function resolveSessionProject(session: SessionInfo, projects: readonly ProjectInfo[]): SessionProject | null {
  const cwd = session.cwd?.trim() ?? "";
  const recordedRoot = session.git_repo_root?.trim() ?? "";
  const repoRoot = recordedRoot || cwd;
  if (!cwd && !repoRoot) return null;

  let owner: { project: ProjectInfo; folder: string } | null = null;
  for (const project of projects) {
    if (parseLenientNullableBoolean(project.archived)) continue;
    for (const folder of project.folders ?? []) {
      if (!isPathUnder(folder.path, cwd) && !isPathUnder(folder.path, repoRoot)) continue;
      if (!owner || pathSegments(folder.path).length > pathSegments(owner.folder).length) {
        owner = { project, folder: folder.path };
      }
    }
  }

  if (owner) {
    return {
      label: owner.project.name.trim() || pathLeaf(owner.folder),
      color: owner.project.color ?? null,
      id: owner.project.id
    };
  }

  const autoRoot = !cwd || isPathUnder(repoRoot, cwd) ? repoRoot : "";
  const label = [autoRoot, recordedRoot, cwd]
    .map(path => pathLeaf(path))
    .find(value => value.length > 0);
  return label ? { label, color: null, id: null } : null;
}

export function sessionProjectKey(session: SessionInfo, projects: readonly ProjectInfo[]): string {
  return resolveSessionProject(session, projects)?.label ?? NO_PROJECT_KEY;
}

export function groupSessionsByProject(
  items: readonly SessionTreeItem[],
  projects: readonly ProjectInfo[]
): ProjectGroup[] {
  const groups = new Map<string, ProjectGroup>();
  for (const item of items) {
    const project = resolveSessionProject(item.session, projects);
    const key = project?.label ?? NO_PROJECT_KEY;
    let group = groups.get(key);
    if (!group) {
      group = { key, color: project?.color ?? null, projectId: project?.id ?? null, items: [] };
      groups.set(key, group);
    } else {
      group.color ??= project?.color ?? null;
      group.projectId ??= project?.id ?? null;
    }
    group.items.push(item);
  }
  return [...groups.values()].sort((a, b) => Number(a.key === NO_PROJECT_KEY) - Number(b.key === NO_PROJECT_KEY));
}

export function projectChoices(items: readonly SessionTreeItem[], projects: readonly ProjectInfo[]): ProjectChoice[] {
  return groupSessionsByProject(items, projects).map(group => ({
    key: group.key,
    color: group.color,
    count: group.items.length
  }));
}
