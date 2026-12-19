import { describe, expect, it } from "vitest";
import type { ProjectInfo, SessionInfo, SessionTreeItem } from "@hermes-web/shared";
import { groupSessionsByProject, resolveSessionProject, sessionProjectKey } from "./sessionProject";

function project(id: string, name: string, folders: string[], archived = false, color: string | null = null): ProjectInfo {
  return {
    id, name, folders: folders.map(path => ({ path })), archived, color
  };
}

function session(id: string, cwd?: string, git_repo_root?: string): SessionInfo {
  return { id, cwd, git_repo_root };
}

function item(value: SessionInfo): SessionTreeItem {
  return { session: value, depth: 0, branchStem: null, isFork: false, forkDepth: 0, displayTitle: value.id };
}

describe("session project resolution", () => {
  it("chooses the deepest active project folder containing cwd or repository root", () => {
    const projects = [
      project("root", "Workspace", ["/work"]),
      project("nested", "Nested app", ["/work/app"]),
      project("archived", "Archived", ["/work/app/src"], true)
    ];
    expect(resolveSessionProject(session("s", "/work/app/src/ui", "/work/app"), projects)).toEqual({
      label: "Nested app", color: null, id: "nested"
    });
  });

  it("matches Windows paths case-insensitively across slash styles", () => {
    const projects = [project("win", "Windows project", ["C:\\Work\\Hermes"])];
    expect(resolveSessionProject(session("s", "c:/work/hermes/app", "C:\\Work\\Hermes"), projects)?.label)
      .toBe("Windows project");
  });

  it("falls back to repo-root or cwd leaf labels and returns null without workspace paths", () => {
    expect(resolveSessionProject(session("worktree", "/tmp/worktree", "/repos/hermes"), [])?.label).toBe("hermes");
    expect(resolveSessionProject(session("cwd", "/home/user/app"), [])?.label).toBe("app");
    expect(resolveSessionProject(session("empty"), [])).toBeNull();
    expect(sessionProjectKey(session("empty"), [])).toBe("");
  });
});

describe("session project grouping", () => {
  it("preserves recency order inside groups and places Home last", () => {
    const projects = [
      project("a", "Alpha", ["/alpha"]),
      project("b", "Beta", ["/beta"])
    ];
    const groups = groupSessionsByProject([
      item(session("a1", "/alpha/one")),
      item(session("b1", "/beta/one")),
      item(session("home", undefined)),
      item(session("a2", "/alpha/two"))
    ], projects);
    expect(groups.map(group => group.key)).toEqual(["Alpha", "Beta", ""]);
    expect(groups[0]?.items.map(row => row.session.id)).toEqual(["a1", "a2"]);
    expect(groups[2]?.items.map(row => row.session.id)).toEqual(["home"]);
  });
});
