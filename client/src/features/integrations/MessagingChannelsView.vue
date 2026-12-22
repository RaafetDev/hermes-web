<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { MessagingEnvVarField, MessagingPlatform, MessagingPlatformUpdateResponse } from "@hermes-web/shared/types";
import { HermesMessagingService } from "../../services/messaging/messagingService";
import { messagingAppliedLive, messagingOptimisticState, messagingRestartPending, messagingRestartReason, validateMessagingEnvField } from "./messagingModel";

const props = defineProps<{ service: HermesMessagingService; refreshKey?: number }>();
const platforms = ref<MessagingPlatform[]>([]);
const available = ref<NonNullable<Awaited<ReturnType<HermesMessagingService["getPlatforms"]>>["available"]>>([]);
const envPath = ref("~/.hermes/.env");
const gatewayStartCommand = ref("hermes gateway start");
const loading = ref(false), restarting = ref(false);
const toggling = ref(""), testing = ref(""), installing = ref(""), removing = ref(""), saving = ref("");
const error = ref(""), notice = ref("");
const query = ref("");
const statusFilter = ref<"all" | "enabled" | "disabled">("all");
const configPlatformId = ref("");
const advancedVisible = ref(false);
const drafts = ref<Record<string, Record<string, string>>>({});
const fieldErrors = ref<Record<string, Record<string, string>>>({});
const restartPending = ref(new Set<string>());
const testResults = ref<Record<string, { ok: boolean; state: string; message: string }>>({});
const highlightedPlatform = ref("");
const restartNeeded = computed(() => restartPending.value.size > 0);
const filteredPlatforms = computed(() => platforms.value.filter(platform => {
  const matchesQuery = !query.value.trim() || platform.name.toLowerCase().includes(query.value.trim().toLowerCase()) || platform.id.toLowerCase().includes(query.value.trim().toLowerCase());
  const matchesStatus = statusFilter.value === "all" || (statusFilter.value === "enabled" ? platform.enabled : !platform.enabled);
  return matchesQuery && matchesStatus;
}));
function relayMode(platform: MessagingPlatform): "via" | "managed" | "shared" | "none" {
  if (platform.relay_exclusive) return "via";
  if (platform.disabled_by_relay) return "managed";
  if (platform.relay_fronted) return "shared";
  return "none";
}
function stateLabel(state?: string): string {
  return ({ connected: "Connected", connecting: "Connecting", pending_restart: "Restart to apply", gateway_stopped: "Gateway stopped", startup_failed: "Start failed", disconnected: "Disconnected", not_configured: "Needs setup", disabled: "Disabled", fatal: "Error" } as Record<string, string>)[state ?? ""] ?? state ?? "Unknown";
}
function appliedMessage(id: string, result: MessagingPlatformUpdateResponse, fallback: string): string {
  return messagingAppliedLive(result) ? `${id} updated live` : messagingRestartReason(result, fallback);
}
let loadingRequest = false;
let pendingLoad = false;
let alive = true;

async function load(): Promise<void> {
  if (loadingRequest) {
    pendingLoad = true;
    return;
  }
  loadingRequest = true;
  loading.value = true;
  try {
    do {
      pendingLoad = false;
      error.value = "";
      const service = props.service;
      try {
        const result = await service.getPlatforms();
        if (alive && service === props.service) {
          platforms.value = result.platforms ?? [];
          available.value = result.available ?? [];
          envPath.value = result.env_path;
          gatewayStartCommand.value = result.gateway_start_command;
        }
      } catch (cause) {
        if (alive && service === props.service) {
          error.value = cause instanceof Error ? cause.message : "Could not load messaging channels.";
        }
      }
    } while (pendingLoad && alive);
  } finally {
    loadingRequest = false;
    if (alive) loading.value = false;
  }
}
async function toggle(platform: MessagingPlatform, enabled: boolean): Promise<void> {
  if (platform.relay_exclusive || platform.disabled_by_relay || toggling.value) return;
  toggling.value = platform.id; error.value = "";
  try {
    const result = await props.service.configurePlatform(platform.id, { enabled });
    platforms.value = platforms.value.map(item => item.id === platform.id ? { ...item, enabled, state: messagingOptimisticState(enabled, item.configured, result) } : item);
    restartPending.value = messagingRestartPending(restartPending.value, platform.id, result);
    notice.value = messagingAppliedLive(result) ? `${platform.id} updated live` : messagingRestartReason(result, `${platform.id} saved. Restart the gateway for changes to take effect.`);
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not update channel."; }
  finally { toggling.value = ""; }
}
function openConfig(platform: MessagingPlatform): void {
  configPlatformId.value = configPlatformId.value === platform.id ? "" : platform.id;
  advancedVisible.value = false;
  const draft: Record<string, string> = {};
  for (const field of platform.env_vars ?? []) draft[field.key] = "";
  drafts.value = { ...drafts.value, [platform.id]: draft };
  fieldErrors.value = { ...fieldErrors.value, [platform.id]: {} };
}
async function saveConfig(platform: MessagingPlatform): Promise<void> {
  const fields = platform.env_vars ?? [];
  const values = drafts.value[platform.id] ?? {};
  const errors: Record<string, string> = {};
  for (const field of fields) {
    const validation = validateMessagingEnvField(field, values[field.key] ?? "");
    if (validation) errors[field.key] = validation;
  }
  fieldErrors.value = { ...fieldErrors.value, [platform.id]: errors };
  if (Object.keys(errors).length) return;
  const env = Object.fromEntries(Object.entries(values).filter(([, value]) => value.trim().length > 0));
  saving.value = platform.id; error.value = "";
  try {
    const result = await props.service.configurePlatform(platform.id, { enabled: platform.enabled, env });
    restartPending.value = messagingRestartPending(restartPending.value, platform.id, result);
    notice.value = appliedMessage(platform.id, result, `${platform.id} configured. Restart the gateway for changes to take effect.`);
    configPlatformId.value = "";
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not save channel settings."; }
  finally { saving.value = ""; }
}
async function test(platform: MessagingPlatform): Promise<void> {
  testing.value = platform.id; error.value = "";
  try {
    const result = await props.service.testPlatform(platform.id);
    testResults.value = { ...testResults.value, [platform.id]: result };
    notice.value = result.message;
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Channel test failed."; }
  finally { testing.value = ""; }
}
async function disconnect(platform: MessagingPlatform): Promise<void> {
  if (!window.confirm(`Disconnect ${platform.name} and clear its configured credentials?`)) return;
  removing.value = platform.id; error.value = "";
  try {
    const keys = (platform.env_vars ?? []).map(field => field.key);
    const result = await props.service.disconnectPlatform(platform.id, keys);
    if (result.ok !== true) throw new Error("Gateway did not confirm platform disconnection.");
    restartPending.value = messagingRestartPending(restartPending.value, platform.id, result);
    notice.value = messagingAppliedLive(result) ? "Platform disconnected and credentials cleared live." : messagingRestartReason(result, "Platform disconnected and credentials cleared; restart the gateway.");
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Disconnect failed."; }
  finally { removing.value = ""; }
}
async function install(name: string): Promise<void> {
  if (installing.value) return;
  installing.value = name; error.value = "";
  try {
    const result = await props.service.installCatalogPlatform(name);
    if (!result.ok) {
      const command = result.install_command?.trim();
      throw new Error([result.error || "Install refused", command].filter(Boolean).join("\n"));
    }
    const warning = (result.warnings ?? []).filter(Boolean).join("; ");
    highlightedPlatform.value = result.platforms?.[0] ?? "";
    notice.value = warning ? `${name} installed. ${warning}` : `${name} installed.`;
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Catalog install failed."; }
  finally { installing.value = ""; }
}
async function restart(): Promise<void> {
  if (restarting.value) return;
  restarting.value = true; error.value = "";
  try {
    await props.service.restartGateway();
    restartPending.value = new Set();
    notice.value = "Gateway restart requested.";
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Gateway restart failed."; }
  finally { restarting.value = false; }
}
function setDraft(platformId: string, key: string, value: string): void {
  drafts.value = { ...drafts.value, [platformId]: { ...(drafts.value[platformId] ?? {}), [key]: value } };
}
function fieldsFor(platform: MessagingPlatform): MessagingEnvVarField[] {
  const fields = platform.env_vars ?? [];
  return advancedVisible.value ? fields : fields.filter(field => !field.advanced);
}
function docsUrl(platform: MessagingPlatform): string | null {
  try { const url = new URL(platform.docs_url ?? ""); return url.protocol === "https:" ? url.href : null; }
  catch { return null; }
}
watch(() => props.refreshKey, (value, previous) => {
  if (value !== previous) void load();
});
watch(() => props.service, () => {
  platforms.value = [];
  available.value = [];
  restartPending.value = new Set();
  testResults.value = {};
  configPlatformId.value = "";
  if (loadingRequest) pendingLoad = true;
  else void load();
});
onMounted(() => void load());
onUnmounted(() => {
  alive = false;
  pendingLoad = false;
});
</script>

<template>
<section class="messaging-view">
  <header class="messaging-heading"><div><h2>Messaging channels</h2><p class="muted">Configure platform adapters and gateway channel connections.</p></div><button class="control" :disabled="loading" @click="load">Refresh</button></header>
  <p v-if="error" class="error" role="alert" style="white-space:pre-wrap">{{ error }}</p><p v-if="notice" class="notice" role="status">{{ notice }}</p>
  <div v-if="restartNeeded" class="panel messaging-restart">
    <div><strong>Gateway restart required</strong><p class="muted">Some saved channel changes could not be applied live: {{ [...restartPending].join(", ") }}</p></div>
    <button class="primary-button" :disabled="restarting" @click="restart">{{ restarting ? "Restarting…" : "Restart gateway" }}</button>
  </div>
  <div v-if="platforms.length && !platforms.some(platform => platform.gateway_running)" class="panel messaging-offline">
    <strong>Gateway is not running.</strong><p class="muted">Configure channels, then start it with:</p><code>{{ gatewayStartCommand }}</code>
  </div>
  <div class="messaging-filter">
    <input v-model="query" class="field-input" type="search" placeholder="Search channels" />
    <select v-model="statusFilter" class="field-input"><option value="all">All statuses</option><option value="enabled">Enabled</option><option value="disabled">Disabled</option></select>
  </div>
  <p v-if="loading && !platforms.length" class="muted">Loading messaging platforms…</p>
  <div v-else class="messaging-platforms">
    <article v-for="platform in filteredPlatforms" :key="platform.id" class="panel messaging-card" :class="{ 'messaging-highlight': highlightedPlatform === platform.id }">
      <header class="messaging-card-head">
        <div><h3>{{ platform.name }}</h3><p v-if="platform.description" class="muted">{{ platform.description }}</p></div>
        <div class="messaging-state" :data-state="platform.state">{{ stateLabel(platform.state) }}</div>
      </header>
      <div v-if="relayMode(platform) !== 'none'" class="muted messaging-relay">
        {{ relayMode(platform) === 'via' ? 'Provided exclusively by Team Gateway relay' : relayMode(platform) === 'managed' ? 'Managed by Team Gateway relay; direct adapter toggle is disabled' : 'Also available through shared Team Gateway bot' }}
      </div>
      <p v-if="platform.error_message" class="error">{{ platform.error_message }}</p>
      <p v-if="platform.ingress_url" class="messaging-ingress"><strong>Ingress URL</strong><code>{{ platform.ingress_url }}</code></p>
      <p v-if="platform.home_channel" class="muted">Home channel: {{ platform.home_channel.name }} ({{ platform.home_channel.chat_id }})</p>
      <div class="messaging-actions">
        <label v-if="relayMode(platform) !== 'via'" class="messaging-toggle"><input type="checkbox" :checked="platform.enabled" :disabled="!!toggling || platform.disabled_by_relay" @change="toggle(platform, ($event.target as HTMLInputElement).checked)" /> Enabled</label>
        <span v-else class="muted">Relay managed</span>
        <button class="control" :disabled="!!testing || !!removing" @click="test(platform)">{{ testing === platform.id ? "Testing…" : "Test" }}</button>
        <button v-if="relayMode(platform) !== 'via'" class="control" :disabled="!!saving || !!removing" @click="openConfig(platform)">{{ configPlatformId === platform.id ? "Close settings" : "Configure" }}</button>
        <button class="control danger" :disabled="!!removing || !platform.configured" @click="disconnect(platform)">{{ removing === platform.id ? "Disconnecting…" : "Disconnect" }}</button>
        <a v-if="docsUrl(platform)" class="messaging-docs" :href="docsUrl(platform)!" target="_blank" rel="noopener noreferrer">Documentation</a>
      </div>
      <p v-if="testResults[platform.id]" class="messaging-test" :data-ok="testResults[platform.id]?.ok">{{ testResults[platform.id]?.message }}</p>
      <form v-if="configPlatformId === platform.id" class="messaging-config" @submit.prevent="saveConfig(platform)">
        <h4>Channel settings</h4>
        <label v-for="field in fieldsFor(platform)" :key="field.key" class="messaging-field">
          <span>{{ field.prompt || field.key }} <small v-if="field.required">Required</small></span>
          <input :value="drafts[platform.id]?.[field.key] ?? ''" @input="setDraft(platform.id, field.key, ($event.target as HTMLInputElement).value)" class="field-input" :type="field.is_password ? 'password' : 'text'" :placeholder="field.is_set ? 'Saved value hidden — leave blank to keep current' : field.description || ''" autocomplete="off" />
          <small v-if="field.help" class="muted">{{ field.help }}</small>
          <small v-if="field.expires_at" class="muted">Expires: {{ field.expires_at }}</small>
          <small v-if="fieldErrors[platform.id]?.[field.key]" class="error">{{ fieldErrors[platform.id]?.[field.key] }}</small>
        </label>
        <label v-if="(platform.env_vars ?? []).some(field => field.advanced)" class="messaging-advanced"><input v-model="advancedVisible" type="checkbox" /> Show advanced fields</label>
        <div class="messaging-actions"><button class="primary-button" :disabled="saving === platform.id">{{ saving === platform.id ? "Saving…" : "Save settings" }}</button><button class="control" type="button" @click="configPlatformId = ''">Cancel</button></div>
      </form>
    </article>
    <p v-if="!filteredPlatforms.length && !loading" class="panel muted">No channels match this filter.</p>
  </div>
  <section v-if="available.length" class="messaging-catalog">
    <h3>Available integrations</h3>
    <article v-for="item in available" :key="item.name" class="panel messaging-catalog-card">
      <div><div class="messaging-catalog-title"><strong>{{ item.title }}</strong><span v-if="item.badge" class="messaging-badge">{{ item.badge }}</span></div><p class="muted">{{ item.summary }}</p><p v-if="item.blocked_reason" class="error">{{ item.blocked_reason }}</p><p v-if="item.disclosure" class="muted">{{ item.disclosure }}</p></div>
      <button class="primary-button" :disabled="!!installing || !!item.blocked" @click="install(item.name)">{{ installing === item.name ? "Installing…" : item.blocked ? "Unavailable" : "Install" }}</button>
    </article>
  </section>
  <footer class="panel messaging-admin"><strong>Configuration location</strong><p class="muted">Credentials are stored in {{ envPath }} on the Hermes host.</p></footer>
</section>
</template>

<style scoped>
.messaging-view{display:grid;gap:16px;min-width:0}.messaging-heading,.messaging-actions,.messaging-filter,.messaging-card-head,.messaging-restart,.messaging-catalog-card,.messaging-catalog-title{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.messaging-heading,.messaging-card-head,.messaging-restart,.messaging-catalog-card{justify-content:space-between}.messaging-heading h2,.messaging-catalog h3{margin:0}.messaging-heading p{margin:5px 0 0}.messaging-restart p,.messaging-offline p,.messaging-admin p{margin:5px 0 0}.messaging-restart code,.messaging-offline code,.messaging-ingress code{display:block;overflow-wrap:anywhere;padding:8px;border-radius:8px;background:var(--md-sys-color-surface-container)}.messaging-filter>*{min-width:0;flex:1}.messaging-filter select{max-width:180px}.messaging-platforms,.messaging-catalog{display:grid;gap:12px}.messaging-card{display:grid;gap:12px}.messaging-card h3{margin:0}.messaging-card-head p{margin:4px 0 0}.messaging-state,.messaging-badge{border-radius:999px;padding:4px 10px;font-size:.78rem;background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container)}.messaging-state[data-state="connected"]{background:var(--md-sys-color-tertiary-container);color:var(--md-sys-color-on-tertiary-container)}.messaging-state[data-state="fatal"],.messaging-state[data-state="startup_failed"]{background:var(--md-sys-color-error-container);color:var(--md-sys-color-on-error-container)}.messaging-relay,.messaging-test,.messaging-ingress{font-size:.88rem}.messaging-ingress{display:grid;gap:6px}.messaging-toggle,.messaging-advanced{display:flex;align-items:center;gap:7px}.messaging-docs{color:var(--md-sys-color-primary)}.messaging-config{display:grid;gap:12px;padding-top:12px;border-top:1px solid var(--md-sys-color-outline-variant)}.messaging-config h4{margin:0}.messaging-field{display:grid;gap:5px}.messaging-field span{font-weight:600}.messaging-field small{font-weight:400}.messaging-field input{width:100%}.messaging-highlight{outline:2px solid var(--md-sys-color-primary)}.messaging-catalog{padding-top:8px}.messaging-catalog-card{align-items:flex-start}.messaging-catalog-card p{margin:5px 0}.messaging-admin{margin-top:4px}.danger{color:var(--md-sys-color-error)}@media(max-width:640px){.messaging-filter{display:grid}.messaging-filter select{max-width:none}.messaging-card-head{align-items:flex-start}.messaging-catalog-card{display:grid}}
</style>
