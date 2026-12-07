import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesSystemService } from "./systemService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesSystemService", () => {
  it("uses the source-defined System read endpoints", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ os: "Linux", cpu_percent: 12 }))
      .mockResolvedValueOnce(json({ gateway_running: true }))
      .mockResolvedValueOnce(json({ logged_in: true }))
      .mockResolvedValueOnce(json({ enabled: true, paused: false }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });

    await service.getHostStats();
    await service.getStatus();
    await service.getPortal();
    await service.getCurator();

    expect(fetcher.mock.calls.map(call => new URL(String(call[0])).pathname)).toEqual([
      "/proxy/api/system/stats", "/proxy/api/status", "/proxy/api/portal", "/proxy/api/curator"
    ]);
  });

  it("sends the exact curator pause body and method", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.setCuratorPaused(true);
    expect(fetcher.mock.calls[0]![1]).toMatchObject({
      method: "PUT",
      body: JSON.stringify({ paused: true })
    });
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/curator/paused");
  });

  it("loads asynchronous action status with the source-defined lines query", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ name: "curator", running: false, lines: ["done"] }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.getActionStatus("curator job")).resolves.toMatchObject({ running: false, lines: ["done"] });
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/actions/curator%20job/status");
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("lines")).toBe("200");
  });

  it("uses POST for gateway lifecycle and curator run actions", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.startGateway();
    await service.stopGateway();
    await service.restartGateway();
    await service.runCurator();
    expect(fetcher.mock.calls.map(call => call[1]?.method ?? "GET")).toEqual(["POST", "POST", "POST", "POST"]);
  });
});
