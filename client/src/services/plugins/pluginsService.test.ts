import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesPluginsService } from "./pluginsService";
import { mobileGatewayMethods } from "../gateway/methods";
import type { HermesGatewaySocket } from "../gateway/gatewaySocket";

const endpoint = ServerEndpoint.parse("https://dashboard.test/base/");
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
const empty = () => new Response(null, { status: 204 });

describe("HermesPluginsService REST contracts", () => {
  it("preserves dashboard plugin routes, profile scope and request serialization", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ plugins: [{ name: "snyk", runtime_status: "enabled", source: "git", can_remove: true }] }))
      .mockResolvedValueOnce(json({ entries: [{ name: "snyk", catalog_name: "Snyk", tier: "official", installed: true }] }))
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce(json({ ok: true, consent_required: true, delta_lines: ["tools: added"] }))
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce(empty());

    const service = new HermesPluginsService({
      endpoint, authentication: { mode: "cookie" }, profile: "work", getSocket: () => null, fetcher
    });
    const hub = await service.fetchPlugins();
    expect(hub.plugins[0]).toMatchObject({ name: "snyk", enabled: true, installed: true, removable: true });
    const catalog = await service.getPluginCatalog();
    expect(catalog.entries[0]).toMatchObject({ display_name: "Snyk", is_official: true });
    await service.installPlugin({ identifier: "https://github.com/acme/snyk", force: true, enable: false, catalog_name: "snyk", ref: "v2" });
    const update = await service.updatePlugin("snyk", false);
    expect(update.consent_required).toBe(true);
    await service.enablePlugin("snyk");
    await service.disablePlugin("snyk");
    await service.rescanPlugins();
    await service.savePluginProviders({ memory_provider: "", context_engine: "compressor" });
    await service.setPluginVisibility("snyk", true);
    await service.updateEnvVar("SNYK_TOKEN", "secret");

    const calls = fetcher.mock.calls.map(([input, init]) => {
      const url = new URL(String(input));
      return [url.pathname, url.searchParams.get("profile"), init?.method ?? "GET", init?.body ? JSON.parse(String(init.body)) : null];
    });
    expect(calls).toEqual([
      ["/base/api/dashboard/plugins/hub", "work", "GET", null],
      ["/base/api/dashboard/plugins/catalog", null, "GET", null],
      ["/base/api/dashboard/agent-plugins/install", null, "POST", { identifier: "https://github.com/acme/snyk", force: true, enable: false, catalog_name: "snyk", ref: "v2" }],
      ["/base/api/dashboard/agent-plugins/snyk/update", null, "POST", { accept_capabilities: false }],
      ["/base/api/dashboard/agent-plugins/snyk/enable", null, "POST", null],
      ["/base/api/dashboard/agent-plugins/snyk/disable", null, "POST", null],
      ["/base/api/dashboard/plugins/rescan", null, "GET", null],
      ["/base/api/dashboard/plugin-providers", "work", "PUT", { memory_provider: "", context_engine: "compressor" }],
      ["/base/api/dashboard/plugins/snyk/visibility", "work", "POST", { hidden: true }],
      ["/base/api/env", "work", "PUT", { key: "SNYK_TOKEN", value: "secret" }]
    ]);
  });

  it("omits install defaults like kotlinx.serialization encodeDefaults=false", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(empty());
    const service = new HermesPluginsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", getSocket: () => null, fetcher });
    await service.installPlugin({ identifier: "https://github.com/acme/plugin", force: false, enable: true, catalog_name: null, ref: null });
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ identifier: "https://github.com/acme/plugin" });
  });
});

describe("HermesPluginsService plugins.manage RPC", () => {
  it("uses the canonical method and exact action parameters", async () => {
    const sendRpc = vi.fn(async (_method: string, params: Record<string, unknown>) => {
      switch (params.action) {
        case "list": return { plugins: [{ name: "snyk", settings_schema: [{ key: "enabled", type: "boolean", label: "Enabled" }] }] };
        case "settings": return { ok: true, name: "snyk", written: ["enabled"], plugin: { name: "snyk" } };
        case "update_all": return { results: [{ name: "snyk", status: "needs_review" }], skipped: [{ name: "other", reason: "pinned" }], current: 2 };
        case "auto_update": return { auto_apply: params.enable === true, check_hours: 12 };
        case "remove": return { ok: true, name: "snyk" };
        default: throw new Error("Unexpected plugin action");
      }
    });
    const socket = { status: "open", sendRpc } as unknown as HermesGatewaySocket;
    const service = new HermesPluginsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", getSocket: () => socket });
    const rows = await service.listPlugins();
    expect(rows[0]).toMatchObject({ name: "snyk", settings_schema: [{ key: "enabled", type: "boolean" }] });
    const saved = await service.saveSettings("snyk", { enabled: true });
    expect(saved).toMatchObject({ ok: true, name: "snyk" });
    const updateAll = await service.updateAll();
    expect(updateAll.results[0]).toMatchObject({ status: "needs_review", isNeedsReview: true });
    expect(updateAll.skipped[0]).toMatchObject({ name: "other", reason: "pinned" });
    await expect(service.autoUpdateState()).resolves.toMatchObject({ auto_apply: false, check_hours: 12 });
    await expect(service.setAutoUpdate(true)).resolves.toMatchObject({ auto_apply: true, check_hours: 12 });
    await expect(service.removePlugin("snyk")).resolves.toMatchObject({ ok: true, name: "snyk" });

    expect(sendRpc.mock.calls.map(([method, params]) => [method, params])).toEqual([
      [mobileGatewayMethods.PLUGINS_MANAGE, { action: "list", profile: "work" }],
      [mobileGatewayMethods.PLUGINS_MANAGE, { action: "settings", key: "snyk", values: { enabled: true }, profile: "work" }],
      [mobileGatewayMethods.PLUGINS_MANAGE, { action: "update_all", profile: "work" }],
      [mobileGatewayMethods.PLUGINS_MANAGE, { action: "auto_update", profile: "work" }],
      [mobileGatewayMethods.PLUGINS_MANAGE, { action: "auto_update", enable: true, profile: "work" }],
      [mobileGatewayMethods.PLUGINS_MANAGE, { action: "remove", name: "snyk" }]
    ]);
  });

  it("requires an open gateway for plugins.manage actions", async () => {
    const service = new HermesPluginsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", getSocket: () => null });
    await expect(service.listPlugins()).rejects.toThrow("gateway must be connected");
  });
});
