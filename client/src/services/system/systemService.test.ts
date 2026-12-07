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

  it("creates backups, streams archive downloads and uploads multipart restores", async () => {
    const downloadBody = new ReadableStream<Uint8Array>({ start(controller) { controller.enqueue(new Uint8Array([1, 2, 3])); controller.close(); } });
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ ok: true, archive: "backups/latest.zip" }))
      .mockResolvedValueOnce(new Response(downloadBody, { status: 200, headers: { "content-type": "application/zip" } }))
      .mockResolvedValueOnce(json({ ok: true, name: "restore" }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.triggerBackup();
    const download = await service.downloadBackup("backups/latest.zip");
    expect(download.body).not.toBeNull();
    const file = new File(["archive"], "backup.zip", { type: "application/zip" });
    await service.importBackup(file, false);
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("profile")).toBe("work");
    expect(fetcher.mock.calls[0]![1]).toMatchObject({ method: "POST", body: "{}" });
    expect(new URL(String(fetcher.mock.calls[1]![0])).pathname).toBe("/proxy/api/ops/backup/download");
    expect(new URL(String(fetcher.mock.calls[1]![0])).searchParams.get("archive")).toBe("backups/latest.zip");
    expect(new URL(String(fetcher.mock.calls[1]![0])).searchParams.get("profile")).toBe("work");
    const upload = fetcher.mock.calls[2]![1]?.body as FormData;
    expect(fetcher.mock.calls[2]![1]?.method).toBe("POST");
    expect(new URL(String(fetcher.mock.calls[2]![0])).searchParams.get("profile")).toBe("work");
    expect(upload.get("force")).toBe("false");
    expect((upload.get("file") as File).name).toBe("backup.zip");
  });

  it("posts debug-share redaction preference", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ok: true, redacted: true, urls: { logs: "https://share.test/x" } }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.runDebugShare(true);
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/ops/debug-share");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ redact: true });
  });

  it("runs System diagnostics and maintenance operations with source-defined routes", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ ok: true, name: "doctor", pid: 12 }))
      .mockResolvedValueOnce(json({ ok: true, name: "security-audit" }))
      .mockResolvedValueOnce(json({ ok: true, name: "prompt-size" }))
      .mockResolvedValueOnce(json({ ok: true, name: "dump" }))
      .mockResolvedValueOnce(json({ ok: true, name: "config-migrate" }))
      .mockResolvedValueOnce(json({ ok: true, name: "skills-update" }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.runDoctor();
    await service.runSecurityAudit();
    await service.runPromptSize();
    await service.runDump();
    await service.runConfigMigrate();
    await service.updateSkillsFromHub();
    expect(fetcher.mock.calls.map(call => [new URL(String(call[0])).pathname, call[1]?.method])).toEqual([
      ["/proxy/api/ops/doctor", "POST"], ["/proxy/api/ops/security-audit", "POST"],
      ["/proxy/api/ops/prompt-size", "POST"], ["/proxy/api/ops/dump", "POST"],
      ["/proxy/api/ops/config-migrate", "POST"], ["/proxy/api/skills/hub/update", "POST"]
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[5]![1]?.body))).toEqual({});
  });

  it("checks and applies Hermes updates and loads the durable receipt", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ update_available: true, can_apply: true }))
      .mockResolvedValueOnce(json({ ok: true, name: "hermes-update" }))
      .mockResolvedValueOnce(json({ receipt: { outcome: "success" } }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.checkForUpdate(true);
    await service.applyUpdate();
    await service.getUpdateReceipt();
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/hermes/update/check");
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("force")).toBe("true");
    expect(fetcher.mock.calls[1]![1]?.method).toBe("POST");
    expect(new URL(String(fetcher.mock.calls[2]![0])).pathname).toBe("/proxy/api/hermes/update/receipt");
  });

  it("loads migration plans and starts migration with the exact REST routes", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ eligible: false, blockers: [], profiles: [{ profile: "default" }] }))
      .mockResolvedValueOnce(json({ ok: true, name: "gateway-migrate" }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.getGatewayMigrationPlan()).resolves.toMatchObject({ eligible: false, profiles: [{ profile: "default" }] });
    await service.startGatewayMigration();
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/gateway/migrate/plan");
    expect(new URL(String(fetcher.mock.calls[1]![0])).pathname).toBe("/proxy/api/gateway/migrate");
    expect(fetcher.mock.calls[1]![1]?.method).toBe("POST");
  });

  it("uses the source-defined credentials, checkpoints and hooks contracts", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ providers: [] }))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ sessions: [], total_bytes: 0 }))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ hooks: [], valid_events: ["pre_tool_call"] }))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.getCredentials();
    await service.addCredential("openrouter", "secret", "primary");
    await service.removeCredential("openrouter/team", 2);
    await service.getCheckpoints();
    await service.pruneCheckpoints();
    await service.getHooks();
    await service.createHook({ event: "pre_tool_call", command: "echo ok", approve: true });
    await service.deleteHook("pre_tool_call", "echo ok");
    expect(fetcher.mock.calls.map(call => [new URL(String(call[0])).pathname, call[1]?.method ?? "GET"])).toEqual([
      ["/proxy/api/credentials/pool", "GET"], ["/proxy/api/credentials/pool", "POST"],
      ["/proxy/api/credentials/pool/openrouter%2Fteam/2", "DELETE"], ["/proxy/api/ops/checkpoints", "GET"],
      ["/proxy/api/ops/checkpoints/prune", "POST"], ["/proxy/api/ops/hooks", "GET"],
      ["/proxy/api/ops/hooks", "POST"], ["/proxy/api/ops/hooks", "DELETE"]
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body))).toEqual({ provider: "openrouter", api_key: "secret", label: "primary" });
    expect(JSON.parse(String(fetcher.mock.calls[6]![1]?.body))).toEqual({ event: "pre_tool_call", command: "echo ok", approve: true });
    expect(JSON.parse(String(fetcher.mock.calls[7]![1]?.body))).toEqual({ event: "pre_tool_call", command: "echo ok" });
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
