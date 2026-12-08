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
