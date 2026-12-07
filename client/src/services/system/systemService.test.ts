import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesSystemService } from "./systemService";
import { normalizeSystemStats, normalizeSystemStatus, normalizeSystemPortal, normalizeSystemCurator, normalizeGatewayMigrationPlan, normalizeCredentialPool, normalizeSystemActionStatus, normalizeCheckpoints, normalizeHooks, normalizeDebugShare, normalizeUpdateReceipt, formatUpdateReceiptLines } from "@hermes-web/shared/types";

const endpoint = ServerEndpoint.parse("https://dashboard.test/prefix/");
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });

describe("HermesSystemService", () => {
  it("uses the source-declared global stats, status and update-check endpoints", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ os: "Linux", cpu_percent: 12.5 }))
      .mockResolvedValueOnce(json({ gateway_running: true }))
      .mockResolvedValueOnce(json({ ok: true, name: "hermes-import" }))
      .mockResolvedValueOnce(json({ ok: true, archive: "backups/abc.zip", name: "backup" }))
      .mockResolvedValueOnce(new Response("zip-data", { status: 200, headers: { "content-type": "application/zip" } }))
      .mockResolvedValueOnce(json({ ok: true, urls: { paste: "https://paste.example/share" }, redacted: true, auto_delete_seconds: 3600 }))
      .mockResolvedValueOnce(json({ sessions: [{ session: "s1", files: 3, bytes: 1024 }], total_bytes: 1024 }))
      .mockResolvedValueOnce(json({ ok: true, name: "checkpoint-prune" }))
      .mockResolvedValueOnce(json({ hooks: [], valid_events: ["pre_tool_call", "post_tool_call"] }))
      .mockResolvedValueOnce(json({ ok: true, name: "hook-create" }))
      .mockResolvedValueOnce(json({ ok: true, name: "hook-delete" }))
      .mockResolvedValueOnce(json({ ok: true, name: "hermes-doctor", pid: 100 }))
      .mockResolvedValueOnce(json({ ok: true, name: "security-audit" }))
      .mockResolvedValueOnce(json({ ok: true, name: "prompt-size" }))
      .mockResolvedValueOnce(json({ ok: true, name: "hermes-dump" }))
      .mockResolvedValueOnce(json({ ok: true, name: "config-migrate" }))
      .mockResolvedValueOnce(json({ ok: true, name: "skills-hub-update" }))
      .mockResolvedValueOnce(json({ providers: [{ provider: "openrouter", entries: [{ index: 1, label: "Primary", token_preview: "sk-…", last_status: "ok" }] }] }))
      .mockResolvedValueOnce(json({ ok: true, name: "credential-add" }))
      .mockResolvedValueOnce(json({ ok: true, name: "credential-remove" }))
      .mockResolvedValueOnce(json({ eligible: true, blockers: [] }))
      .mockResolvedValueOnce(json({ ok: true, name: "gateway-migrate" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ logged_in: true }))
      .mockResolvedValueOnce(json({ enabled: true, paused: false, min_idle_hours: 2.5 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ ok: true, name: "curator-run" }))
      .mockResolvedValueOnce(json({ running: false, exit_code: 0, lines: ["finished"] }))
      .mockResolvedValueOnce(json({ ok: true, name: "hermes-update" }))
      .mockResolvedValueOnce(json({ summary: { outcome: "success", postVersion: "4.5.2" } }))
      .mockResolvedValueOnce(json({ update_available: false }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.getSystemStats();
    await service.getStatus();
    const restoreFile = new File(["zip-data"], "backup.zip", { type: "application/zip" });
    await service.importBackup(restoreFile);
    await expect(service.triggerBackup()).resolves.toMatchObject({ archive: "backups/abc.zip" });
    await expect(service.downloadBackup("backups/abc.zip").then(response => response.text())).resolves.toBe("zip-data");
    await service.runDebugShare(true);
    await service.getCheckpoints();
    await service.pruneCheckpoints();
    await service.getHooks();
    await service.createHook({ event: "pre_tool_call", command: "echo hi", matcher: null, timeout: 30, approve: true });
    await service.deleteHook({ event: "pre_tool_call", command: "echo hi" });
    await service.runDoctor();
    await service.runSecurityAudit();
    await service.runPromptSize();
    await service.runDump();
    await service.runConfigMigrate();
    await service.runUpdateSkills();
    await service.getCredentialPool();
    await service.addCredentialPoolEntry({ provider: "openrouter", api_key: "secret", label: "Primary" });
    await service.removeCredentialPoolEntry("openrouter", 1);
    await service.getGatewayMigrationPlan();
    await service.startGatewayMigration();
    await service.startGateway();
    await service.restartGateway();
    await service.stopGateway();
    await service.getPortal();
    await service.getCurator();
    await service.setCuratorPaused(true);
    await service.runCurator();
    await service.getActionStatus("curator-run");
    await service.updateHermes();
    await service.getUpdateReceipt();
    await service.checkForUpdate(false);
    expect(fetcher.mock.calls.map(([input, init]) => {
      const url = new URL(String(input));
      const body = init?.body instanceof FormData ? { force: init.body.get("force"), fileName: (init.body.get("file") as File | null)?.name } : init?.body ? JSON.parse(String(init.body)) : null;
      return [url.pathname, url.search, init?.method ?? "GET", body];
    })).toEqual([
      ["/prefix/api/system/stats", "", "GET", null],
      ["/prefix/api/status", "?profile=work", "GET", null],
      ["/prefix/api/ops/import-upload", "?profile=work", "POST", { force: "false", fileName: "backup.zip" }],
      ["/prefix/api/ops/backup", "?profile=work", "POST", {}],
      ["/prefix/api/ops/backup/download", "?archive=backups%2Fabc.zip&profile=work", "GET", null],
      ["/prefix/api/ops/debug-share", "?profile=work", "POST", { redact: true }],
      ["/prefix/api/ops/checkpoints", "?profile=work", "GET", null],
      ["/prefix/api/ops/checkpoints/prune", "?profile=work", "POST", null],
      ["/prefix/api/ops/hooks", "?profile=work", "GET", null],
      ["/prefix/api/ops/hooks", "?profile=work", "POST", { event: "pre_tool_call", command: "echo hi", matcher: null, timeout: 30, approve: true }],
      ["/prefix/api/ops/hooks", "?profile=work", "DELETE", { event: "pre_tool_call", command: "echo hi" }],
      ["/prefix/api/ops/doctor", "?profile=work", "POST", null],
      ["/prefix/api/ops/security-audit", "?profile=work", "POST", null],
      ["/prefix/api/ops/prompt-size", "?profile=work", "POST", null],
      ["/prefix/api/ops/dump", "?profile=work", "POST", null],
      ["/prefix/api/ops/config-migrate", "?profile=work", "POST", null],
      ["/prefix/api/skills/hub/update", "?profile=work", "POST", null],
      ["/prefix/api/credentials/pool", "?profile=work", "GET", null],
      ["/prefix/api/credentials/pool", "?profile=work", "POST", { provider: "openrouter", api_key: "secret", label: "Primary" }],
      ["/prefix/api/credentials/pool/openrouter/1", "?profile=work", "DELETE", null],
      ["/prefix/api/gateway/migrate/plan", "?profile=work", "GET", null],
      ["/prefix/api/gateway/migrate", "?profile=work", "POST", null],
      ["/prefix/api/gateway/start", "?profile=work", "POST", null],
      ["/prefix/api/gateway/restart", "?profile=work", "POST", null],
      ["/prefix/api/gateway/stop", "?profile=work", "POST", null],
      ["/prefix/api/portal", "?profile=work", "GET", null],
      ["/prefix/api/curator", "?profile=work", "GET", null],
      ["/prefix/api/curator/paused", "?profile=work", "PUT", { paused: true }],
      ["/prefix/api/curator/run", "?profile=work", "POST", null],
      ["/prefix/api/actions/curator-run/status", "?lines=200", "GET", null],
      ["/prefix/api/hermes/update", "", "POST", null],
      ["/prefix/api/hermes/update/receipt", "", "GET", null],
      ["/prefix/api/hermes/update/check", "?force=false", "GET", null]
    ]);
  });

  it("encodes force=true for an explicit update check", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ update_available: true, behind: 3 }));
    const service = new HermesSystemService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.checkForUpdate(true)).resolves.toMatchObject({ update_available: true, behind: 3 });
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("force")).toBe("true");
  });
});

describe("System DTO normalizers", () => {
  it("preserves nullable host metrics and typed load-average samples", () => {
    expect(normalizeSystemStats({ os: "Linux", cpu_percent: 4.5, load_avg: [0.2, 0.4], memory: { total: 1024, used: 512 } })).toEqual({
      os: "Linux", os_release: null, os_version: null, platform: null, arch: null, hostname: null,
      python_version: null, python_impl: null, hermes_version: null, cpu_count: null, cpu_percent: 4.5,
      psutil: null, load_avg: [0.2, 0.4], uptime_seconds: null,
      memory: { total: 1024, available: null, used: 512, percent: null }, disk: null, process: null
    });
  });

  it("formats durable update receipts using the source summary rules", () => {
    const receipt = normalizeUpdateReceipt({ summary: { outcome: "success", postVersion: "4.5.2", followups: [{ step: "restart", reason: "manual" }] } });
    expect(formatUpdateReceiptLines(receipt)).toEqual([
      "Update receipt", "Outcome: success", "Version: → 4.5.2", "Follow-up owed: restart — manual"
    ]);
  });

  it("normalizes debug-share URLs, redaction state and expiry", () => {
    expect(normalizeDebugShare({ ok: true, urls: { paste: "https://paste.example/share" }, redacted: true, auto_delete_seconds: 3600 })).toMatchObject({
      ok: true, urls: { paste: "https://paste.example/share" }, redacted: true, auto_delete_seconds: 3600
    });
  });

  it("normalizes checkpoints and shell-hook payloads", () => {
    expect(normalizeCheckpoints({ sessions: [{ session: "s1", files: 2, bytes: 512 }], total_bytes: 512 })).toMatchObject({
      sessions: [{ session: "s1", files: 2, bytes: 512 }], total_bytes: 512
    });
    expect(normalizeHooks({ hooks: [{ event: "pre_tool_call", command: "echo hi", allowed: true }], valid_events: ["pre_tool_call"] })).toMatchObject({
      hooks: [{ event: "pre_tool_call", command: "echo hi", allowed: true }], valid_events: ["pre_tool_call"]
    });
  });

  it("normalizes action status logs and completion fields", () => {
    expect(normalizeSystemActionStatus({ name: "curator-run", running: false, exit_code: 0, lines: ["done"] })).toEqual({
      name: "curator-run", running: false, exit_code: 0, lines: ["done"], pid: null
    });
  });

  it("normalizes credential pool entries without inventing secret values", () => {
    expect(normalizeCredentialPool({ providers: [{ provider: "openrouter", entries: [{ index: 1, token_preview: "sk-…" }] }] })).toMatchObject({
      providers: [{ provider: "openrouter", entries: [{ index: 1, token_preview: "sk-…" }] }]
    });
  });

  it("normalizes portal and curator DTOs including fractional min_idle_hours", () => {
    expect(normalizeSystemPortal({ logged_in: true, provider: "example", features: [{ label: "chat", state: "enabled" }] })).toMatchObject({
      logged_in: true, provider: "example", features: [{ label: "chat", state: "enabled" }]
    });
    expect(normalizeSystemCurator({ enabled: true, paused: false, min_idle_hours: 2.5 })).toMatchObject({
      enabled: true, paused: false, min_idle_hours: 2.5
    });
  });

  it("normalizes gateway migration preflight profiles and blockers", () => {
    expect(normalizeGatewayMigrationPlan({
      eligible: true, profiles: [{ profile: "work", pid: 42, services: [{ kind: "systemd", system: true }] }],
      blockers: ["service conflict"], notices: ["review config"], already_multiplexed: false
    })).toMatchObject({
      eligible: true, profiles: [{ profile: "work", pid: 42, services: [{ kind: "systemd", system: true }] }],
      blockers: ["service conflict"], notices: ["review config"], already_multiplexed: false
    });
  });

  it("rejects malformed numeric arrays rather than silently dropping wire values", () => {
    expect(() => normalizeSystemStats({ load_avg: [0.1, "bad"] })).toThrow(TypeError);
  });

  it("keeps unknown pressure states unknown and preserves platform state strings", () => {
    expect(normalizeSystemStatus({
      gateway_running: false, gateway_platforms: { telegram: { state: "future-state" } },
      memory: { pressure: "unknown" }, gateway_shared_with: ["user-1", 4]
    })).toMatchObject({
      gateway_running: false,
      gateway_platforms: { telegram: { state: "future-state", error_code: null } },
      memory: { pressure: "unknown", gateway_rss_mb: null },
      gateway_shared_with: ["user-1"]
    });
  });
});
