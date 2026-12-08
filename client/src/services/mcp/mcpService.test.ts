import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesMcpService } from "./mcpService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesMcpService", () => {
  it("loads servers and catalog in the active profile scope", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ servers: [{ name: "local", enabled: true }] }))
      .mockResolvedValueOnce(json({ entries: [{ name: "filesystem" }] }));
    const service = new HermesMcpService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await expect(service.getServers()).resolves.toMatchObject([{ name: "local" }]);
    await expect(service.getCatalog()).resolves.toMatchObject([{ name: "filesystem" }]);
    expect(fetcher.mock.calls.map(call => new URL(String(call[0])).searchParams.get("profile"))).toEqual(["work", "work"]);
  });

  it("uses the exact server toggle, test, delete and add contracts", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ ok: true, tools: [] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ name: "remote", enabled: true }));
    const service = new HermesMcpService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.toggleServer("server/name", false);
    await service.testServer("server/name");
    await service.deleteServer("server/name");
    await service.addServer({ name: "remote", url: "https://mcp.example/sse", auth: "header", bearerToken: "secret" });
    expect(fetcher.mock.calls.map(call => [new URL(String(call[0])).pathname, call[1]?.method])).toEqual([
      ["/proxy/api/mcp/servers/server%2Fname/enabled", "PUT"],
      ["/proxy/api/mcp/servers/server%2Fname/test", "POST"],
      ["/proxy/api/mcp/servers/server%2Fname", "DELETE"],
      ["/proxy/api/mcp/servers", "POST"]
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ enabled: false });
    expect(JSON.parse(String(fetcher.mock.calls[3]![1]?.body))).toEqual({
      name: "remote", url: "https://mcp.example/sse", auth: "header", bearerToken: "secret"
    });
  });


  it("preserves saved MCP server fields while adding and removing environment values", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ other: { retained: true }, mcp_servers: { remote: { command: "node", args: ["server.js"], headers: { Authorization: "secret" }, env: { OLD: "1", KEEP: "2" } } } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ mcp_servers: { remote: { command: "node", env: { NEW: "value" } } } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesMcpService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.updateServerEnv("remote", "NEW", "value");
    await service.updateServerEnv("remote", "OLD", null);
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/config");
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("profile")).toBe("work");
    const firstBody = JSON.parse(String(fetcher.mock.calls[1]![1]?.body));
    expect(firstBody.profile).toBe("work");
    expect(firstBody.servers.remote).toMatchObject({ command: "node", args: ["server.js"], headers: { Authorization: "secret" }, env: { OLD: "1", KEEP: "2", NEW: "value" } });
    const secondBody = JSON.parse(String(fetcher.mock.calls[3]![1]?.body));
    expect(secondBody.servers.remote.env).toEqual({ NEW: "value" });
  });

  it("starts, polls and cancels an MCP OAuth flow", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ flowId: "flow/1", serverName: "remote", status: "authorization_required", authorizationUrl: "https://auth.example/start" }))
      .mockResolvedValueOnce(json({ flowId: "flow/1", serverName: "remote", status: "completed" }))
      .mockResolvedValueOnce(json({ ok: true, status: "cancelled" }));
    const service = new HermesMcpService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const controller = new AbortController();
    await service.startOAuth("server/name", controller.signal);
    expect(fetcher.mock.calls[0]![1]?.signal).toBe(controller.signal);
    await service.getOAuthFlow("flow/1");
    await service.cancelOAuthFlow("flow/1");
    expect(fetcher.mock.calls.map(call => [new URL(String(call[0])).pathname, call[1]?.method])).toEqual([
      ["/proxy/api/mcp/servers/server%2Fname/auth", "POST"],
      ["/proxy/api/mcp/oauth/flows/flow%2F1", undefined],
      ["/proxy/api/mcp/oauth/flows/flow%2F1", "DELETE"]
    ]);
  });

  it("installs catalog entries with optional environment values", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesMcpService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.installCatalogEntry("filesystem", { ROOT: "/data" });
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/mcp/catalog/install");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ name: "filesystem", env: { ROOT: "/data" } });
  });
});
