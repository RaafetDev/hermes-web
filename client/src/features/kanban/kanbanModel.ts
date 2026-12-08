import type { KanbanTask, KanbanTaskAction } from "@hermes-web/shared/types";

/** Mirrors KanbanStatusConstraints.kt: runtime-owned columns cannot be move targets. */
export const KANBAN_LOCKED_TARGETS = new Set(["running", "review", "scheduled"]);
export function isKanbanWritableTarget(status: string): boolean {
  return !KANBAN_LOCKED_TARGETS.has(status.toLowerCase()) && status.toLowerCase() !== "archived";
}

/** Mirrors kanbanActionsForStatus() in KanbanViewModel.kt. */
export function kanbanActionsForStatus(status: string): KanbanTaskAction[] {
  switch (status.toLowerCase()) {
    case "triage": return [{ targetStatus: "ready" }, { targetStatus: "archived", needsConfirm: true }];
    case "todo": case "scheduled": return [{ targetStatus: "triage" }, { targetStatus: "ready" }, { targetStatus: "archived", needsConfirm: true }];
    case "ready": return [{ targetStatus: "triage" }, { targetStatus: "blocked", needsConfirm: true }, { targetStatus: "done", needsConfirm: true, needsSummary: true }, { targetStatus: "archived", needsConfirm: true }];
    case "running": return [{ targetStatus: "triage" }, { targetStatus: "ready" }, { targetStatus: "blocked", needsConfirm: true }, { targetStatus: "done", needsConfirm: true, needsSummary: true }, { targetStatus: "archived", needsConfirm: true }];
    case "blocked": return [{ targetStatus: "triage" }, { targetStatus: "ready" }, { targetStatus: "done", needsConfirm: true, needsSummary: true }, { targetStatus: "archived", needsConfirm: true }];
    case "review": case "done": return [{ targetStatus: "triage" }, { targetStatus: "ready" }, { targetStatus: "archived", needsConfirm: true }];
    case "archived": return [{ targetStatus: "triage" }, { targetStatus: "ready" }];
    default: return [];
  }
}
export function filterKanbanTasks(tasks: KanbanTask[], query: string): KanbanTask[] {
  const value = query.trim().toLowerCase();
  if (!value) return tasks;
  return tasks.filter(task => [task.title, task.body, task.status, task.assignee, task.id].some(part => part?.toLowerCase().includes(value)));
}
export function kanbanTaskStatusLabel(status: string): string {
  return status.replace(/[_-]+/g, " ").replace(/\b\w/g, letter => letter.toUpperCase());
}
