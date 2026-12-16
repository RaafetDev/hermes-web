import { afterEach, describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesKanbanEventsClient, parseKanbanEventsFrame } from "./kanbanEvents";

class FakeWebSocket {
  readyState = 0;
  constructor(readonly url: string) {}
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  close(code = 1000, reason = ""): void {
    this.readyState = 3;
    this.onclose?.({ code, reason } as CloseEvent);
  }
  open(): void {
    this.readyState = 1;
    this.onopen?.({} as Event);
  }
  message(data: string): void {
    this.onmessage?.({ data } as MessageEvent);
  }
}

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");

afterEach(() => vi.useRealTimers());

describe("parseKanbanEventsFrame", () => {
  it("parses snake_case event fields and the replay cursor", () => {
    expect(parseKanbanEventsFrame(JSON.stringify({
      cursor: 42,
      events: [{ id: 41, task_id: "task-1", run_id: 9, kind: "task.updated", payload: { status: "done" }, created_at: 1700000000 }]
    }))).toEqual({
      cursor: 42,
      events: [{ id: 41, task_id: "task-1", run_id: 9, kind: "task.updated", payload: { status: "done" }, created_at: 1700000000 }]
    });
  });
  it("ignores malformed frames and filters malformed event rows", () => {
    expect(parseKanbanEventsFrame("not-json")).toBeNull();
    expect(parseKanbanEventsFrame(JSON.stringify({ events: [{ id: "bad", kind: "x" }, null] }))).toEqual({ events: [] });
  });
});

describe("HermesKanbanEventsClient", () => {
  it("opens the board-scoped token stream, delivers event batches and stops on policy close", async () => {
    const sockets: FakeWebSocket[] = [];
    const urls: string[] = [];
    const statuses: string[] = [];
    const batches: number[] = [];
    const client = new HermesKanbanEventsClient({
      endpoint,
      authentication: { mode: "token", accessToken: "session-token" },
      socketFactory: url => { urls.push(url); const socket = new FakeWebSocket(url); sockets.push(socket); return socket as unknown as WebSocket; }
    });
    client.connect("work", 12, envelope => batches.push(envelope.cursor ?? 0), status => statuses.push(status));
    await Promise.resolve();
    const url = new URL(urls[0]!);
    expect(url.pathname).toBe("/proxy/api/plugins/kanban/events");
    expect(url.searchParams.get("token")).toBe("session-token");
    expect(url.searchParams.get("board")).toBe("work");
    expect(url.searchParams.get("since")).toBe("12");
    sockets[0]!.open();
    sockets[0]!.message(JSON.stringify({ cursor: 14, events: [{ id: 13, kind: "task.updated" }] }));
    expect(batches).toEqual([14]);
    sockets[0]!.close(1008, "board unavailable");
    expect(statuses).toEqual(["connecting", "connected", "board-unavailable"]);
    client.disconnect();
  });

  it("mints a ticket for cookie-authenticated streams", async () => {
    const sockets: FakeWebSocket[] = [];
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response(JSON.stringify({ ticket: "fresh-ticket" }), {
      status: 200, headers: { "content-type": "application/json" }
    }));
    const client = new HermesKanbanEventsClient({
      endpoint,
      authentication: { mode: "cookie" },
      fetcher,
      socketFactory: url => { const socket = new FakeWebSocket(url); sockets.push(socket); return socket as unknown as WebSocket; }
    });
    client.connect("work", 4, () => undefined, () => undefined);
    await vi.waitFor(() => expect(sockets).toHaveLength(1));
    expect(new URL(sockets[0]!.url).searchParams.get("ticket")).toBe("fresh-ticket");
    expect(fetcher).toHaveBeenCalledOnce();
    client.disconnect();
  });
});
