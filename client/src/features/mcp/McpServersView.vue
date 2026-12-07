<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import type { AddMcpServerRequest, McpCatalogEntry, McpServer, McpServerTestResponse } from "@hermes-web/shared/types";
import { HermesMcpService } from "../../services/mcp/mcpService";

const props = defineProps<{ service: HermesMcpService }>();
type Tab = "installed" | "catalog";
type Mode = "http" | "stdio";
const tab = ref<Tab>("installed");
const servers = ref<McpServer[]>([]);
const catalog = ref<McpCatalogEntry[]>([]);
const loading = ref(false);
const catalogLoading = ref(false);
const error = ref("");
const catalogError = ref("");
const notice = ref("");
const query = ref("");
const catalogQuery = ref("");
const statusFilter = ref<"all" | "enabled" | "disabled">("all");
const showAddForm = ref(false);
const adding = ref(false);
const form = ref({ mode: "http" as Mode, name: "", url: "", command: "", args: "", auth: "none", bearerToken: "" });
const testResults = ref<Record<string, McpServerTestResponse>>({});
const testing = ref<Set<string>>(new Set());
const testingAll = ref(false);
const toggling = ref<Set<string>>(new Set());
const deleting = ref<string | null>(null);
const pendingDelete = ref<string | null>(null);
const details = ref<McpServer | null>(null);
const installing = ref<string | null>(null);
const installForms = ref<Set<string>>(new Set());
const catalogEnv = ref<Record<string, Record<string, string>>>({});

const filteredServers = computed(() => servers.value.filter(server => {
  const matchesQuery = !query.value.trim() || [server.name, server.command, server.transport, server.url]
    .some(value => value?.toLowerCase().includes(query.value.trim().toLowerCase()));
  const matchesStatus = statusFilter.value === "all" || (statusFilter.value === "enabled" ? server.enabled : !server.enabled);
  return matchesQuery && matchesStatus;
}));
const filteredCatalog = computed(() => catalog.value.filter(entry => !catalogQuery.value.trim()
  || entry.name.toLowerCase().includes(catalogQuery.value.trim().toLowerCase())
  || entry.description?.toLowerCase().includes(catalogQuery.value.trim().toLowerCase())));
const installedNames = computed(() => new Set(servers.value.map(server => server.name)));
const enabledServers = computed(() => servers.value.filter(server => server.enabled));

function isPluginOwned(server: McpServer): boolean { return server.source === "plugin"; }
function toolCount(server: McpServer): number | null {
  if (Array.isArray(server.tools)) return server.tools.length;
  if (server.tools && typeof server.tools === "object" && Array.isArray((server.tools as { include?: unknown[] }).include)) {
    return (server.tools as { include: unknown[] }).include.length;
  }
  return null;
}
function serverState(server: McpServer): string {
  const result = testResults.value[server.name];
  if (testing.value.has(server.name)) return "Testing";
  if (result) return result.ok ? "Healthy" : "Error";
  const raw = (server.status || (server.enabled ? "Unknown" : "Disabled")).toLowerCase();
  return raw === "auth_required" ? "Needs auth" : raw.replaceAll("_", " ");
}
function stateClass(value: string): string {
  const v = value.toLowerCase();
  return ["healthy", "connected", "ready", "running"].includes(v) ? "success"
    : ["error", "failed"].includes(v) ? "error"
    : ["testing", "connecting"].includes(v) ? "info"
    : ["disabled", "disconnected", "unknown"].includes(v) ? "neutral" : "warning";
}

async function loadServers(): Promise<void> {
  loading.value = true;
  error.value = "";
  try {
    servers.value = await props.service.getServers();
    testResults.value = {};
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Failed to load MCP servers.";
  } finally { loading.value = false; }
}
async function loadCatalog(): Promise<void> {
  catalogLoading.value = true;
  catalogError.value = "";
  try { catalog.value = await props.service.getCatalog(); }
  catch (cause) { catalogError.value = cause instanceof Error ? cause.message : "Failed to load MCP catalog."; }
  finally { catalogLoading.value = false; }
}
watch(tab, value => { if (value === "catalog" && !catalog.value.length && !catalogLoading.value) void loadCatalog(); });
onMounted(() => { void loadServers(); });

async function addServer(): Promise<void> {
  if (adding.value) return;
  if (!form.value.name.trim()) { error.value = "Server name is required."; return; }
  adding.value = true;
  error.value = "";
  const isHttp = form.value.mode === "http";
  const body: AddMcpServerRequest = {
    name: form.value.name.trim(),
    ...(isHttp
      ? {
          url: form.value.url.trim() || undefined,
          auth: form.value.auth === "none" ? undefined : form.value.auth as "header" | "oauth",
          bearerToken: form.value.auth === "header" ? form.value.bearerToken.trim() || undefined : undefined
        }
      : {
          command: form.value.command.trim() || undefined,
          args: form.value.args.trim() ? form.value.args.trim().split(/\s+/).filter(Boolean) : undefined
        })
  };
  try {
    await props.service.addServer(body);
    notice.value = `Server '${body.name}' added.`;
    form.value = { mode: "http", name: "", url: "", command: "", args: "", auth: "none", bearerToken: "" };
    showAddForm.value = false;
    await loadServers();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Failed to add MCP server."; }
  finally { adding.value = false; }
}
async function toggleServer(server: McpServer): Promise<void> {
  if (isPluginOwned(server) || toggling.value.has(server.name)) return;
  const previous = server.enabled;
  servers.value = servers.value.map(item => item.name === server.name ? { ...item, enabled: !previous } : item);
  toggling.value = new Set(toggling.value).add(server.name);
  try {
    await props.service.toggleServer(server.name, !previous);
    notice.value = `Server '${server.name}' ${!previous ? "enabled" : "disabled"}.`;
  } catch (cause) {
    servers.value = servers.value.map(item => item.name === server.name ? { ...item, enabled: previous } : item);
    error.value = cause instanceof Error ? cause.message : "Failed to toggle server.";
  } finally { const next = new Set(toggling.value); next.delete(server.name); toggling.value = next; }
}
async function testServer(name: string): Promise<void> {
  testing.value = new Set(testing.value).add(name);
  try {
    const result = await props.service.testServer(name);
    testResults.value = { ...testResults.value, [name]: result };
    notice.value = result.ok ? `Server '${name}' test passed (${result.tools.length} tools).` : `Server '${name}' test failed: ${result.error || "unknown error"}`;
  } catch (cause) {
    testResults.value = { ...testResults.value, [name]: { ok: false, error: cause instanceof Error ? cause.message : "Test failed.", tools: [] } };
    error.value = cause instanceof Error ? cause.message : "Server test failed.";
  } finally { const next = new Set(testing.value); next.delete(name); testing.value = next; }
}
async function testAllServers(): Promise<void> {
  const targets = enabledServers.value;
  if (!targets.length || testingAll.value) return;
  testingAll.value = true;
  testing.value = new Set(targets.map(server => server.name));
  const results = await Promise.all(targets.map(async server => {
    try { return [server.name, await props.service.testServer(server.name)] as const; }
    catch (cause) { return [server.name, { ok: false, error: cause instanceof Error ? cause.message : "Test failed.", tools: [] as McpServerTestResponse["tools"] }] as const; }
  }));
  const next = { ...testResults.value };
  let passed = 0;
  for (const [name, result] of results) { next[name] = result; if (result.ok) passed++; }
  testResults.value = next;
  testing.value = new Set();
  testingAll.value = false;
  notice.value = `Tested ${targets.length} servers: ${passed} passed, ${targets.length - passed} failed.`;
}
async function deleteServer(): Promise<void> {
  const name = pendingDelete.value;
  if (!name || deleting.value) return;
  deleting.value = name;
  error.value = "";
  try {
    await props.service.deleteServer(name);
    pendingDelete.value = null;
    notice.value = `Server '${name}' deleted.`;
    await loadServers();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Failed to delete server."; }
  finally { deleting.value = null; }
}
function toggleInstallForm(name: string): void {
  const next = new Set(installForms.value);
  if (next.has(name)) next.delete(name); else next.add(name);
  installForms.value = next;
}
function updateCatalogEnv(entry: string, key: string, value: string): void {
  catalogEnv.value = { ...catalogEnv.value, [entry]: { ...(catalogEnv.value[entry] ?? {}), [key]: value } };
}
async function installEntry(entry: McpCatalogEntry): Promise<void> {
  if (installing.value) return;
  installing.value = entry.name;
  error.value = "";
  try {
    const env = catalogEnv.value[entry.name] ?? {};
    await props.service.installCatalogEntry(entry.name, env);
    notice.value = `Catalog entry '${entry.name}' installed.`;
    toggleInstallForm(entry.name);
    await Promise.all([loadServers(), loadCatalog()]);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Failed to install catalog entry."; }
  finally { installing.value = null; }
}
</script>

<template>
  <section class="mcp-page">
    <header class="mcp-heading">
      <div><h1>MCP servers</h1><p class="muted">Manage installed Model Context Protocol servers and browse the server catalog</p></div>
      <div class="control-row">
        <button class="control" type="button" :disabled="loading" @click="loadServers">Refresh</button>
        <button class="primary-button" type="button" v-if="tab === 'installed'" @click="showAddForm = !showAddForm">{{ showAddForm ? "Close form" : "Add server" }}</button>
      </div>
    </header>
    <div class="mcp-tabs" role="tablist" aria-label="MCP server sections">
      <button type="button" role="tab" :aria-selected="tab === 'installed'" :class="{ active: tab === 'installed' }" @click="tab = 'installed'">Installed</button>
      <button type="button" role="tab" :aria-selected="tab === 'catalog'" :class="{ active: tab === 'catalog' }" @click="tab = 'catalog'">Catalog</button>
    </div>
    <p v-if="notice" class="mcp-notice" role="status">{{ notice }}</p>
    <p v-if="error" class="mcp-error" role="alert">{{ error }}</p>

    <template v-if="tab === 'installed'">
      <section v-if="showAddForm" class="panel mcp-add-form">
        <h2>Add MCP server</h2>
        <div class="mcp-mode"><button type="button" :class="{ active: form.mode === 'http' }" @click="form.mode = 'http'">HTTP</button><button type="button" :class="{ active: form.mode === 'stdio' }" @click="form.mode = 'stdio'">STDIO</button></div>
        <label class="mcp-field"><span>Name</span><input v-model="form.name" class="field-input" autocomplete="off" /></label>
        <template v-if="form.mode === 'http'">
          <label class="mcp-field"><span>Server URL</span><input v-model="form.url" class="field-input" type="url" placeholder="https://…" /></label>
          <label class="mcp-field"><span>Authentication</span><select v-model="form.auth" class="field-input"><option value="none">None</option><option value="header">Bearer token</option><option value="oauth">OAuth</option></select></label>
          <label v-if="form.auth === 'header'" class="mcp-field"><span>Bearer token</span><input v-model="form.bearerToken" class="field-input" type="password" autocomplete="new-password" /></label>
        </template>
        <template v-else>
          <label class="mcp-field"><span>Command</span><input v-model="form.command" class="field-input" placeholder="npx" /></label>
          <label class="mcp-field"><span>Arguments</span><input v-model="form.args" class="field-input" placeholder="-y @modelcontextprotocol/server-filesystem /data" /></label>
        </template>
        <button class="primary-button" type="button" :disabled="adding || !form.name.trim()" @click="addServer">{{ adding ? "Adding…" : "Add server" }}</button>
      </section>

      <div v-if="loading && !servers.length" class="panel mcp-empty">Loading MCP servers…</div>
      <div v-else-if="!servers.length" class="panel mcp-empty"><h2>No installed MCP servers</h2><p class="muted">Add a server or choose one from the catalog.</p><button class="control" type="button" @click="tab = 'catalog'">Browse catalog</button></div>
      <template v-else>
        <div class="mcp-filter-row">
          <input v-model="query" class="field-input" placeholder="Search servers…" />
          <select v-model="statusFilter" class="field-input"><option value="all">All</option><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select>
          <button class="control" type="button" :disabled="testingAll || !enabledServers.length" @click="testAllServers">{{ testingAll ? "Testing…" : "Test all enabled" }}</button>
        </div>
        <p v-if="!filteredServers.length" class="muted">No servers match the current filter.</p>
        <article v-for="server in filteredServers" :key="server.name" class="panel mcp-server-card">
          <div class="mcp-server-head">
            <div><h3>{{ server.name }}</h3><span class="mcp-badge" :data-state="stateClass(serverState(server))">{{ serverState(server) }}</span><span v-if="isPluginOwned(server)" class="mcp-badge">Plugin managed</span></div>
            <label class="mcp-switch"><input type="checkbox" :checked="server.enabled" :disabled="isPluginOwned(server) || toggling.has(server.name)" @change="toggleServer(server)" /><span>Enabled</span></label>
          </div>
          <p class="muted">{{ (server.transport || (server.url ? "http" : "stdio")).toUpperCase() }}<span v-if="toolCount(server) != null"> · {{ toolCount(server) }} tools</span></p>
          <code v-if="server.url" class="mcp-code">{{ server.url }}</code>
          <code v-else-if="server.command" class="mcp-code">{{ server.command }} {{ (server.args ?? []).join(" ") }}</code>
          <p v-if="server.plugin" class="muted">Owned by plugin: {{ server.plugin }}</p>
          <p v-if="server.error" class="mcp-error">{{ server.error }}</p>
          <div v-if="testResults[server.name]" class="mcp-test-result">
            <strong>{{ testResults[server.name]?.ok ? "Connection test passed" : "Connection test failed" }}</strong>
            <span v-if="testResults[server.name]?.error" class="mcp-error">{{ testResults[server.name]?.error }}</span>
            <ul v-if="testResults[server.name]?.tools.length"><li v-for="tool in testResults[server.name]?.tools" :key="tool.name">{{ tool.name }}<span v-if="tool.description" class="muted"> — {{ tool.description }}</span></li></ul>
          </div>
          <div class="control-row mcp-actions">
            <button class="control" type="button" :disabled="testing.has(server.name)" @click="testServer(server.name)">{{ testing.has(server.name) ? "Testing…" : "Test connection" }}</button>
            <button class="control" type="button" @click="details = server">Details</button>
            <button v-if="!isPluginOwned(server)" class="control danger" type="button" @click="pendingDelete = server.name">Delete</button>
          </div>
          <div v-if="pendingDelete === server.name" class="mcp-confirm" role="alertdialog" aria-label="Confirm server deletion">
            <p>Delete MCP server <strong>{{ server.name }}</strong>?</p>
            <div class="control-row"><button class="primary-button danger" type="button" :disabled="!!deleting" @click="deleteServer">Confirm delete</button><button class="control" type="button" @click="pendingDelete = null">Cancel</button></div>
          </div>
        </article>
      </template>
    </template>

    <template v-else>
      <div class="mcp-filter-row"><input v-model="catalogQuery" class="field-input" placeholder="Search catalog…" /><button class="control" type="button" :disabled="catalogLoading" @click="loadCatalog">Refresh catalog</button></div>
      <p v-if="catalogError" class="mcp-error" role="alert">{{ catalogError }}</p>
      <div v-if="catalogLoading && !catalog.length" class="panel mcp-empty">Loading catalog…</div>
      <div v-else-if="!filteredCatalog.length" class="panel mcp-empty">No catalog entries found.</div>
      <article v-for="entry in filteredCatalog" :key="entry.name" class="panel mcp-catalog-card">
        <div class="mcp-server-head"><div><h3>{{ entry.name }}</h3><span class="muted">{{ entry.source || "Catalog" }}</span></div>
          <span v-if="entry.installed || installedNames.has(entry.name)" class="mcp-badge" data-state="success">Installed</span>
          <button v-else class="primary-button" type="button" :disabled="installing === entry.name" @click="entry.required_env?.length ? toggleInstallForm(entry.name) : installEntry(entry)">{{ installing === entry.name ? "Installing…" : "Install" }}</button>
        </div>
        <p v-if="entry.description" class="muted">{{ entry.description }}</p>
        <div v-if="installForms.has(entry.name) && !installedNames.has(entry.name)" class="mcp-env-form">
          <label v-for="env in entry.required_env ?? []" :key="env.name" class="mcp-field"><span>{{ env.prompt || env.name }}{{ env.required ? " *" : "" }}</span><input class="field-input" type="password" autocomplete="new-password" :placeholder="env.description || env.name" :value="catalogEnv[entry.name]?.[env.name] ?? ''" @input="updateCatalogEnv(entry.name, env.name, ($event.target as HTMLInputElement).value)" /></label>
          <button class="primary-button" type="button" :disabled="installing === entry.name" @click="installEntry(entry)">{{ installing === entry.name ? "Installing…" : "Install with values" }}</button>
        </div>
      </article>
    </template>

    <div v-if="details" class="mcp-overlay" role="presentation" @click.self="details = null">
      <section class="panel mcp-detail" role="dialog" aria-modal="true" :aria-label="details.name + ' details'">
        <div class="system-card-heading"><h2>{{ details.name }}</h2><button class="control" type="button" @click="details = null">Close</button></div>
        <dl><dt>Transport</dt><dd>{{ details.transport || (details.url ? "http" : "stdio") }}</dd><dt>Authentication</dt><dd>{{ details.auth || "none" }}</dd><dt>Source</dt><dd>{{ details.source || "config" }}</dd><dt>Plugin</dt><dd>{{ details.plugin || "—" }}</dd><dt>Enabled</dt><dd>{{ details.enabled ? "Yes" : "No" }}</dd><dt>Tools</dt><dd>{{ toolCount(details) ?? "Unknown" }}</dd></dl>
        <p v-if="details.url"><strong>URL</strong><br />{{ details.url }}</p>
        <p v-if="details.command"><strong>Command</strong><br /><code>{{ details.command }} {{ (details.args ?? []).join(" ") }}</code></p>
        <p v-if="details.error" class="mcp-error">{{ details.error }}</p>
      </section>
    </div>
  </section>
</template>

<style scoped>
.mcp-page { display: grid; gap: 14px; }
.mcp-heading, .mcp-server-head { display: flex; justify-content: space-between; align-items: center; gap: 12px; }
.mcp-heading h1 { margin: 0 0 4px; font-size: var(--md-sys-typescale-headline-medium-font-size); }
.mcp-heading p { margin: 0; }
.mcp-tabs, .mcp-mode { display: flex; gap: 8px; padding: 4px; border-radius: 999px; background: var(--md-sys-color-surface-container); width: fit-content; }
.mcp-tabs button, .mcp-mode button { border: 0; border-radius: 999px; padding: 9px 16px; background: transparent; color: var(--md-sys-color-on-surface-variant); cursor: pointer; }
.mcp-tabs button.active, .mcp-mode button.active { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.mcp-add-form, .mcp-env-form { display: grid; gap: 12px; }
.mcp-add-form h2 { margin: 0; }
.mcp-field { display: grid; gap: 6px; color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-medium-font-size); }
.mcp-filter-row { display: grid; grid-template-columns: minmax(150px,1fr) minmax(100px,160px) auto; gap: 10px; }
.mcp-server-card, .mcp-catalog-card { display: grid; gap: 10px; }
.mcp-server-card h3, .mcp-catalog-card h3 { margin: 0 0 5px; }
.mcp-badge { display: inline-flex; margin: 5px 5px 0 0; padding: 4px 9px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); font-size: var(--md-sys-typescale-label-small-font-size); }
.mcp-badge[data-state="success"] { color: var(--hermes-status-success); }
.mcp-badge[data-state="error"] { color: var(--hermes-status-error); }
.mcp-badge[data-state="warning"] { color: var(--hermes-status-warning); }
.mcp-badge[data-state="info"] { color: var(--md-sys-color-primary); }
.mcp-switch { display: flex; align-items: center; gap: 6px; white-space: nowrap; }
.mcp-code { display: block; padding: 10px; border-radius: var(--hermes-shape-small); background: var(--md-sys-color-surface-container-low); overflow-wrap: anywhere; }
.mcp-actions { flex-wrap: wrap; }
.mcp-test-result { padding: 12px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-low); }
.mcp-test-result ul { margin: 8px 0 0; padding-left: 20px; }
.mcp-test-result li { margin: 5px 0; }
.mcp-confirm { padding: 12px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-medium); }
.mcp-confirm p { margin-top: 0; }
.mcp-empty { color: var(--md-sys-color-on-surface-variant); }
.mcp-notice { color: var(--hermes-status-success); }
.mcp-error { color: var(--hermes-status-error); overflow-wrap: anywhere; }
.mcp-overlay { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; padding: 20px; background: #0008; }
.mcp-detail { width: min(560px, 100%); max-height: 85vh; overflow: auto; }
.mcp-detail h2 { margin: 0; }
.mcp-detail dl { display: grid; grid-template-columns: minmax(110px, 1fr) 2fr; gap: 8px; }
.mcp-detail dt { color: var(--md-sys-color-on-surface-variant); }
.mcp-detail dd { margin: 0; overflow-wrap: anywhere; }
.mcp-detail p { overflow-wrap: anywhere; }
.mcp-detail code { overflow-wrap: anywhere; }
@media (max-width: 620px) { .mcp-heading { align-items: flex-start; flex-direction: column; } .mcp-filter-row { grid-template-columns: 1fr 1fr; } .mcp-filter-row > :first-child { grid-column: 1 / -1; } }
</style>
