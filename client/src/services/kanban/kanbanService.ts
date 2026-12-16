import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  KanbanBoard, KanbanBoardsResponse, KanbanBoardResponse, CreateKanbanBoardRequest,
  CreateKanbanBoardResponse, UpdateKanbanBoardRequest, UpdateKanbanBoardResponse,
  DeleteKanbanBoardResponse, CreateKanbanTaskRequest, CreateKanbanTaskResponse,
  UpdateKanbanTaskRequest, UpdateKanbanTaskResponse, BulkKanbanTasksResponse,
  KanbanTaskDetailResponse, KanbanWorkerLog, KanbanTaskEstimate, KanbanTaskReassignRequest,
  KanbanTaskReassignResponse, KanbanTaskReclaimResponse, KanbanTaskLinkRequest, KanbanTaskLinkResponse,
  KanbanTaskRunResponse, KanbanTaskRunInspection, KanbanTaskTerminateResponse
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
  constructor(options: KanbanServiceOptions) { this.client = new HermesHttpClient(options); }

  getBoards(includeArchived = false): Promise<KanbanBoardsResponse> {
    return this.client.request(`api/plugins/kanban/boards?include_archived=${String(includeArchived)}`);
  }
  getBoard(board: string, includeArchived = false, tenant?: string | null): Promise<KanbanBoardResponse> {
    const query = new URLSearchParams({ board, include_archived: String(includeArchived) });
    if (tenant) query.set("tenant", tenant);
    return this.client.request(`api/plugins/kanban/board?${query.toString()}`);
  }
  createBoard(body: CreateKanbanBoardRequest): Promise<CreateKanbanBoardResponse> {
    return this.client.request("api/plugins/kanban/boards", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
  updateBoard(slug: string, body: UpdateKanbanBoardRequest): Promise<UpdateKanbanBoardResponse> {
    return this.client.request(`api/plugins/kanban/boards/${pathId(slug)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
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
  bulkTasks(board: string, body: { ids: string[]; status?: string; assignee?: string; priority?: number; archive?: boolean }): Promise<BulkKanbanTasksResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks/bulk?${query.toString()}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
}
