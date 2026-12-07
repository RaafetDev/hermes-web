import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizePluginInfo, normalizePluginsHub, normalizePluginCatalog, normalizeAgentPluginRow,
  normalizePluginManageSettingsResult, normalizePluginUpdateAll, normalizePluginAutoUpdate,
  normalizePluginRemoval, normalizePluginUpdate
} from "./plugins.ts";

test("normalizes plugin runtime state and removability from backend fields", () => {
  const plugin = normalizePluginInfo({ name: "snyk", runtime_status: "enabled", source: "git", can_remove: true, auth_required: true });
  assert.equal(plugin.enabled, true);
  assert.equal(plugin.installed, true);
  assert.equal(plugin.removable, true);
  assert.equal(plugin.auth_required, true);
  assert.equal(normalizePluginInfo({ name: "built-in", runtime_status: "disabled", source: "builtin", can_remove: true }).removable, false);
});

test("normalizes plugins hub, orphan dashboard metadata and provider options", () => {
  const result = normalizePluginsHub({
    plugins: [{ name: "snyk", runtime_status: "disabled" }],
    orphan_dashboard_plugins: [{ name: "legacy", label: "Legacy dashboard plugin" }],
    providers: { memory_provider: "", memory_options: [{ name: "sqlite" }], context_engine: "compressor", context_options: [] }
  });
  assert.equal(result.plugins[0]?.installed, true);
  assert.equal(result.plugins[0]?.enabled, false);
  assert.equal(result.orphan_dashboard_plugins[0]?.label, "Legacy dashboard plugin");
  assert.equal(result.providers?.memory_options[0]?.name, "sqlite");
});

test("normalizes catalog entries, official tier and capability metadata", () => {
  const result = normalizePluginCatalog({ entries: [{
    name: "snyk", catalog_name: "Snyk Security", tier: "official", repo: "https://github.com/acme/snyk",
    capabilities: { provides_tools: ["scan"], requires_env: ["SNYK_TOKEN"] }, installed: true, update_available: true
  }] });
  assert.equal(result.entries[0]?.display_name, "Snyk Security");
  assert.equal(result.entries[0]?.is_official, true);
  assert.deepEqual(result.entries[0]?.capabilities?.requires_env, ["SNYK_TOKEN"]);
  assert.equal(result.entries[0]?.update_available, true);
});

test("normalizes gateway detail rows and dynamic settings schema", () => {
  const row = normalizeAgentPluginRow({
    name: "snyk", key: "snyk", settings_schema: [{ key: "api_host", type: "string", label: "API host" }, { key: "token", type: "secret", label: "Token", env: "SNYK_TOKEN", has_value: true }],
    servers: [{ name: "local", state: "connected", sentence: "Ready" }]
  });
  assert.equal(row.settings_schema?.[1]?.type, "secret");
  assert.equal(row.settings_schema?.[1]?.has_value, true);
  assert.equal(row.servers[0]?.state, "connected");
});

test("normalizes plugin update consent, update-all and auto-update responses", () => {
  const update = normalizePluginUpdate({ ok: false, consent_required: true, delta_lines: ["tools: added"] });
  assert.equal(update.consent_required, true);
  assert.deepEqual(update.capability_delta, ["tools: added"]);
  const settings = normalizePluginManageSettingsResult({ ok: true, written: ["api_host"], plugin: { name: "snyk" } });
  assert.equal(settings.ok, true);
  assert.equal(settings.plugin?.name, "snyk");
  const all = normalizePluginUpdateAll({ results: [{ name: "snyk", status: "needs_review" }], skipped: [{ name: "pinned", reason: "pinned SHA" }], current: 2 });
  assert.equal(all.results[0]?.isNeedsReview, true);
  assert.equal(all.skipped[0]?.reason, "pinned SHA");
  assert.deepEqual(normalizePluginAutoUpdate({ auto_apply: true, check_hours: 12 }), { auto_apply: true, check_hours: 12 });
  assert.equal(normalizePluginRemoval({ ok: true, name: "snyk" }).ok, true);
});
