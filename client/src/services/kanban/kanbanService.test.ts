import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesKanbanService } from "./kanbanService";
import { filterKanbanTasks, isKanbanWritableTarget, kanbanActionsForStatus } from "../../features/kanban/kanbanModel";
const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
describe("HermesKanbanService", () => {
  it("loads boards and board data with profile scope and exact query fields", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ boards: [{ slug: "work" }], current: "work" })).mockResolvedValueOnce(json({ columns: [{ name: "todo", tasks: [] }] }));
    const service = new HermesKanbanService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.getBoards(); await service.getBoard("work", true, "team A");
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/plugins/kanban/boards");
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("profile")).toBe("work");
    const url = new URL(String(fetcher.mock.calls[1]![0]));
    expect(url.searchParams.get("board")).toBe("work"); expect(url.searchParams.get("tenant")).toBe("team A");
    expect(url.searchParams.get("include_archived")).toBe("true"); expect(url.searchParams.get("profile")).toBe("work");
  });
  it("creates, renames and archives boards with upstream methods and bodies", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ board: { slug: "ops" } })).mockResolvedValueOnce(json({ board: { slug: "ops", name: "Operations" } })).mockResolvedValueOnce(json({ current: "default" }));
    const service = new HermesKanbanService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.createBoard({ slug: "ops", name: "Operations", switch: true });
    await service.updateBoard("ops", { name: "Renamed" });
    await service.archiveBoard("ops");
    expect(fetcher.mock.calls[0]![1]?.method).toBe("POST");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ slug: "ops", name: "Operations", switch: true });
    expect(fetcher.mock.calls[1]![1]?.method).toBe("PATCH");
    expect(new URL(String(fetcher.mock.calls[2]![0])).searchParams.get("delete")).toBe("false");
    expect(() => service.archiveBoard("default")).toThrow("default");
  });
  it("loads task detail, posts comments, and reads logs with source-defined routes", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ task: { id: "task/1", title: "One", status: "ready" }, comments: [], events: [], links: { parents: [], children: [] }, runs: [] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ taskId: "task/1", exists: true, content: "worker output" }));
    const service = new HermesKanbanService({ endpoint, authentication: { mode: "cookie" }, profile: "ops", fetcher });
    const detail = await service.getTask("task/1", "work", "active", "execute");
    await service.addComment("task/1", "work", "Reviewed");
    const log = await service.getTaskLog("task/1", "work", 4096);
    const detailUrl = new URL(String(fetcher.mock.calls[0]![0]));
    expect(detailUrl.pathname).toBe("/proxy/api/plugins/kanban/tasks/task%2F1");
    expect(detailUrl.searchParams.get("run_state_type")).toBe("active");
    expect(detailUrl.searchParams.get("run_state_name")).toBe("execute");
    expect(detail.task.id).toBe("task/1");
    expect(fetcher.mock.calls[1]![1]?.method).toBe("POST");
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body))).toEqual({ body: "Reviewed" });
    const logUrl = new URL(String(fetcher.mock.calls[2]![0]));
    expect(logUrl.pathname).toBe("/proxy/api/plugins/kanban/tasks/task%2F1/log");
    expect(logUrl.searchParams.get("tail")).toBe("4096");
    expect(log.content).toBe("worker output");
  });
  it("covers upstream board filters, attachment transport and worker operations", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ columns: [] }))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ attachments: [{ id: 7, filename: "brief.txt", size: 12 }] }))
      .mockResolvedValueOnce(new Response("attachment bytes", { status: 200 }))
      .mockResolvedValueOnce(json({ ok: true, id: 7 }))
      .mockResolvedValueOnce(json({ workers: [] }))
      .mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesKanbanService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.getBoard("work", false, null, "flow-1", "implement");
    await service.switchBoard("work");
    const listed = await service.listAttachments("task-1", "work");
    const downloaded = await service.downloadAttachment(7, "work");
    const removed = await service.deleteAttachment(7, "work");
    await service.getActiveWorkers("work");
    await service.nudgeDispatcher("work");
    const boardUrl = new URL(String(fetcher.mock.calls[0]![0]));
    expect(boardUrl.searchParams.get("workflow_template_id")).toBe("flow-1");
    expect(boardUrl.searchParams.get("current_step_key")).toBe("implement");
    expect(fetcher.mock.calls[1]![1]?.method).toBe("POST");
    expect(new URL(String(fetcher.mock.calls[1]![0])).pathname).toContain("/boards/work/switch");
    expect(new URL(String(fetcher.mock.calls[2]![0])).pathname).toContain("/tasks/task-1/attachments");
    expect(listed.attachments[0]).toMatchObject({ id: 7, filename: "brief.txt" });
    expect(await downloaded.text()).toBe("attachment bytes");
    expect(removed).toEqual({ ok: true, id: 7 });
    expect(fetcher.mock.calls[4]![1]?.method).toBe("DELETE");
    expect(new URL(String(fetcher.mock.calls[5]![0])).pathname).toContain("/workers/active");
    expect(fetcher.mock.calls[6]![1]?.method).toBe("POST");
  });
  it("sends source-aligned bulk move, assignment and archive payloads", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ results: [{ id: "a", ok: true }, { id: "b", ok: false, error: "locked" }] }))
      .mockResolvedValueOnce(json({ results: [{ id: "a", ok: true }] }))
      .mockResolvedValueOnce(json({ results: [{ id: "a", ok: true }] }));
    const service = new HermesKanbanService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const moved = await service.bulkTasks("work", { ids: ["a", "b"], status: "done", summary: "Completed", result: "Completed" });
    await service.bulkTasks("work", { ids: ["a"], assignee: "worker-a", reclaim_first: true });
    await service.bulkTasks("work", { ids: ["a"], archive: true });
    expect(moved.results[1]).toMatchObject({ id: "b", ok: false, error: "locked" });
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({
      ids: ["a", "b"], status: "done", summary: "Completed", result: "Completed"
    });
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body))).toEqual({
      ids: ["a"], assignee: "worker-a", reclaim_first: true
    });
    expect(JSON.parse(String(fetcher.mock.calls[2]![1]?.body))).toEqual({ ids: ["a"], archive: true });
  });
  it("covers task assignment, reclaim, estimates, links and run lifecycle contracts", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ ok: true, taskId: "task-1", assignee: "worker-a" }))
      .mockResolvedValueOnce(json({ ok: true, taskId: "task-1" }))
      .mockResolvedValueOnce(json({ ok: true, estTokens: 1200, complexity: "medium" }))
      .mockResolvedValueOnce(json({ ok: true, gated: false }))
      .mockResolvedValueOnce(json({ run: { id: 9, status: "running" } }))
      .mockResolvedValueOnce(json({ runId: 9, alive: true, pid: 42 }))
      .mockResolvedValueOnce(json({ ok: true, runId: 9, taskId: "task-1" }))
      .mockResolvedValueOnce(json({ ok: true, taskId: "task-1" }));
    const service = new HermesKanbanService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.reassignTask("task-1", "work", { profile: "worker-a", reclaimFirst: true });
    await service.reclaimTask("task-1", "work");
    const estimate = await service.estimateTask("task-1", "work");
    await service.createTaskLink("work", { parentId: "parent", childId: "task-1" });
    await service.getRun(9, "work");
    const inspection = await service.inspectRun(9, "work");
    await service.terminateRun(9, "work", "operator request");
    await service.specifyTask("task-1", "work", { author: "operator" });
    expect(estimate.estTokens).toBe(1200);
    expect(inspection.pid).toBe(42);
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ profile: "worker-a", reclaimFirst: true });
    expect(JSON.parse(String(fetcher.mock.calls[6]![1]?.body))).toEqual({ reason: "operator request" });
    expect(new URL(String(fetcher.mock.calls[3]![0])).pathname).toBe("/proxy/api/plugins/kanban/links");
    expect(new URL(String(fetcher.mock.calls[7]![0])).pathname).toContain("/tasks/task-1/specify");
  });
  it("uploads attachments as multipart without forcing a JSON content type", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ attachment: { id: 1, filename: "hello.txt", size: 5 } }));
    const service = new HermesKanbanService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const file = new File(["hello"], "hello.txt", { type: "text/plain" });
    const uploadedResponse = await service.uploadAttachment("task-1", "work", file);
    expect(uploadedResponse.attachment).toMatchObject({ id: 1, filename: "hello.txt", size: 5 });
    const init = fetcher.mock.calls[0]![1]!;
    expect(init.method).toBe("POST");
    expect(init.body).toBeInstanceOf(FormData);
    const uploaded = (init.body as FormData).get("file");
    expect(uploaded).toBeInstanceOf(File);
    expect((uploaded as File).name).toBe(file.name);
    expect((uploaded as File).type).toBe(file.type);
    expect(await (uploaded as File).text()).toBe(await file.text());
    expect(new Headers(init.headers).has("Content-Type")).toBe(false);
  });
  it("creates and updates tasks with board query and encoded task IDs", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ task: { id: "task 1", title: "One", status: "todo" } })).mockResolvedValueOnce(json({ task: { id: "task 1", title: "One", status: "ready" } })).mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesKanbanService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.createTask("work", { title: "One", body: "Details" });
    await service.updateTask("task 1", "work", { status: "ready" });
    await service.deleteTask("task 1", "work");
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("board")).toBe("work");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ title: "One", body: "Details" });
    expect(new URL(String(fetcher.mock.calls[1]![0])).pathname).toBe("/proxy/api/plugins/kanban/tasks/task%201");
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body))).toEqual({ status: "ready" });
    expect(fetcher.mock.calls[2]![1]?.method).toBe("DELETE");
  });
});
describe("Kanban model", () => {
  const tasks = [{ id: "a", title: "Write docs", status: "todo" }, { id: "b", title: "Fix API", status: "ready", assignee: "bot" }];
  it("filters title, status and identifiers case-insensitively", () => { expect(filterKanbanTasks(tasks, "API").map(x => x.id)).toEqual(["b"]); });
  it("keeps runtime-owned columns out of writable targets", () => { expect(isKanbanWritableTarget("running")).toBe(false); expect(isKanbanWritableTarget("scheduled")).toBe(false); expect(isKanbanWritableTarget("ready")).toBe(true); expect(isKanbanWritableTarget("archived")).toBe(false); });
  it("offers only source-defined status transitions", () => { expect(kanbanActionsForStatus("todo").map(x => x.targetStatus)).toEqual(["triage", "ready", "archived"]); expect(kanbanActionsForStatus("ready").map(x => x.targetStatus)).toEqual(["triage", "blocked", "done", "archived"]); expect(kanbanActionsForStatus("unknown")).toEqual([]); });
});
