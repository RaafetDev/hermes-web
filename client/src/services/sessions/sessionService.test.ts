import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesSessionService } from "./sessionService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200,
  headers: { "content-type": "application/json" }
});

describe("HermesSessionService", () => {
  it("uses upstream list defaults and exact filter query names", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ sessions: [], total: 0 }));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.getSessions({ source: "web ui", excludeSources: "signal,discord", archived: "include" });

    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/sessions");
    expect(Object.fromEntries(url.searchParams)).toEqual({
      limit: "20", offset: "0", order: "recent", source: "web ui",
      exclude_sources: "signal,discord", archived: "include"
    });
  });

  it("preserves slash-containing session IDs and requests compacted messages", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ messages: [] }));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.getSessionMessages("agent/2026-06-01T12:00:00Z", {
      limit: 100, offset: 5, order: "latest", profile: "main"
    });

    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/sessions/agent/2026-06-01T12:00:00Z/messages");
    expect(url.searchParams.get("include_compacted")).toBe("true");
    expect(url.searchParams.get("order")).toBe("latest");
    expect(url.searchParams.get("profile")).toBe("main");
    expect(url.searchParams.get("offset")).toBe("5");
  });

  it("encodes session search text and keeps pagination/profile parameters", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ results: [], has_more: false }));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.searchSessions("hello world / status", { profile: "work", limit: 12, offset: 24 });
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/sessions/search");
    expect(url.searchParams.get("q")).toBe("hello world / status");
    expect(url.searchParams.get("profile")).toBe("work");
    expect(url.searchParams.get("limit")).toBe("12");
    expect(url.searchParams.get("offset")).toBe("24");
  });

  it("uses the timeline cursor fields and defaults from Retrofit", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ entries: [], pagination: {} }));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.getSessionTimeline("profile/session", { profile: "main" });
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/sessions/profile/session/timeline");
    expect(url.searchParams.get("limit")).toBe("500");
    expect(url.searchParams.get("after_row_id")).toBe("0");
    expect(url.searchParams.get("profile")).toBe("main");
  });

  it("fetches around a stable message row ID", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ messages: [], pagination: {} }));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.getSessionMessagesAround("agent/session", 812, { limit: 80 });
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/sessions/agent/session/messages/around");
    expect(url.searchParams.get("row_id")).toBe("812");
    expect(url.searchParams.get("limit")).toBe("80");
  });

  it("fences PATCH writes with snapshot revision and generation in the body", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({
        session_id: "agent/session", exists: true, runtime_revision: "7", runtime_generation: 12
      }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.setSessionPinned("agent/session", true, "main");

    expect(String(fetcher.mock.calls[0]![0])).toContain("/api/sessions/agent/session/mutation-snapshot");
    const patchUrl = new URL(String(fetcher.mock.calls[1]![0]));
    expect(patchUrl.pathname).toBe("/proxy/api/sessions/agent/session");
    expect(patchUrl.search).toBe("");
    expect(fetcher.mock.calls[1]![1]?.method).toBe("PATCH");
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body))).toMatchObject({
      pinned: true, expected_revision: 7, expected_generation: 12, profile: "main"
    });
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body)).request_id).toMatch(/^[0-9a-f-]{36}$/i);
  });

  it("allows a revision-only fence when the upstream omits runtime generation", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ session_id: "session", exists: true, runtime_revision: 1 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.renameSession("session", "New title");
    const body = JSON.parse(String(fetcher.mock.calls[1]![1]?.body));
    expect(body).toMatchObject({ title: "New title", expected_revision: 1 });
    expect(body).not.toHaveProperty("expected_generation");
  });

  it("refuses an unfenced PATCH when the backend omits the required revision", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({
      session_id: "session", exists: true, runtime_generation: 2
    }));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.renameSession("session", "New title")).rejects.toThrow("refusing an unfenced write");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("fences DELETE using the query parameters required by Retrofit", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({
        session_id: "session", exists: true, runtime_revision: 3, runtime_generation: 9
      }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.deleteSession("session");
    const url = new URL(String(fetcher.mock.calls[1]![0]));
    expect(url.pathname).toBe("/proxy/api/sessions/session");
    expect(url.searchParams.get("expected_revision")).toBe("3");
    expect(url.searchParams.get("expected_generation")).toBe("9");
    expect(url.searchParams.get("request_id")).toMatch(/^[0-9a-f-]{36}$/i);
    expect(fetcher.mock.calls[1]![1]?.method).toBe("DELETE");
  });

  it("rejects path-unsafe session IDs and empty search terms", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({}));
    const service = new HermesSessionService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    expect(() => service.getSessionMessages("session/../other")).toThrow("Invalid Hermes session ID");
    expect(() => service.getSessionMessages("session?profile=other")).toThrow("Invalid Hermes session ID");
    expect(() => service.searchSessions("   ")).toThrow("search query is required");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
