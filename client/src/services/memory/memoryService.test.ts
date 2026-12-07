import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesMemoryService } from "./memoryService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesMemoryService", () => {
  it("profile-scopes memory and learning graph routes according to the Android interceptor", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ providers: [] }))
      .mockResolvedValueOnce(json({ nodes: [], edges: [], memory: [] }));
    const service = new HermesMemoryService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.getMemory();
    await service.getLearningGraph();
    const first = new URL(String(fetcher.mock.calls[0]![0]));
    const second = new URL(String(fetcher.mock.calls[1]![0]));
    expect(first.pathname).toBe("/proxy/api/memory");
    expect(first.searchParams.get("profile")).toBe("work");
    expect(second.pathname).toBe("/proxy/api/learning/graph");
    expect(second.searchParams.get("profile")).toBe("work");
  });

  it("normalizes omitted Kotlin default collections and optional fields", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ active: "builtin" }))
      .mockResolvedValueOnce(json({ nodes: [{ id: "n1", label: "Skill", kind: "skill" }] }));
    const service = new HermesMemoryService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.getMemory()).resolves.toMatchObject({ active: "builtin", providers: [], builtin_files: null });
    await expect(service.getLearningGraph()).resolves.toMatchObject({
      nodes: [{ id: "n1", label: "Skill", kind: "skill", useCount: 0, pinned: false, timestamp: null }],
      edges: [],
      memory: []
    });
  });

  it("uses exact provider config, update, setup and reset methods and bodies", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValue(json({ ok: true }));
    const service = new HermesMemoryService({ endpoint, authentication: { mode: "token", accessToken: "test" }, fetcher });
    await service.getProviderConfig("provider/a");
    await service.updateProviderConfig("provider/a", { values: { token: "" } });
    await service.setupProvider("provider/a");
    await service.resetMemory({ target: "all" });
    expect(fetcher.mock.calls.map(call => ({
      path: new URL(String(call[0])).pathname,
      method: call[1]?.method ?? "GET",
      body: call[1]?.body ? JSON.parse(String(call[1].body)) : undefined
    }))).toEqual([
      { path: "/proxy/api/memory/providers/provider%2Fa/config", method: "GET", body: undefined },
      { path: "/proxy/api/memory/providers/provider%2Fa/config", method: "PUT", body: { values: { token: "" } } },
      { path: "/proxy/api/memory/providers/provider%2Fa/setup", method: "POST", body: { values: {} } },
      { path: "/proxy/api/memory/reset", method: "POST", body: { target: "all" } }
    ]);
  });
});
