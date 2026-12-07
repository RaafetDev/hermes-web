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

  it("starts, polls and cancels OAuth flows with exact routes", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ flowId: "flow-1", serverName: "remote", status: "authorization_required", authorizationUrl: "https://auth.test/" }))
      .mockResolvedValueOnce(json({ flowId: "flow-1", serverName: "remote", status: "approved" }))
      .mockResolvedValueOnce(json({ ok: true, status: "cancelled" }));
    const service = new HermesMcpService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.startOAuthFlow("remote");
    await service.getOAuthFlowStatus("flow-1");
    await service.cancelOAuthFlow("flow-1");
    expect(fetcher.mock.calls.map(call => [new URL(String(call[0])).pathname, call[1]?.method ?? "GET"])).toEqual([
      ["/proxy/api/mcp/servers/remote/auth", "POST"],
      ["/proxy/api/mcp/oauth/flows/flow-1", "GET"],
      ["/proxy/api/mcp/oauth/flows/flow-1", "DELETE"]
    ]);
  });

  it("updates one environment variable without discarding other saved server config", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ mcp_servers: { remote: { url: "https://mcp.test", headers: { Authorization: "Bearer hidden" }, env: { OLD: "value" }, extra: true } } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesMcpService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.updateServerEnv("remote", "NEW", "secret");
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("profile")).toBe("work");
    expect(new URL(String(fetcher.mock.calls[1]![0])).searchParams.get("profile")).toBe("work");
    const body = JSON.parse(String(fetcher.mock.calls[1]![1]?.body));
    expect(body.profile).toBe("work");
    expect(body.servers.remote).toMatchObject({ url: "https://mcp.test", headers: { Authorization: "Bearer hidden" }, env: { OLD: "value", NEW: "secret" }, extra: true });
  });

  it("installs catalog entries with optional environment values", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesMcpService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.installCatalogEntry("filesystem", { ROOT: "/data" });
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/mcp/catalog/install");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ name: "filesystem", env: { ROOT: "/data" } });
  });
});
