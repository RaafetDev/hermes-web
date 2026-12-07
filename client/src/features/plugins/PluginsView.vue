<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { HermesPluginsService } from "../../services/plugins/pluginsService";
import type {
  PluginInfo, DashboardPluginMeta, PluginCatalogEntry, AgentPluginRow, PluginSettingField,
  PluginUpdateResult, PluginUpdateAllResult, PluginAutoUpdateState
} from "@hermes-web/shared/types";

const props = defineProps<{ service: HermesPluginsService }>();
type Tab = "installed" | "catalog";
type StatusFilter = "all" | "enabled" | "disabled";
const selectedTab = ref<Tab>("installed");
const statusFilters = [{ value: "all", label: "All" }, { value: "enabled", label: "Enabled" }, { value: "disabled", label: "Disabled" }] as const;
const tierFilters = [{ value: null, label: "All" }, { value: "official", label: "Official" }, { value: "community", label: "Community" }] as const;
const statusFilters = [{ value: "all", label: "All" }, { value: "enabled", label: "Enabled" }, { value: "disabled", label: "Disabled" }] as const;
const tierFilters = [{ value: null, label: "All" }, { value: "official", label: "Official" }, { value: "community", label: "Community" }] as const;
const plugins = ref<PluginInfo[]>([]);
const orphanPlugins = ref<DashboardPluginMeta[]>([]);
const isLoading = ref(false);
const errorMessage = ref("");
const notice = ref("");
const query = ref("");
const statusFilter = ref<StatusFilter>("all");
const rowBusy = ref<string | null>(null);
const toggleBusy = ref<Set<string>>(new Set());
const removeConfirmPlugin = ref<string | null>(null);
const updateConsent = ref<{ name: string; result: PluginUpdateResult } | null>(null);
const updateAllBusy = ref(false);
const updateAllSummary = ref<PluginUpdateAllResult | null>(null);
const autoUpdate = ref<PluginAutoUpdateState | null>(null);
const autoUpdateBusy = ref(false);
const installUrl = ref("");
const installForce = ref(false);
const installEnable = ref(true);
const installBusy = ref(false);
const showInstallSheet = ref(false);
const memoryProvider = ref("");
const memoryOptions = ref<{ name: string; description: string | null }[]>([]);
const contextEngine = ref("compressor");
const contextOptions = ref<{ name: string; description: string | null }[]>([]);
const providerBusy = ref(false);
const activeDetailPlugin = ref<PluginInfo | null>(null);
const isPluginDetailLoading = ref(false);
const pluginDetailRow = ref<AgentPluginRow | null>(null);
const pluginDetailEdits = ref<Record<string, string>>({});
const isPluginDetailSaving = ref(false);
const catalogEntries = ref<PluginCatalogEntry[]>([]);
const isCatalogLoading = ref(false);
const catalogErrorMessage = ref("");
const catalogInstallingName = ref<string | null>(null);
const catalogQuery = ref("");
const catalogTierFilter = ref<string | null>(null);
const showCatalogDetail = ref<PluginCatalogEntry | null>(null);
let scopeGeneration = 0;
let pluginLoadGeneration = 0;
let catalogGeneration = 0;
let detailGeneration = 0;

const filteredPlugins = computed(() => {
  const q = query.value.trim().toLowerCase();
  return plugins.value.filter(plugin => {
    const matchesQuery = !q || plugin.name.toLowerCase().includes(q) || (plugin.description ?? "").toLowerCase().includes(q);
    const matchesStatus = statusFilter.value === "all" || (statusFilter.value === "enabled" ? plugin.enabled : !plugin.enabled);
    return matchesQuery && matchesStatus;
  });
});
const filteredCatalogEntries = computed(() => {
  const q = catalogQuery.value.trim().toLowerCase();
  return catalogEntries.value.filter(entry => {
    const matchesQuery = !q || entry.display_name.toLowerCase().includes(q) ||
      (entry.description ?? "").toLowerCase().includes(q) ||
      (entry.maintainer ?? "").toLowerCase().includes(q) ||
      (entry.capabilities?.provides_tools ?? []).some(tool => tool.toLowerCase().includes(q));
    const matchesTier = !catalogTierFilter.value || entry.tier?.toLowerCase() === catalogTierFilter.value;
    return matchesQuery && matchesTier;
  });
});
const isMemoryBuiltin = computed(() => memoryProvider.value === "");
const updateCounts = computed(() => ({
  updated: updateAllSummary.value?.results.filter(row => row.status === "updated").length ?? 0,
  needsReview: updateAllSummary.value?.results.filter(row => row.status === "needs_review").length ?? 0,
  failed: updateAllSummary.value?.results.filter(row => row.status === "failed").length ?? 0
}));
const pluginDetailRows = computed(() => {
  const plugin = activeDetailPlugin.value;
  if (!plugin) return [];
  return [
    ["Version", plugin.version],
    ["Source", plugin.source],
    ["Status", plugin.runtime_status],
    ["Description", plugin.description]
  ].filter((row): row is [string, string] => typeof row[1] === "string" && row[1].trim().length > 0);
});
const catalogDetailRows = computed(() => {
  const entry = showCatalogDetail.value;
  if (!entry) return [];
  return [
    ["Tier", entry.tier], ["Maintainer", entry.maintainer], ["Category", entry.category],
    ["Repository", entry.repo], ["Commit", entry.sha_short], ["Requires Hermes", entry.requires_hermes],
    ["Capabilities", entry.capability_summary], ["Description", entry.description]
  ].filter((row): row is [string, string] => typeof row[1] === "string" && row[1].trim().length > 0);
});
const updateConsentLines = computed(() => updateConsent.value?.result.capability_delta ?? []);

function showNotice(message: string): void { notice.value = message; }
function clearNotice(): void { notice.value = ""; }
function setPluginsFromResponse(response: { plugins: PluginInfo[]; orphan_dashboard_plugins: DashboardPluginMeta[]; providers: { memory_provider: string | null; memory_options: { name: string; description: string | null }[]; context_engine: string | null; context_options: { name: string; description: string | null }[] } | null }): void {
  plugins.value = response.plugins;
  orphanPlugins.value = response.orphan_dashboard_plugins;
  memoryProvider.value = response.providers?.memory_provider ?? "";
  memoryOptions.value = response.providers?.memory_options ?? [];
  contextEngine.value = response.providers?.context_engine ?? "compressor";
  contextOptions.value = response.providers?.context_options ?? [];
}
async function loadPlugins(forceRefresh = false): Promise<void> {
  const generation = ++pluginLoadGeneration;
  const cached = forceRefresh ? null : props.service.getCachedPlugins();
  if (forceRefresh) props.service.clearPluginsCache();
  if (cached) {
    setPluginsFromResponse(cached);
    isLoading.value = false;
    errorMessage.value = "";
  } else {
    isLoading.value = true;
    errorMessage.value = "";
  }
  try {
    const response = await props.service.fetchPlugins();
    if (generation !== pluginLoadGeneration) return;
    setPluginsFromResponse(response);
    errorMessage.value = "";
  } catch (cause) {
    if (generation !== pluginLoadGeneration) return;
    if (!cached || forceRefresh) errorMessage.value = cause instanceof Error ? cause.message : "Failed to load plugins.";
  } finally {
    if (generation === pluginLoadGeneration) isLoading.value = false;
  }
}
async function loadAutoUpdate(): Promise<void> {
  const generation = scopeGeneration;
  try {
    const result = await props.service.autoUpdateState();
    if (generation === scopeGeneration) autoUpdate.value = result;
  } catch {
    if (generation === scopeGeneration) autoUpdate.value = null;
  }
}
async function loadCatalog(isRefresh = false): Promise<void> {
  const generation = ++catalogGeneration;
  isCatalogLoading.value = true;
  if (!isRefresh) catalogErrorMessage.value = "";
  try {
    const response = await props.service.getPluginCatalog();
    if (generation !== catalogGeneration) return;
    catalogEntries.value = response.entries;
    catalogErrorMessage.value = "";
  } catch (cause) {
    if (generation !== catalogGeneration) return;
    catalogErrorMessage.value = "Failed to load catalog: " + (cause instanceof Error ? cause.message : "Unknown error");
  } finally {
    if (generation === catalogGeneration) isCatalogLoading.value = false;
  }
}
function setTab(tab: Tab): void {
  selectedTab.value = tab;
  if (tab === "catalog" && !catalogEntries.value.length) void loadCatalog();
}
async function installPluginFromUrl(): Promise<void> {
  const identifier = installUrl.value.trim();
  if (!identifier || installBusy.value) {
    if (!identifier) showNotice("Please enter a plugin identifier.");
    return;
  }
  installBusy.value = true;
  try {
    await props.service.installPlugin({ identifier, force: installForce.value, enable: installEnable.value, catalog_name: null, ref: null });
    installUrl.value = "";
    showInstallSheet.value = false;
    showNotice("Plugin installed successfully.");
    await loadPlugins(true);
  } catch (cause) {
    showNotice("Failed to install plugin: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally { installBusy.value = false; }
}
async function installCatalogPlugin(entry: PluginCatalogEntry, force = false): Promise<void> {
  if (catalogInstallingName.value) return;
  catalogInstallingName.value = entry.name;
  try {
    await props.service.installPlugin({ identifier: entry.repo ?? "", force, enable: true, catalog_name: entry.name, ref: null });
    showNotice(`Plugin "${entry.display_name}" installed successfully.`);
    await Promise.all([loadPlugins(true), loadCatalog(true)]);
  } catch (cause) {
    showNotice(`Failed to install "${entry.display_name}": ${cause instanceof Error ? cause.message : "Unknown error"}`);
  } finally { catalogInstallingName.value = null; }
}
async function savePluginProviders(): Promise<void> {
  if (providerBusy.value) return;
  providerBusy.value = true;
  try {
    await props.service.savePluginProviders({ memory_provider: isMemoryBuiltin.value ? "" : memoryProvider.value, context_engine: contextEngine.value });
    showNotice("Plugin providers saved.");
    await loadPlugins(true);
  } catch (cause) {
    showNotice("Failed to save providers: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally { providerBusy.value = false; }
}
function updatePluginCache(next: PluginInfo[]): void {
  plugins.value = next;
  const cached = props.service.getCachedPlugins();
  if (cached) props.service.cachePlugins({ ...cached, plugins: next });
}
async function togglePlugin(plugin: PluginInfo): Promise<void> {
  if (toggleBusy.value.has(plugin.name)) return;
  const targetEnabled = !plugin.enabled;
  const original = plugin.runtime_status;
  const next = plugins.value.map(item => item.name === plugin.name ? { ...item, runtime_status: targetEnabled ? "enabled" : "disabled", enabled: targetEnabled, installed: true } : item);
  updatePluginCache(next);
  toggleBusy.value = new Set(toggleBusy.value).add(plugin.name);
  try {
    if (targetEnabled) await props.service.enablePlugin(plugin.name);
    else await props.service.disablePlugin(plugin.name);
  } catch (cause) {
    const rollback = plugins.value.map(item => item.name === plugin.name ? { ...item, runtime_status: original, enabled: plugin.enabled, installed: plugin.installed } : item);
    updatePluginCache(rollback);
    showNotice("Failed to toggle plugin: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    const nextBusy = new Set(toggleBusy.value);
    nextBusy.delete(plugin.name);
    toggleBusy.value = nextBusy;
  }
}
async function activatePlugin(plugin: PluginInfo): Promise<void> {
  if (rowBusy.value) return;
  rowBusy.value = plugin.name;
  try {
    await props.service.enablePlugin(plugin.name);
    showNotice("Plugin enabled successfully.");
    await loadPlugins(true);
  } catch (cause) {
    showNotice("Failed to enable plugin: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally { if (rowBusy.value === plugin.name) rowBusy.value = null; }
}
async function togglePluginVisibility(plugin: PluginInfo): Promise<void> {
  if (rowBusy.value) return;
  rowBusy.value = plugin.name;
  try {
    await props.service.setPluginVisibility(plugin.name, !plugin.user_hidden);
    showNotice("Plugin visibility updated.");
    await loadPlugins(true);
  } catch (cause) {
    showNotice("Failed to update visibility: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally { if (rowBusy.value === plugin.name) rowBusy.value = null; }
}
function requestRemovePlugin(name: string): void {
  if (plugins.value.some(plugin => plugin.name === name && plugin.removable)) removeConfirmPlugin.value = name;
}
async function confirmRemovePlugin(): Promise<void> {
  const name = removeConfirmPlugin.value;
  if (!name || rowBusy.value) return;
  if (!plugins.value.some(plugin => plugin.name === name && plugin.removable)) {
    removeConfirmPlugin.value = null;
    return;
  }
  removeConfirmPlugin.value = null;
  rowBusy.value = name;
  const generation = scopeGeneration;
  try {
    const result = await props.service.removePlugin(name);
    if (generation !== scopeGeneration) return;
    if (!result.ok) throw new Error(result.error ?? "Gateway refused removal");
    const refreshed = await props.service.fetchPlugins();
    if (generation !== scopeGeneration) return;
    setPluginsFromResponse(refreshed);
    showNotice(refreshed.plugins.some(plugin => plugin.name === name)
      ? `Removal returned success, but ${name} still appears in the plugin list.`
      : "Plugin uninstalled successfully.");
  } catch (cause) {
    if (generation === scopeGeneration) showNotice("Failed to uninstall plugin: " + (cause instanceof Error ? cause.message : "Gateway unavailable"));
  } finally { if (generation === scopeGeneration && rowBusy.value === name) rowBusy.value = null; }
}
async function updatePlugin(name: string, acceptCapabilities = false): Promise<void> {
  if (rowBusy.value || (updateConsent.value && !acceptCapabilities)) return;
  rowBusy.value = name;
  try {
    const result = await props.service.updatePlugin(name, acceptCapabilities);
    if (result.consent_required) {
      updateConsent.value = { name, result };
      return;
    }
    if (!result.ok) throw new Error(result.error ?? "Update refused");
    showNotice(result.unchanged ? "Plugin is already up to date." : "Plugin updated successfully.");
    await loadPlugins(true);
  } catch (cause) {
    showNotice("Failed to update plugin: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally { if (rowBusy.value === name) rowBusy.value = null; }
}
function cancelPluginUpdate(): void { updateConsent.value = null; }
async function confirmPluginUpdate(): Promise<void> {
  const consent = updateConsent.value;
  if (!consent || rowBusy.value) return;
  updateConsent.value = null;
  await updatePlugin(consent.name, true);
}
async function updateAllPlugins(): Promise<void> {
  if (updateAllBusy.value) return;
  updateAllBusy.value = true;
  updateAllSummary.value = null;
  try {
    const result = await props.service.updateAll();
    if (!result.results.length && !result.skipped.length) {
      showNotice("All plugins are up to date.");
      return;
    }
    updateAllSummary.value = result;
    if (result.results.some(row => row.status === "updated")) await loadPlugins(true);
  } catch (cause) {
    showNotice("Failed to update plugins: " + (cause instanceof Error ? cause.message : "Gateway unavailable"));
  } finally { updateAllBusy.value = false; }
}
function reviewPluginFromSummary(name: string): void {
  updateAllSummary.value = null;
  void updatePlugin(name);
}
async function setAutoUpdate(enabled: boolean): Promise<void> {
  if (autoUpdateBusy.value) return;
  autoUpdateBusy.value = true;
  try { autoUpdate.value = await props.service.setAutoUpdate(enabled); }
  catch (cause) { showNotice("Failed to save auto-update: " + (cause instanceof Error ? cause.message : "Gateway unavailable")); }
  finally { autoUpdateBusy.value = false; }
}
function autoUpdateHint(value: PluginAutoUpdateState): string {
  if (value.check_hours <= 0) return "Automatic update checks are disabled.";
  if (value.auto_apply) return `Checks every ${value.check_hours} hours and applies eligible updates automatically.`;
  return "Checks for updates, but does not apply them automatically.";
}
function openPluginDetail(plugin: PluginInfo): void {
  activeDetailPlugin.value = plugin;
  isPluginDetailLoading.value = true;
  pluginDetailRow.value = null;
  pluginDetailEdits.value = {};
  const generation = ++detailGeneration;
  void props.service.listPlugins().then(rows => {
    if (generation !== detailGeneration) return;
    const match = rows.find(row => row.key === plugin.name || row.name === plugin.name) ?? null;
    pluginDetailRow.value = match;
    pluginDetailEdits.value = initialPluginEdits(match);
  }).catch(() => {
    if (generation === detailGeneration) pluginDetailRow.value = null;
  }).finally(() => {
    if (generation === detailGeneration) isPluginDetailLoading.value = false;
  });
}
function initialPluginEdits(row: AgentPluginRow | null): Record<string, string> {
  const result: Record<string, string> = {};
  for (const field of row?.settings_schema ?? []) {
    if (field.type === "secret") continue;
    const value = field.value ?? field.default;
    if (value == null) result[field.key] = "";
    else if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") result[field.key] = String(value);
    else result[field.key] = JSON.stringify(value, null, 2);
  }
  return result;
}
function closePluginDetail(): void {
  detailGeneration++;
  activeDetailPlugin.value = null;
  pluginDetailRow.value = null;
  pluginDetailEdits.value = {};
  isPluginDetailSaving.value = false;
}
function setPluginDetailEdit(key: string, value: string): void {
  pluginDetailEdits.value = { ...pluginDetailEdits.value, [key]: value };
}
function onSettingInput(key: string, event: Event): void {
  setPluginDetailEdit(key, (event.target as HTMLInputElement | HTMLTextAreaElement).value);
}
function onSettingSelect(key: string, event: Event): void {
  setPluginDetailEdit(key, (event.target as HTMLSelectElement).value);
}
function onSettingBoolean(key: string, event: Event): void {
  setPluginDetailEdit(key, String((event.target as HTMLInputElement).checked));
}
function onAutoUpdateChange(event: Event): void { void setAutoUpdate((event.target as HTMLInputElement).checked); }
function onMemoryProviderChange(event: Event): void { memoryProvider.value = (event.target as HTMLSelectElement).value; }
function onContextEngineChange(event: Event): void { contextEngine.value = (event.target as HTMLSelectElement).value; }
function fieldChoices(field: PluginSettingField): string[] { return field.choices?.length ? field.choices : [pluginDetailEdits.value[field.key] ?? ""]; }
function onAutoUpdateChange(event: Event): void { void setAutoUpdate((event.target as HTMLInputElement).checked); }
function onMemoryProviderChange(event: Event): void { memoryProvider.value = (event.target as HTMLSelectElement).value; }
function onContextEngineChange(event: Event): void { contextEngine.value = (event.target as HTMLSelectElement).value; }
function updateStatusLabel(status: string): string { return status === "updated" ? "Updated" : status === "current" ? "Current" : status === "failed" ? "Failed" : status === "needs_review" ? "Needs review" : status; }
function updateStatusClass(status: string): string { return status === "updated" ? "success" : status === "failed" ? "error" : status === "needs_review" ? "warning" : "neutral"; }
function serverStateLabel(state: string): string { const labels: Record<string,string> = { connected:"Connected", app_not_running:"App not running", endpoint_unavailable:"Endpoint unavailable", no_interactive_session:"No interactive session", version_too_old:"Version too old", missing_app:"Missing app", unknown:"Unknown" }; return labels[state] ?? state; }
function serverStateClass(state: string): string { return state === "connected" ? "success" : state === "version_too_old" || state === "missing_app" ? "error" : "warning"; }
async function savePluginSettings(): Promise<void> {
  const row = pluginDetailRow.value;
  if (!row || isPluginDetailSaving.value) return;
  const schema = row.settings_schema ?? [];
  const canonicalKey = row.key || row.name;
  const valuesToSave: Record<string, unknown> = {};
  isPluginDetailSaving.value = true;
  try {
    for (const field of schema) {
      const raw = pluginDetailEdits.value[field.key] ?? "";
      switch (field.type) {
        case "secret":
          if (raw.trim() && field.env?.trim()) await props.service.updateEnvVar(field.env, raw);
          break;
        case "string":
          valuesToSave[field.key] = raw;
          break;
        case "number": {
          const trimmed = raw.trim();
          if (!trimmed) break;
          const integer = /^[+-]?\\d+$/.test(trimmed);
          const decimal = /^[+-]?(?:\\d+(?:\\.\\d*)?|\\.\\d+)(?:[eE][+-]?\\d+)?$/.test(trimmed);
          const number = integer ? Number.parseInt(trimmed, 10) : decimal ? Number(trimmed) : Number.NaN;
          if (!Number.isFinite(number)) throw new Error(`${field.label || field.key}: expected a number`);
          valuesToSave[field.key] = number;
          break;
        }
        case "boolean":
          valuesToSave[field.key] = raw.trim().toLowerCase() === "true";
          break;
        case "enum":
          if (field.choices?.length && !field.choices.includes(raw.trim())) {
            throw new Error(`${field.label || field.key}: must be one of ${field.choices.join(", ")}`);
          }
          valuesToSave[field.key] = raw.trim();
          break;
        case "json":
          valuesToSave[field.key] = raw.trim() ? JSON.parse(raw.trim()) : "";
          break;
      }
    }
    if (Object.keys(valuesToSave).length) {
      const result = await props.service.saveSettings(canonicalKey, valuesToSave);
      if (!result.ok) throw new Error(result.error ?? "Failed to save settings");
      if (result.plugin) {
        pluginDetailRow.value = result.plugin;
        pluginDetailEdits.value = initialPluginEdits(result.plugin);
      } else {
        pluginDetailEdits.value = Object.fromEntries(Object.entries(pluginDetailEdits.value).filter(([key]) =>
          !schema.some(field => field.key === key && field.type === "secret")));
      }
    } else {
      pluginDetailEdits.value = Object.fromEntries(Object.entries(pluginDetailEdits.value).filter(([key]) =>
        !schema.some(field => field.key === key && field.type === "secret")));
    }
    showNotice("Plugin settings saved.");
  } catch (cause) {
    showNotice("Failed to save settings: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally { isPluginDetailSaving.value = false; }
}

watch(() => props.service, () => {
  scopeGeneration++;
  pluginLoadGeneration++;
  catalogGeneration++;
  detailGeneration++;
  plugins.value = [];
  orphanPlugins.value = [];
  catalogEntries.value = [];
  autoUpdate.value = null;
  activeDetailPlugin.value = null;
  pluginDetailRow.value = null;
  pluginDetailEdits.value = {};
  void loadPlugins();
  void loadAutoUpdate();
});
onMounted(() => { void loadPlugins(); void loadAutoUpdate(); });
onUnmounted(() => { scopeGeneration++; pluginLoadGeneration++; catalogGeneration++; detailGeneration++; });
</script>

<template>
  <section class="plugins-page">
    <header class="plugins-heading">
      <div><h1>Plugins</h1><p class="muted">Manage installed extensions, plugin settings and the catalog.</p></div>
      <div class="plugins-heading-actions">
        <button v-if="selectedTab === 'installed'" class="control" type="button" @click="showInstallSheet = true">Install from URL</button>
        <button class="control" type="button" :disabled="selectedTab === 'installed' ? isLoading : isCatalogLoading" @click="selectedTab === 'installed' ? loadPlugins(true) : loadCatalog(true)">Refresh</button>
      </div>
    </header>
    <p v-if="notice" class="plugins-notice" role="status">{{ notice }} <button class="text-control" type="button" @click="clearNotice">Dismiss</button></p>
    <div class="plugins-tabs" role="tablist" aria-label="Plugin views">
      <button type="button" role="tab" :aria-selected="selectedTab === 'installed'" :class="{ selected: selectedTab === 'installed' }" @click="setTab('installed')">Installed</button>
      <button type="button" role="tab" :aria-selected="selectedTab === 'catalog'" :class="{ selected: selectedTab === 'catalog' }" @click="setTab('catalog')">Catalog</button>
    </div>

    <section v-if="selectedTab === 'installed'" class="plugins-content">
      <section v-if="plugins.length || orphanPlugins.length" class="panel plugin-updates">
        <div><h2>Plugin updates</h2><p class="muted">Apply eligible updates while preserving each plugin's consent and review requirements.</p></div>
        <button class="primary-button" type="button" :disabled="updateAllBusy" @click="updateAllPlugins">{{ updateAllBusy ? "Updating all…" : "Update all plugins" }}</button>
        <div v-if="autoUpdate" class="plugin-auto-update">
          <div><strong>Automatic updates</strong><p class="muted">{{ autoUpdateHint(autoUpdate) }}</p></div>
          <input type="checkbox" :checked="autoUpdate.auto_apply" :disabled="autoUpdateBusy" @change="onAutoUpdateChange">
        </div>
      </section>

      <section v-if="(plugins.length || orphanPlugins.length) && (memoryOptions.length || contextOptions.length)" class="panel plugin-providers">
        <h2>Plugin providers</h2><p class="muted">Choose the provider used by plugin-backed memory and context engines.</p>
        <label v-if="memoryOptions.length" class="plugin-field"><span>Memory provider</span>
          <select class="field" :value="memoryProvider" @change="onMemoryProviderChange">
            <option value="">Use defaults</option><option v-for="option in memoryOptions" :key="option.name" :value="option.name">{{ option.name }}</option>
          </select>
        </label>
        <label v-if="contextOptions.length" class="plugin-field"><span>Context engine</span>
          <select class="field" :value="contextEngine" @change="onContextEngineChange">
            <option value="compressor">compressor</option><option v-for="option in contextOptions" :key="option.name" :value="option.name">{{ option.name }}</option>
          </select>
        </label>
        <button class="control" type="button" :disabled="providerBusy" @click="savePluginProviders">{{ providerBusy ? "Saving…" : "Save providers" }}</button>
      </section>

      <input v-if="plugins.length || orphanPlugins.length" v-model="query" class="field" type="search" placeholder="Search plugins">
      <div v-if="plugins.length || orphanPlugins.length" class="plugins-filter-row">
        <button v-for="item in statusFilters" :key="item.value" class="filter-chip" :class="{ selected: statusFilter === item.value }" type="button" @click="statusFilter = item.value">{{ item.label }}</button>
      </div>
      <div v-if="isLoading && !plugins.length && !orphanPlugins.length" class="panel plugins-empty">Loading plugins…</div>
      <div v-else-if="errorMessage && !plugins.length && !orphanPlugins.length" class="panel plugins-empty"><p>{{ errorMessage }}</p><button class="control" type="button" @click="loadPlugins(true)">Retry</button></div>
      <div v-else-if="!plugins.length && !orphanPlugins.length" class="panel plugins-empty"><h2>No plugins found</h2><p class="muted">Install a plugin from a repository URL or browse the catalog.</p><button class="primary-button" type="button" @click="showInstallSheet = true">Install plugin</button></div>
      <div v-else class="plugins-list">
        <p v-if="!filteredPlugins.length && plugins.length" class="muted">No plugins match the current filters.</p>
        <article v-for="plugin in filteredPlugins" :key="plugin.name" class="panel plugin-card" @click="openPluginDetail(plugin)">
          <div class="plugin-card-main">
            <div class="plugin-card-title"><strong>{{ plugin.name }}</strong><span class="plugin-badge" :class="plugin.enabled ? 'success' : 'warning'">{{ plugin.runtime_status || "inactive" }}</span><span v-if="plugin.auth_required" class="plugin-badge error">Auth required</span></div>
            <p class="muted plugin-subtitle">{{ [plugin.version ? 'v' + plugin.version : '', plugin.source || ''].filter(Boolean).join(' · ') }}</p>
            <p class="plugin-description">{{ plugin.description || "No description available." }}</p>
            <p v-if="plugin.dashboard_manifest?.slots?.length" class="muted plugin-hint">Dashboard slots: {{ plugin.dashboard_manifest.slots.join(", ") }}</p>
            <p v-if="plugin.auth_required && plugin.auth_command" class="muted plugin-hint">Authentication: {{ plugin.auth_command }}</p>
          </div>
          <div class="plugin-card-actions" @click.stop>
            <label v-if="plugin.installed" class="plugin-toggle"><span>{{ plugin.enabled ? "Enabled" : "Disabled" }}</span><input type="checkbox" :checked="plugin.enabled" :disabled="toggleBusy.has(plugin.name) || rowBusy === plugin.name" @change="togglePlugin(plugin)"></label>
            <button v-if="plugin.installed && plugin.has_dashboard_manifest" class="icon-control" type="button" :disabled="rowBusy === plugin.name" @click="togglePluginVisibility(plugin)">{{ plugin.user_hidden ? "Show" : "Hide" }} sidebar</button>
            <button v-if="plugin.installed && plugin.can_update_git" class="control" type="button" :disabled="rowBusy === plugin.name" @click="updatePlugin(plugin.name)">Update</button>
            <button v-if="plugin.removable" class="control danger-control" type="button" :disabled="rowBusy === plugin.name" @click="requestRemovePlugin(plugin.name)">Uninstall</button>
            <button v-if="!plugin.installed" class="primary-button" type="button" :disabled="rowBusy === plugin.name" @click="activatePlugin(plugin)">{{ rowBusy === plugin.name ? "Enabling…" : "Enable" }}</button>
          </div>
        </article>
        <section v-if="orphanPlugins.length" class="orphan-plugins">
          <h2>Orphan dashboard plugins</h2>
          <article v-for="orphan in orphanPlugins" :key="orphan.name || orphan.label" class="panel orphan-plugin" @click="openPluginDetail({ name: orphan.name || 'unknown', description: orphan.description || orphan.label, version: null, source: null, runtime_status: null, has_dashboard_manifest: false, dashboard_manifest: null, can_remove: false, can_update_git: false, auth_required: false, auth_command: null, user_hidden: false, enabled: false, installed: false, removable: false })">
            <strong>{{ orphan.name || orphan.label || "Unknown plugin" }}</strong><p class="muted">{{ orphan.description || orphan.label }}</p>
          </article>
        </section>
      </div>
    </section>

    <section v-else class="plugins-content">
      <input v-model="catalogQuery" class="field" type="search" placeholder="Search catalog by name, description, maintainer or tool">
      <div class="plugins-filter-row">
        <button v-for="tier in tierFilters" :key="tier.value || 'all'" class="filter-chip" :class="{ selected: catalogTierFilter === tier.value }" type="button" @click="catalogTierFilter = tier.value">{{ tier.label }}</button>
      </div>
      <div v-if="isCatalogLoading && !catalogEntries.length" class="panel plugins-empty">Loading plugin catalog…</div>
      <div v-else-if="catalogErrorMessage && !catalogEntries.length" class="panel plugins-empty"><p>{{ catalogErrorMessage }}</p><button class="control" type="button" @click="loadCatalog(true)">Retry</button></div>
      <div v-else-if="!filteredCatalogEntries.length" class="panel plugins-empty"><h2>No catalog entries found</h2><p class="muted">Try a different search or tier filter.</p></div>
      <div v-else class="plugins-list">
        <article v-for="entry in filteredCatalogEntries" :key="entry.name" class="panel catalog-plugin-card" @click="showCatalogDetail = entry">
          <div class="catalog-plugin-main">
            <div class="plugin-card-title"><strong>{{ entry.display_name }}</strong><span class="plugin-badge" :class="entry.is_official ? 'primary' : 'neutral'">{{ entry.is_official ? "Official" : "Community" }}</span></div>
            <p v-if="entry.maintainer" class="muted plugin-subtitle">Maintainer: {{ entry.maintainer }}</p>
            <p v-if="entry.description" class="plugin-description">{{ entry.description }}</p>
            <div class="plugin-card-title"><span v-if="entry.installed" class="plugin-badge success">Installed</span><span v-if="entry.update_available" class="plugin-badge warning">Update available</span></div>
          </div>
          <div class="catalog-plugin-actions" @click.stop>
            <button v-if="entry.installed && entry.update_available" class="control" type="button" :disabled="catalogInstallingName === entry.name" @click="installCatalogPlugin(entry,true)">{{ catalogInstallingName === entry.name ? "Updating…" : "Update" }}</button>
            
            <button v-else class="primary-button" type="button" :disabled="catalogInstallingName === entry.name" @click="installCatalogPlugin(entry,false)">{{ catalogInstallingName === entry.name ? "Installing…" : "Install" }}</button>
          </div>
        </article>
      </div>
    </section>

    <div v-if="showInstallSheet" class="plugins-modal-backdrop" role="presentation" @click.self="showInstallSheet = false">
      <section class="panel plugins-modal" role="dialog" aria-modal="true" aria-labelledby="plugin-install-title">
        <div class="plugins-modal-heading"><h2 id="plugin-install-title">Install plugin</h2><button class="icon-control" type="button" @click="showInstallSheet = false">Close</button></div>
        <p class="muted">Enter a plugin repository URL or supported plugin identifier.</p>
        <input v-model="installUrl" class="field" type="text" placeholder="https://github.com/owner/plugin">
        <label class="plugin-toggle"><span>Force reinstall</span><input v-model="installForce" type="checkbox"></label>
        <label class="plugin-toggle"><span>Enable after install</span><input v-model="installEnable" type="checkbox"></label>
        <div class="plugins-modal-actions"><button class="control" type="button" @click="showInstallSheet = false">Cancel</button><button class="primary-button" type="button" :disabled="installBusy || !installUrl.trim()" @click="installPluginFromUrl">{{ installBusy ? "Installing…" : "Install" }}</button></div>
      </section>
    </div>

    <div v-if="removeConfirmPlugin" class="plugins-modal-backdrop" role="presentation" @click.self="removeConfirmPlugin = null">
      <section class="panel plugins-modal compact-modal" role="alertdialog" aria-modal="true" aria-labelledby="plugin-remove-title">
        <h2 id="plugin-remove-title">Uninstall plugin?</h2><p>Remove {{ removeConfirmPlugin }} from this Hermes installation?</p>
        <div class="plugins-modal-actions"><button class="control" type="button" @click="removeConfirmPlugin = null">Cancel</button><button class="primary-button danger-button" type="button" :disabled="rowBusy !== null" @click="confirmRemovePlugin">Uninstall</button></div>
      </section>
    </div>

    <div v-if="updateConsent" class="plugins-modal-backdrop" role="presentation" @click.self="cancelPluginUpdate">
      <section class="panel plugins-modal" role="alertdialog" aria-modal="true" aria-labelledby="plugin-update-consent-title">
        <h2 id="plugin-update-consent-title">Review plugin update</h2><p>This update for {{ updateConsent.name }} changes the plugin's declared capabilities. Review the changes before accepting.</p>
        <ul v-if="updateConsentLines.length"><li v-for="(line,index) in updateConsentLines" :key="index">{{ line }}</li></ul>
        <p v-else class="muted">{{ updateConsent.result.error || "The server requires confirmation but did not return a capability summary." }}</p>
        <div class="plugins-modal-actions"><button class="control" type="button" @click="cancelPluginUpdate">Cancel</button><button class="primary-button" type="button" :disabled="rowBusy !== null" @click="confirmPluginUpdate">Accept and update</button></div>
      </section>
    </div>

    <div v-if="updateAllSummary" class="plugins-modal-backdrop" role="presentation" @click.self="updateAllSummary = null">
      <section class="panel plugins-modal" role="dialog" aria-modal="true" aria-labelledby="plugin-update-all-title">
        <h2 id="plugin-update-all-title">Update all summary</h2>
        <p class="muted">{{ updateCounts.updated }} updated · {{ updateCounts.needsReview }} need review · {{ updateCounts.failed }} failed</p>
        <p v-if="updateCounts.needsReview" class="muted">These updates were not applied. Review each plugin through its individual update and consent flow.</p>
        <div v-for="row in updateAllSummary.results" :key="row.name" class="plugin-summary-row">
          <span class="plugin-badge" :class="updateStatusClass(row.status)">{{ updateStatusLabel(row.status) }}</span>
          <div class="plugin-summary-main"><strong>{{ row.name }}</strong><p v-if="row.detail" class="muted">{{ row.detail }}</p></div>
          <button v-if="row.status === 'needs_review'" class="control" type="button" @click="reviewPluginFromSummary(row.name)">Review</button>
        </div>
        <div v-if="updateAllSummary.skipped.length" class="plugin-skipped"><h3>Skipped</h3><div v-for="skip in updateAllSummary.skipped" :key="skip.name"><strong>{{ skip.name }}</strong><p class="muted">{{ skip.reason }}</p></div></div>
        <div class="plugins-modal-actions"><button class="primary-button" type="button" @click="updateAllSummary = null">Close</button></div>
      </section>
    </div>

    <div v-if="activeDetailPlugin" class="plugins-modal-backdrop" role="presentation" @click.self="closePluginDetail">
      <section class="panel plugins-modal plugin-detail-modal" role="dialog" aria-modal="true" aria-labelledby="plugin-detail-title">
        <div class="plugins-modal-heading"><h2 id="plugin-detail-title">{{ activeDetailPlugin.name }}</h2><button class="icon-control" type="button" @click="closePluginDetail">Close</button></div>
        <div v-for="row in pluginDetailRows" :key="row[0]" class="plugin-detail-row"><span class="muted">{{ row[0] }}</span><p>{{ row[1] }}</p></div>
        <p v-if="isPluginDetailLoading" class="muted">Loading plugin settings and diagnostics…</p>
        <p v-else-if="!pluginDetailRow" class="muted">The gateway did not return settings or diagnostics for this plugin.</p>
        <section v-if="pluginDetailRow?.servers.length" class="plugin-detail-section">
          <h3>Server diagnostics</h3>
          <div v-for="server in pluginDetailRow.servers" :key="server.name" class="plugin-server-row">
            <div class="plugin-card-title"><strong>{{ server.name }}</strong><span class="plugin-badge" :class="serverStateClass(server.state)">{{ serverStateLabel(server.state) }}</span></div>
            <p v-if="server.sentence" class="muted">{{ server.sentence }}</p>
          </div>
        </section>
        <section v-if="pluginDetailRow?.settings_schema?.length" class="plugin-detail-section">
          <h3>Settings</h3>
          <div v-for="field in pluginDetailRow.settings_schema" :key="field.key" class="plugin-setting-field">
            <div class="plugin-setting-heading"><strong>{{ field.label || field.key }}</strong><span v-if="field.type === 'secret'" class="plugin-badge" :class="field.has_value ? 'success' : 'warning'">{{ field.has_value ? "Secret set" : "Secret not set" }}</span></div>
            <p v-if="field.description" class="muted">{{ field.description }}</p>
            <p v-if="field.type === 'secret' && field.env" class="muted">Environment variable: {{ field.env }}</p>
            <select v-if="field.type === 'enum'" class="field" :value="pluginDetailEdits[field.key] ?? ''" :disabled="isPluginDetailSaving" @change="onSettingSelect(field.key,$event)">
              <option v-for="choice in fieldChoices(field)" :key="choice" :value="choice">{{ choice }}</option>
            </select>
            <label v-else-if="field.type === 'boolean'" class="plugin-toggle"><span>{{ pluginDetailEdits[field.key] === 'true' ? "On" : "Off" }}</span><input type="checkbox" :checked="pluginDetailEdits[field.key] === 'true'" :disabled="isPluginDetailSaving" @change="onSettingBoolean(field.key,$event)"></label>
            <textarea v-else-if="field.type === 'json'" class="field plugin-json-field" rows="5" :value="pluginDetailEdits[field.key] ?? ''" :disabled="isPluginDetailSaving" @input="onSettingInput(field.key,$event)"></textarea>
            <input v-else class="field" :type="field.type === 'secret' ? 'password' : field.type === 'number' ? 'number' : 'text'" :required="field.required" :placeholder="field.type === 'secret' ? (field.has_value ? 'Leave blank to keep current secret' : 'Enter secret') : ''" :value="pluginDetailEdits[field.key] ?? ''" :disabled="isPluginDetailSaving" @input="onSettingInput(field.key,$event)">
          </div>
          <div class="plugins-modal-actions"><button class="primary-button" type="button" :disabled="isPluginDetailSaving" @click="savePluginSettings">{{ isPluginDetailSaving ? "Saving…" : "Save settings" }}</button></div>
        </section>
        <div class="plugins-modal-actions"><button class="control" type="button" @click="closePluginDetail">Close</button></div>
      </section>
    </div>

    <div v-if="showCatalogDetail" class="plugins-modal-backdrop" role="presentation" @click.self="showCatalogDetail = null">
      <section class="panel plugins-modal" role="dialog" aria-modal="true" aria-labelledby="catalog-detail-title">
        <div class="plugins-modal-heading"><h2 id="catalog-detail-title">{{ showCatalogDetail.display_name }}</h2><button class="icon-control" type="button" @click="showCatalogDetail = null">Close</button></div>
        <div v-for="row in catalogDetailRows" :key="row[0]" class="plugin-detail-row"><span class="muted">{{ row[0] }}</span><p>{{ row[1] }}</p></div>
        <p v-if="showCatalogDetail.capabilities?.provides_tools.length" class="muted">Tools: {{ showCatalogDetail.capabilities.provides_tools.join(", ") }}</p>
        <p v-if="showCatalogDetail.capabilities?.provides_hooks.length" class="muted">Hooks: {{ showCatalogDetail.capabilities.provides_hooks.join(", ") }}</p>
        <p v-if="showCatalogDetail.capabilities?.provides_middleware.length" class="muted">Middleware: {{ showCatalogDetail.capabilities.provides_middleware.join(", ") }}</p>
        <p v-if="showCatalogDetail.capabilities?.requires_env.length" class="muted">Required environment: {{ showCatalogDetail.capabilities.requires_env.join(", ") }}</p>
        <a v-if="showCatalogDetail.docs_url" :href="showCatalogDetail.docs_url" target="_blank" rel="noopener noreferrer">Documentation</a>
      </section>
    </div>
  </section>
</template>

<style scoped>
.plugins-page{display:grid;gap:12px}.plugins-heading,.plugins-heading-actions,.plugins-modal-heading,.plugins-modal-actions,.plugin-card-title,.plugin-toggle,.plugin-auto-update,.plugin-summary-row,.plugin-setting-heading{display:flex;align-items:center;justify-content:space-between;gap:10px}.plugins-heading h1,.plugins-modal h2,.plugin-updates h2,.plugin-providers h2{margin:0}.plugins-heading p{margin:4px 0 0}.plugins-tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;border-radius:999px;background:var(--md-sys-color-surface-container-high)}.plugins-tabs button{border:0;border-radius:999px;padding:9px 12px;background:transparent;color:var(--md-sys-color-on-surface-variant);cursor:pointer}.plugins-tabs button.selected{background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container)}.plugins-content{display:grid;gap:10px}.plugin-updates,.plugin-providers{padding:14px;display:grid;gap:10px}.plugin-updates p,.plugin-providers p{margin:4px 0 0}.plugin-auto-update{border-top:1px solid var(--md-sys-color-outline-variant);padding-top:10px}.plugin-auto-update input,.plugin-toggle input{width:20px;height:20px;accent-color:var(--md-sys-color-primary)}.plugin-field{display:grid;gap:5px}.plugin-field>span{font-size:var(--md-sys-typescale-label-medium-font-size);color:var(--md-sys-color-on-surface-variant)}.plugins-filter-row{display:flex;gap:6px;overflow-x:auto}.filter-chip{border:1px solid var(--md-sys-color-outline-variant);border-radius:999px;padding:6px 12px;background:var(--md-sys-color-surface);color:var(--md-sys-color-on-surface-variant);white-space:nowrap;cursor:pointer}.filter-chip.selected{background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container);border-color:transparent}.plugins-list{display:grid;gap:9px}.plugin-card,.catalog-plugin-card{padding:14px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;cursor:pointer}.plugin-card-main,.catalog-plugin-main{min-width:0}.plugin-card-title{justify-content:flex-start;flex-wrap:wrap}.plugin-card-title strong{overflow-wrap:anywhere}.plugin-badge{display:inline-flex;align-items:center;border-radius:999px;padding:3px 8px;background:var(--md-sys-color-surface-container-high);font-size:var(--md-sys-typescale-label-small-font-size);white-space:nowrap}.plugin-badge.success{color:var(--hermes-status-success)}.plugin-badge.warning{color:var(--hermes-status-warning)}.plugin-badge.error{color:var(--hermes-status-error)}.plugin-badge.primary{color:var(--md-sys-color-primary)}.plugin-badge.neutral{color:var(--md-sys-color-on-surface-variant)}.plugin-subtitle,.plugin-description,.plugin-hint{margin:5px 0 0}.plugin-description{color:var(--md-sys-color-on-surface-variant)}.plugin-card-actions,.catalog-plugin-actions{display:flex;flex-direction:column;align-items:flex-end;gap:7px}.plugin-toggle{justify-content:flex-end;font-size:var(--md-sys-typescale-label-small-font-size);white-space:nowrap}.orphan-plugins{display:grid;gap:8px}.orphan-plugins h2{margin:8px 0 0;font-size:var(--md-sys-typescale-title-medium-font-size)}.orphan-plugin{padding:12px;cursor:pointer}.orphan-plugin p{margin:4px 0 0}.plugins-notice{padding:10px 12px;border-radius:var(--md-sys-shape-corner-medium);background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container)}.text-control{border:0;background:transparent;color:inherit;text-decoration:underline;cursor:pointer}.plugins-empty{padding:18px;display:grid;gap:10px}.plugins-empty h2,.plugins-empty p{margin:0}.plugins-modal-backdrop{position:fixed;inset:0;z-index:110;display:grid;place-items:center;padding:16px;background:rgb(0 0 0 / 48%)}.plugins-modal{width:min(100%,680px);max-height:min(92vh,900px);overflow:auto;padding:18px;display:grid;gap:12px}.plugins-modal h2{font-size:var(--md-sys-typescale-title-large-font-size)}.plugins-modal p{margin:0}.compact-modal{width:min(100%,440px)}.plugins-modal-actions{justify-content:flex-end;flex-wrap:wrap}.danger-control,.danger-button{color:var(--hermes-status-error)}.plugin-summary-row{justify-content:flex-start;border-top:1px solid var(--md-sys-color-outline-variant);padding:8px 0}.plugin-summary-main{flex:1;min-width:0}.plugin-summary-main p{margin:3px 0 0}.plugin-skipped{display:grid;gap:8px}.plugin-skipped h3{margin:8px 0 0}.plugin-skipped p{margin:3px 0 0}.plugin-detail-modal{width:min(100%,760px)}.plugin-detail-row{display:grid;gap:3px;border-bottom:1px solid var(--md-sys-color-outline-variant);padding-bottom:8px}.plugin-detail-row p{overflow-wrap:anywhere}.plugin-detail-section{display:grid;gap:10px}.plugin-detail-section h3{margin:0}.plugin-server-row,.plugin-setting-field{display:grid;gap:7px;padding:10px;border:1px solid var(--md-sys-color-outline-variant);border-radius:var(--md-sys-shape-corner-medium)}.plugin-server-row p,.plugin-setting-field p{margin:0}.plugin-setting-heading{justify-content:flex-start;flex-wrap:wrap}.plugin-json-field{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px}.plugins-modal a{color:var(--md-sys-color-primary)}@media(max-width:680px){.plugins-heading{align-items:stretch;flex-direction:column}.plugins-heading-actions button{flex:1}.plugin-card,.catalog-plugin-card{grid-template-columns:1fr}.plugin-card-actions,.catalog-plugin-actions{align-items:flex-start;flex-direction:row;flex-wrap:wrap}.plugin-auto-update{align-items:flex-start}.plugin-summary-row{align-items:flex-start;flex-wrap:wrap}.plugins-modal-actions{justify-content:flex-end}}
</style>
