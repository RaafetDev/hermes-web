import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  KanbanBoard, KanbanBoardsResponse, KanbanBoardResponse, CreateKanbanBoardRequest,
  CreateKanbanBoardResponse, UpdateKanbanBoardRequest, UpdateKanbanBoardResponse,
  DeleteKanbanBoardResponse, CreateKanbanTaskRequest, CreateKanbanTaskResponse,
  UpdateKanbanTaskRequest, UpdateKanbanTaskResponse, BulkKanbanTasksResponse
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
  bulkTasks(board: string, body: { ids: string[]; status?: string; assignee?: string; priority?: number; archive?: boolean }): Promise<BulkKanbanTasksResponse> {
    const query = new URLSearchParams({ board });
    return this.client.request(`api/plugins/kanban/tasks/bulk?${query.toString()}`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) });
  }
}
