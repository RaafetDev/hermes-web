import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import { HermesKanbanEventsClient } from "./kanbanEvents";
import type {
  KanbanBoard, KanbanBoardsResponse, KanbanBoardResponse, CreateKanbanBoardRequest,
  CreateKanbanBoardResponse, UpdateKanbanBoardRequest, UpdateKanbanBoardResponse,
  DeleteKanbanBoardResponse, CreateKanbanTaskRequest, CreateKanbanTaskResponse,
  UpdateKanbanTaskRequest, UpdateKanbanTaskResponse, BulkKanbanTasksResponse,
  KanbanTaskDetailResponse, KanbanWorkerLog, KanbanTaskEstimate, KanbanTaskReassignRequest,
  KanbanTaskReassignResponse, KanbanTaskReclaimResponse, KanbanTaskLinkRequest, KanbanTaskLinkResponse,
  KanbanTaskRunResponse, KanbanTaskRunInspection, KanbanTaskTerminateResponse,
  KanbanAttachmentListResponse, KanbanAttachmentUploadResponse, KanbanAttachmentDeleteResponse,
  BulkKanbanTasksRequest
} from "@hermes-web/shared/types";

export interface KanbanServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}
function pathId(id: string): string {
  if (!id.trim()) throw new TypeError("Kanban identifier is required");
  return encodeURIComponent(id);
}
/** REST contracts from KanbanApiService.kt at the pinned Android baseline. */
export class HermesKanbanService {
  private readonly client: HermesHttpClient;
  private readonly options: KanbanServiceOptions;
  constructor(options: KanbanServiceOptions) { this.options = options; this.client = new HermesHttpClient(options); }
  createEventsClient(): HermesKanbanEventsClient { return new HermesKanbanEventsClient(this.options); }

  getBoards(includeArchived = false): Promise<KanbanBoardsResponse> {
    return this.client.request(`api/plugins/kanban/boards?include_archived=${String(includeArchived)}`);
  }
  getBoard(board: string, includeArchived = false, tenant?: string | null, workflowTemplateId?: string | null, currentStepKey?: string | null): Promise<KanbanBoardResponse> {
    const query = new URLSearchParams({ board, include_archived: String(includeArchived) });
    if (tenant) query.set("tenant", tenant);
    if (workflowTemplateId) query.set("workflow_template_id", workflowTemplateId);
    if (currentStepKey) query.set("current_step_key", currentStepKey);
    return this.client.request(`api/plugins/kanban/board?${query.toString()}`);
  }
  createBoard(body: CreateKanbanBoardRequest): Promise<CreateKanbanBoardResponse> {
    return this.client.request("api/plugins/kanban/boards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  updateBoard(slug: string, body: UpdateKanbanBoardRequest): Promise<UpdateKanbanBoardResponse> {
    return this.client.request(`api/plugins/kanban/boards/${pathId(slug)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  switchBoard(slug: string): Promise<void> {
    return this.client.request(`api/plugins/kanban/boards/${pathId(slug)}/switch`, { method: "POST" });
  }
  exportBoard(slug: string, body: Record<string, unknown> = {}): Promise<unknown> {
    return this.client.request(`api/plugins/kanban/boards/${pathId(slug)}/export`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  importBoard(body: Record<string, unknown>): Promise<unknown> {
    return this.client.request("api/plugins/kanban/boards/import", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  archiveBoard(slug: string): Promise<DeleteKanbanBoardResponse> {
    if (slug.toLowerCase() === "default") throw new TypeError("The default Kanban board cannot be archived");
    return this.client.request(`api/plugins/kanban/boards/${pathId(slug)}?delete=false`, { method: "DELETE" });
  }
  createTask(board: string, body: CreateKanbanTaskRequest): Promise<CreateKanbanTaskResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks?${query.toString()}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  updateTask(taskId: string, board: string, body: UpdateKanbanTaskRequest): Promise<UpdateKanbanTaskResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}?${query.toString()}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  deleteTask(taskId: string, board: string): Promise<void> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}?${query.toString()}`, { method: "DELETE" });
  }
  getTask(taskId: string, board: string, runStateType?: string | null, runStateName?: string | null): Promise<KanbanTaskDetailResponse> {
    const query = new URLSearchParams({ board });
    if (runStateType) query.set("run_state_type", runStateType);
    if (runStateName) query.set("run_state_name", runStateName);
    return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}?${query.toString()}`);
  }
  addComment(taskId: string, board: string, body: string): Promise<void> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}/comments?${query.toString()}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ body })
    });
  }
  reassignTask(taskId: string, board: string, body: KanbanTaskReassignRequest = {}): Promise<KanbanTaskReassignResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}/reassign?${query.toString()}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  }
  reclaimTask(taskId: string, board: string, reason?: string): Promise<KanbanTaskReclaimResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}/reclaim?${query.toString()}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reason ? { reason } : {})
    });
  }
  getTaskLog(taskId: string, board: string, tail = 16384): Promise<KanbanWorkerLog> {
    const query = new URLSearchParams({ board, tail: String(tail) });
    return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}/log?${query.toString()}`);
  }
  estimateNew(body: Record<string, string>): Promise<KanbanTaskEstimate> {
    return this.client.request("api/plugins/kanban/estimate", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  uploadAttachment(taskId: string, board: string, file: File): Promise<KanbanAttachmentUploadResponse> {
    const query = new URLSearchParams({ board }); const form = new FormData(); form.append("file", file, file.name);
    return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}/attachments?${query.toString()}`, { method: "POST", body: form });
  }
  listAttachments(taskId: string, board: string): Promise<KanbanAttachmentListResponse> {
    const query = new URLSearchParams({ board }); return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}/attachments?${query.toString()}`);
  }
  downloadAttachment(attachmentId: number, board: string): Promise<Response> {
    const query = new URLSearchParams({ board }); return this.client.requestStream(`api/plugins/kanban/attachments/${pathId(String(attachmentId))}?${query.toString()}`);
  }
  deleteAttachment(attachmentId: number, board: string): Promise<KanbanAttachmentDeleteResponse> {
    const query = new URLSearchParams({ board }); return this.client.request(`api/plugins/kanban/attachments/${pathId(String(attachmentId))}?${query.toString()}`, { method: "DELETE" });
  }
  getActiveWorkers(board: string): Promise<unknown> {
    const query = new URLSearchParams({ board }); return this.client.request(`api/plugins/kanban/workers/active?${query.toString()}`);
  }
  specifyTask(taskId: string, board: string, body: Record<string, unknown> = {}): Promise<unknown> {
    const query = new URLSearchParams({ board }); return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}/specify?${query.toString()}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  getKanbanProfiles(): Promise<unknown> { return this.client.request("api/plugins/kanban/profiles"); }
  updateProfileDescription(name: string, description: string): Promise<void> {
    return this.client.request(`api/plugins/kanban/profiles/${pathId(name)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description }) });
  }
  autoDescribeProfile(name: string, overwrite = true): Promise<unknown> {
    return this.client.request(`api/plugins/kanban/profiles/${pathId(name)}/describe-auto`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ overwrite }) });
  }
  getOrchestration(): Promise<unknown> { return this.client.request("api/plugins/kanban/orchestration"); }
  updateOrchestration(body: Record<string, unknown>): Promise<unknown> {
    return this.client.request("api/plugins/kanban/orchestration", { method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  getProjects(): Promise<unknown> { return this.client.request("api/plugins/kanban/projects"); }
  nudgeDispatcher(board: string): Promise<unknown> {
    const query = new URLSearchParams({ board }); return this.client.request(`api/plugins/kanban/dispatch?${query.toString()}`, { method: "POST" });
  }
  estimateTask(taskId: string, board: string): Promise<KanbanTaskEstimate> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks/${pathId(taskId)}/estimate?${query.toString()}`, { method: "POST" });
  }
  createTaskLink(board: string, body: KanbanTaskLinkRequest): Promise<KanbanTaskLinkResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/links?${query.toString()}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  }
  getRun(runId: number, board: string): Promise<KanbanTaskRunResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/runs/${pathId(String(runId))}?${query.toString()}`);
  }
  inspectRun(runId: number, board: string): Promise<KanbanTaskRunInspection> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/runs/${pathId(String(runId))}/inspect?${query.toString()}`);
  }
  terminateRun(runId: number, board: string, reason?: string): Promise<KanbanTaskTerminateResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/runs/${pathId(String(runId))}/terminate?${query.toString()}`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(reason ? { reason } : {})
    });
  }
  bulkTasks(board: string, body: BulkKanbanTasksRequest): Promise<BulkKanbanTasksResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks/bulk?${query.toString()}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
}
