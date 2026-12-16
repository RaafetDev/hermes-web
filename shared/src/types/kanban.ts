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
  linkCounts?: { parents: number; children: number } | null;
  progress?: { done: number; total: number } | null;
  warnings?: { count: number; highestSeverity?: string | null } | null;
  startedAt?: number | null;
  workerPid?: number | null;
  lastHeartbeatAt?: number | null;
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
export interface BulkKanbanTasksRequest {
  ids: string[];
  status?: string;
  assignee?: string;
  priority?: number;
  archive?: boolean;
  result?: string;
  summary?: string;
  metadata?: Record<string, unknown>;
  reclaim_first?: boolean;
  model_override?: string;
  provider_override?: string;
  clear_model_override?: boolean;
  reasoning_effort?: string;
  clear_reasoning_effort?: boolean;
}
export interface KanbanTaskAction { targetStatus: string; needsConfirm?: boolean; needsSummary?: boolean; }


// Task-detail contracts copied from KanbanTaskModels.kt and KanbanActivityModels.kt.
export interface KanbanTaskLinks { parents: string[]; children: string[]; }
export interface KanbanTaskComment { id: number; author: string; body: string; createdAt: number; }
export interface KanbanTaskDetailEvent { id: number; kind: string; payload?: unknown; createdAt: number; }
export interface KanbanTaskDiagnosticAction { kind: string; label: string; payload?: Record<string, unknown>; suggested?: boolean; }
export interface KanbanTaskDiagnostic { kind: string; severity: string; title: string; detail: string; actions?: KanbanTaskDiagnosticAction[]; count?: number; lastSeenAt?: number; data?: Record<string, unknown>; }
export interface KanbanTaskFull extends KanbanTask {
  maxRuntimeSeconds?: number | null; result?: string | null; createdBy?: string | null;
  modelOverride?: string | null; providerOverride?: string | null; reasoningEffort?: string | null;
  completedAt?: number | null; lastFailureError?: string | null; workspaceKind?: string | null;
  workspacePath?: string | null; branchName?: string | null; consecutiveFailures?: number;
  diagnostics?: KanbanTaskDiagnostic[];
}
export interface KanbanTaskRun {
  id: number; taskId?: string | null; profile?: string | null; stepKey?: string | null;
  status: string; claimLock?: string | null; claimExpires?: number | null;
  maxRuntimeSeconds?: number | null; lastHeartbeatAt?: number | null; outcome?: string | null;
  summary?: string | null; error?: string | null; metadata?: unknown; workerPid?: number | null;
  startedAt?: number | null; endedAt?: number | null;
}
export interface KanbanAttachmentListResponse { attachments: KanbanTaskAttachment[]; }
export interface KanbanAttachmentUploadResponse { attachment?: KanbanTaskAttachment | null; }
export interface KanbanAttachmentDeleteResponse { ok: boolean; id: number; }
export interface KanbanTaskAttachment {
  id: number; taskId?: string | null; filename: string; contentType?: string | null;
  size?: number | null; uploadedBy?: string | null; storedPath?: string | null; createdAt?: number | null;
}
export interface KanbanTaskDetailResponse {
  task: KanbanTaskFull; comments?: KanbanTaskComment[]; events?: KanbanTaskDetailEvent[];
  attachments?: KanbanTaskAttachment[] | null; links?: KanbanTaskLinks; childResults?: Array<{
    id: string; title: string; status: string; latestSummary?: string | null; result?: string | null;
  }>; runs?: KanbanTaskRun[];
}
export interface KanbanWorkerLog { taskId: string; path?: string | null; exists?: boolean; sizeBytes?: number; content?: string; truncated?: boolean; }
export interface KanbanTaskEstimate { ok: boolean; reason?: string | null; estTokens?: number | null; complexity?: string | null; rationale?: string | null; model?: string | null; }
export interface KanbanTaskReassignRequest { profile?: string | null; reclaimFirst?: boolean; reason?: string | null; }
export interface KanbanTaskReassignResponse { ok?: boolean; taskId: string; assignee?: string | null; }
export interface KanbanTaskReclaimResponse { ok?: boolean; taskId: string; }
export interface KanbanTaskLinkResponse { ok: boolean; gated?: boolean; }
export interface KanbanTaskLinkRequest { parentId: string; childId: string; }
export interface KanbanTaskRunResponse { run: KanbanTaskRun; }
export interface KanbanTaskRunInspection {
  runId: number; alive: boolean; pid?: number | null; reason?: string | null;
  cpuPercent?: number | null; memoryRssBytes?: number | null; memoryVmsBytes?: number | null;
  numThreads?: number | null; numFds?: number | null; status?: string | null;
  createTime?: number | null; cmdline?: string[] | null; error?: string | null;
}
export interface KanbanTaskTerminateResponse { ok: boolean; runId: number; taskId: string; }
