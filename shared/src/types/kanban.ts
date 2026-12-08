export interface KanbanBoard {
  slug: string;
  name?: string | null;
  description?: string | null;
  isCurrent?: boolean;
  total?: number | null;
  counts?: Record<string, number>;
  defaultWorkdir?: string | null;
  defaultWorkspaceKind?: string | null;
  projectId?: string | null;
  projectName?: string | null;
  createdAt?: number | null;
  archived?: boolean;
}
export interface KanbanTask {
  id: string;
  title: string;
  body?: string | null;
  status: string;
  assignee?: string | null;
  priority?: number | null;
  tenant?: string | null;
  createdAt?: number | null;
  latestSummary?: string | null;
  commentCount?: number;
  currentRunId?: number | null;
  workflowTemplateId?: string | null;
  currentStepKey?: string | null;
}
export interface KanbanColumn { name: string; tasks: KanbanTask[]; }
export interface KanbanBoardsResponse { boards: KanbanBoard[]; current?: string | null; }
export interface KanbanBoardResponse { columns: KanbanColumn[]; assignees?: string[] | null; tenants?: string[] | null; latest_event_id?: number | null; now?: number; }
export interface CreateKanbanBoardRequest { slug: string; name?: string; description?: string; projectId?: string; switch?: boolean; }
export interface CreateKanbanBoardResponse { board?: KanbanBoard | null; current?: string | null; }
export interface UpdateKanbanBoardRequest { name?: string; description?: string; defaultWorkdir?: string; projectId?: string; }
export interface UpdateKanbanBoardResponse { board?: KanbanBoard | null; }
export interface DeleteKanbanBoardResponse { result?: unknown; current?: string | null; }
export interface CreateKanbanTaskRequest {
  title: string; body?: string; assignee?: string; tenant?: string; priority?: number;
  workspace_kind?: string; workspace_path?: string; parents?: string[]; triage?: boolean;
  max_runtime_seconds?: number; skills?: string[]; goal_mode?: boolean; goal_max_turns?: number;
  model_override?: string; provider_override?: string; reasoning_effort?: string; project_id?: string;
}
export interface CreateKanbanTaskResponse { task?: KanbanTask | null; warning?: string | null; }
export interface UpdateKanbanTaskRequest {
  status?: string; assignee?: string; priority?: number; title?: string; body?: string;
  result?: string; block_reason?: string; summary?: string; clear_model_override?: boolean;
  model_override?: string; provider_override?: string; reasoning_effort?: string; clear_reasoning_effort?: boolean;
}
export interface UpdateKanbanTaskResponse { task?: KanbanTask | null; }
export interface BulkKanbanTaskResult { id: string; ok: boolean; error?: string | null; }
export interface BulkKanbanTasksResponse { results: BulkKanbanTaskResult[]; }
export interface KanbanTaskAction { targetStatus: string; needsConfirm?: boolean; needsSummary?: boolean; }
