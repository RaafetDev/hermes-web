<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { AccountConnectorAccount, AccountConnectorCatalogEntry, AccountConnectorItem, AccountConnectorTool, ConnectorPolicy, ConnectionOperationSnapshot, ConnectionOperationTarget } from "@hermes-web/shared/types";
import { AccountConnectorsService } from "../../services/connectors/accountConnectorsService";
import { connectorPolicyAllows, connectorToolAllowed, safeConnectorUrl } from "./accountConnectorsModel";

const props = defineProps<{ service: AccountConnectorsService }>();
const catalog = ref<AccountConnectorCatalogEntry[]>([]);
const connectorStates = ref<AccountConnectorItem[]>([]);
const accounts = ref<AccountConnectorAccount[]>([]);
const policy = ref<ConnectorPolicy | null>(null);
const tools = ref<Record<string, AccountConnectorTool[]>>({});
const toolsLoading = ref<string[]>([]);
const loading = ref(true), busy = ref(false), error = ref(""), notice = ref("");
const unavailable = ref(false);
const operation = ref<ConnectionOperationSnapshot | null>(null);
const operationBusy = ref(false);
const envDrafts = ref<Record<string, Record<string, string>>>({});
const envErrors = ref<Record<string, string>>({});
const pendingRemoval = ref<AccountConnectorAccount | null>(null);
const filter = ref("");
const browserPending = ref(false);
let generation = 0;
let pollTimer: number | null = null;

const filteredCatalog = computed(() => catalog.value.filter(item => {
  const query = filter.value.trim().toLowerCase();
  return !query || item.name.toLowerCase().includes(query) || item.slug.toLowerCase().includes(query) || item.description.toLowerCase().includes(query);
}));
const activeOperationTargets = computed(() => operation.value?.targets ?? []);
function connectorState(slug: string): AccountConnectorItem | null { return connectorStates.value.find(item => item.connector === slug) ?? null; }
function displayStatus(item: AccountConnectorItem | null): string { return item?.connection_status || item?.status || "Not connected"; }
function isInheritedLocked(slug: string): boolean {
  return policy.value?.inherited.some(layer => !connectorPolicyAllows(layer, slug)) ?? false;
}
function connectorEnabled(slug: string): boolean {
  const current = connectorState(slug);
  return policy.value ? connectorPolicyAllows(policy.value, slug) : current?.enabled ?? true;
}
function canEditPolicy(slug: string): boolean {
  return !!policy.value?.member && !busy.value && !isInheritedLocked(slug);
}
function isToolLocked(slug: string, tool: AccountConnectorTool): boolean {
  return policy.value?.inherited.some(layer => !connectorToolAllowed(layer, slug, tool)) ?? false;
}
function toolEnabled(slug: string, tool: AccountConnectorTool): boolean {
  const member = policy.value?.member;
  return !!member && connectorPolicyAllows(member, slug) && !member.tools[slug]?.includes(tool.slug)
    && !member.disabled_tags.some(tag => tool.hints.includes(tag))
    && (member.enabled_tags.length === 0 || member.enabled_tags.some(tag => tool.hints.includes(tag)));
}
function operationStateLabel(target: ConnectionOperationTarget): string {
  return ({ pending: "Waiting", initiated: "Authorization started", connected: "Connected", skipped: "Skipped", failed: "Failed", expired: "Expired", unavailable: "Unavailable", not_connected: "Not connected", unknown: "Unknown" } as Record<string, string>)[target.state] ?? target.state;
}
async function load(): Promise<void> {
  const owner = ++generation;
  loading.value = true; error.value = ""; unavailable.value = false;
  try {
    const [listResult, catalogResult, accountsResult, policyResult] = await Promise.allSettled([
      props.service.list(), props.service.catalog(), props.service.accounts(), props.service.policy()
    ]);
    if (owner !== generation) return;
    if (listResult.status === "rejected") {
      const message = listResult.reason instanceof Error ? listResult.reason.message : "Connector list failed.";
      if (message.toLowerCase().includes("not available")) unavailable.value = true;
      throw new Error(message);
    }
    connectorStates.value = listResult.value.connectors;
    if (catalogResult.status === "fulfilled") catalog.value = catalogResult.value;
    else error.value = catalogResult.reason instanceof Error ? catalogResult.reason.message : "Connector catalog unavailable.";
    if (accountsResult.status === "fulfilled") accounts.value = accountsResult.value;
    else error.value ||= accountsResult.reason instanceof Error ? accountsResult.reason.message : "Account list unavailable.";
    if (policyResult.status === "fulfilled") policy.value = policyResult.value;
    else error.value ||= policyResult.reason instanceof Error ? policyResult.reason.message : "Connector policy unavailable.";
  } catch (cause) {
    if (owner === generation) error.value = cause instanceof Error ? cause.message : "Could not load account connectors.";
  } finally { if (owner === generation) loading.value = false; }
}
async function connect(slug: string): Promise<void> {
  if (busy.value || operation.value) return;
  busy.value = true; error.value = "";
  try {
    const current = connectorState(slug);
    operation.value = await props.service.connect([slug], current?.connected === true);
    notice.value = current?.connected ? `Reconnect started for ${slug}.` : `Connection started for ${slug}.`;
    if (operation.value.settled) { operation.value = null; await load(); }
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not start connector authorization."; }
  finally { busy.value = false; }
}
async function removeAccount(): Promise<void> {
  const account = pendingRemoval.value;
  if (!account || busy.value) return;
  pendingRemoval.value = null; busy.value = true; error.value = "";
  try { await props.service.remove(account.connection_id); notice.value = `Disconnected ${account.label}.`; await load(); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not remove connected account."; }
  finally { busy.value = false; }
}
async function setEnabled(slug: string, enabled: boolean): Promise<void> {
  const member = policy.value?.member;
  if (!member || !canEditPolicy(slug)) return;
  busy.value = true; error.value = "";
  try { policy.value = await props.service.setConnectorEnabled(slug, enabled, member.revision); notice.value = `${slug} policy updated.`; }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not update connector policy."; }
  finally { busy.value = false; }
}
async function loadTools(slug: string): Promise<void> {
  if (toolsLoading.value.includes(slug)) return;
  toolsLoading.value = [...toolsLoading.value, slug];
  try { tools.value = { ...tools.value, [slug]: await props.service.tools(slug) }; }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not load connector tools."; }
  finally { toolsLoading.value = toolsLoading.value.filter(item => item !== slug); }
}
async function toggleTool(slug: string, tool: AccountConnectorTool, enabled: boolean): Promise<void> {
  const member = policy.value?.member;
  if (!member || !canEditPolicy(slug) || isToolLocked(slug, tool)) return;
  const disabled = new Set(member.tools[slug] ?? []);
  if (enabled) disabled.delete(tool.slug); else disabled.add(tool.slug);
  busy.value = true; error.value = "";
  try { policy.value = await props.service.setDisabledTools(slug, [...disabled], member.revision); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not update tool policy."; }
  finally { busy.value = false; }
}
function targetEnv(target: ConnectionOperationTarget): Record<string, string> {
  return envDrafts.value[target.name] ?? {};
}
function setTargetEnv(target: string, key: string, value: string): void {
  envDrafts.value = { ...envDrafts.value, [target]: { ...(envDrafts.value[target] ?? {}), [key]: value } };
  delete envErrors.value[key];
}
async function respondTarget(target: ConnectionOperationTarget, approved: boolean): Promise<void> {
  const current = operation.value;
  if (!current || operationBusy.value) return;
  const values = targetEnv(target);
  if (approved) {
    const missing = target.required_env.find(field => field.required && !(values[field.name] ?? field.default ?? "").trim());
    if (missing) { envErrors.value = { ...envErrors.value, [missing.name]: "This value is required." }; return; }
  }
  operationBusy.value = true; error.value = "";
  try {
    await props.service.respond(current.op_id, target.name, approved, values, target.required_env.map(field => field.name));
    notice.value = approved ? `Authorization details submitted for ${target.name}.` : `${target.name} skipped.`;
    await refreshOperation();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not submit connector response."; }
  finally { operationBusy.value = false; }
}
async function continueOperation(): Promise<void> {
  const current = operation.value; if (!current || operationBusy.value) return;
  operationBusy.value = true;
  try { await props.service.continueOperation(current.op_id); await refreshOperation(); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not continue connector setup."; }
  finally { operationBusy.value = false; }
}
async function refreshOperation(): Promise<void> {
  const current = operation.value; if (!current) return;
  try {
    const next = await props.service.operationStatus(current.op_id);
    if (operation.value?.op_id !== current.op_id || next.op_id !== current.op_id || next.seq <= current.seq) return;
    operation.value = next;
    if (next.settled) { operation.value = null; browserPending.value = false; await load(); }
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not refresh connector operation."; }
}
async function wakeAfterBrowser(): Promise<void> {
  const current = operation.value; if (!current) return;
  operationBusy.value = true;
  try { await props.service.wakeOperation(current.op_id); browserPending.value = false; await refreshOperation(); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not resume connector authorization."; }
  finally { operationBusy.value = false; }
}
function openAuthorization(target: ConnectionOperationTarget): void {
  const url = safeConnectorUrl(target.connect_url);
  if (!url) { error.value = "The gateway returned an invalid or non-HTTPS authorization URL."; return; }
  const opened = window.open(url, "_blank");
  if (!opened) { error.value = "The browser blocked the authorization window. Allow pop-ups and try again."; return; }
  opened.opener = null;
  browserPending.value = true;
}
function startPolling(): void {
  if (pollTimer !== null) window.clearInterval(pollTimer);
  pollTimer = window.setInterval(() => {
    if (operation.value && !operation.value.settled && !operationBusy.value) void refreshOperation();
  }, 3000);
}
watch(() => props.service, () => {
  generation++; catalog.value = []; connectorStates.value = []; accounts.value = []; policy.value = null;
  tools.value = {}; operation.value = null; browserPending.value = false; void load();
});
onMounted(() => { void load(); startPolling(); });
onUnmounted(() => { generation++; if (pollTimer !== null) window.clearInterval(pollTimer); });
</script>

<template>
<section class="account-connectors-view">
  <header class="account-connectors-heading"><div><h2>Account connectors</h2><p class="muted">Connect external services and manage account-wide tool access.</p></div><button class="control" :disabled="loading || busy" @click="load">Refresh</button></header>
  <p v-if="error" class="error" role="alert">{{ error }}</p><p v-if="notice" class="notice" role="status">{{ notice }}</p>
  <div v-if="loading" class="panel muted">Loading account connectors…</div>
  <div v-else-if="unavailable" class="panel"><h3>Account connectors unavailable</h3><p class="muted">This gateway or account does not expose hosted connectors.</p><button class="control" @click="load">Check again</button></div>
  <template v-else>
    <div class="account-connector-filter"><input v-model="filter" class="field-input" type="search" placeholder="Search connectors" /></div>
    <div class="account-connector-list">
      <article v-for="connector in filteredCatalog" :key="connector.slug" class="panel account-connector-card">
        <div class="account-connector-card-head"><div><h3>{{ connector.name }}</h3><p class="muted">{{ connector.description }}</p></div><span class="connector-category">{{ connector.category }}</span></div>
        <p class="connector-status">{{ displayStatus(connectorState(connector.slug)) }}</p>
        <div class="account-connector-actions">
          <button class="primary-button" :disabled="busy || !!operation" @click="connect(connector.slug)">{{ connectorState(connector.slug)?.connected ? "Reconnect" : "Connect" }}</button>
          <label class="connector-policy-toggle"><input type="checkbox" :checked="connectorEnabled(connector.slug)" :disabled="!canEditPolicy(connector.slug)" @change="setEnabled(connector.slug, ($event.target as HTMLInputElement).checked)" /> Enabled</label>
          <button class="control" :disabled="toolsLoading.includes(connector.slug)" @click="loadTools(connector.slug)">{{ toolsLoading.includes(connector.slug) ? "Loading tools…" : tools[connector.slug] ? "Refresh tools" : "View tools" }}</button>
        </div>
        <p v-if="isInheritedLocked(connector.slug) || !policy?.member" class="muted">Tool access is locked by inherited account policy or no member policy is available.</p>
        <div v-if="tools[connector.slug]" class="connector-tools">
          <div v-if="!tools[connector.slug]?.length" class="muted">No tools are exposed by this connector.</div>
          <label v-for="tool in tools[connector.slug]" :key="tool.slug" class="connector-tool">
            <input type="checkbox" :checked="toolEnabled(connector.slug, tool)" :disabled="!canEditPolicy(connector.slug) || !connectorEnabled(connector.slug) || isToolLocked(connector.slug, tool)" @change="toggleTool(connector.slug, tool, ($event.target as HTMLInputElement).checked)" />
            <span><strong>{{ tool.name }}</strong><small class="muted">{{ tool.description }}</small><small class="muted">{{ tool.facet }}<template v-if="tool.deprecated"> · Deprecated</template></small></span>
          </label>
        </div>
      </article>
      <p v-if="!filteredCatalog.length" class="panel muted">No connectors match your search.</p>
    </div>
    <section class="account-connector-accounts">
      <h3>Connected accounts</h3>
      <article v-for="account in accounts" :key="account.connection_id" class="panel connector-account">
        <div><strong>{{ account.label }}</strong><p class="muted">{{ catalog.find(item => item.slug === account.connector)?.name || account.connector }} · {{ account.status }}</p><p v-if="account.status_reason" class="muted">{{ account.status_reason }}</p><p v-if="account.alias" class="muted">{{ account.alias }}</p></div>
        <button class="control danger" :disabled="busy" @click="pendingRemoval = account">Disconnect</button>
      </article>
      <p v-if="!accounts.length" class="muted">No connected accounts.</p>
    </section>
  </template>

  <section v-if="operation" class="panel connector-operation">
    <header><div><h3>Connector authorization</h3><p class="muted">Operation {{ operation.op_id }} · sequence {{ operation.seq }}</p></div><button class="control" :disabled="operationBusy" @click="refreshOperation">Refresh status</button></header>
    <article v-for="target in activeOperationTargets" :key="target.name" class="connector-target">
      <div class="connector-target-head"><strong>{{ target.name }}</strong><span class="connector-target-state" :data-state="target.state">{{ operationStateLabel(target) }}</span></div>
      <p v-if="target.detail" class="muted">{{ target.detail }}</p><p v-if="target.instructions" class="muted">{{ target.instructions }}</p><p v-if="target.discovery_error" class="error">{{ target.discovery_error }}</p>
      <div v-if="target.required_env.length" class="connector-env-fields">
        <label v-for="field in target.required_env" :key="field.name" class="connector-env-field">
          <span>{{ field.prompt || field.name }}<small v-if="field.required">Required</small></span>
          <input class="field-input" :type="field.secret ? 'password' : 'text'" :value="targetEnv(target)[field.name] ?? field.default ?? ''" autocomplete="off" @input="setTargetEnv(target.name, field.name, ($event.target as HTMLInputElement).value)" />
          <small v-if="envErrors[field.name]" class="error">{{ envErrors[field.name] }}</small>
        </label>
      </div>
      <div class="account-connector-actions">
        <button v-if="safeConnectorUrl(target.connect_url)" class="control" :disabled="operationBusy" @click="openAuthorization(target)">Open authorization</button>
        <button class="primary-button" :disabled="operationBusy || !['pending','initiated','not_connected'].includes(target.state)" @click="respondTarget(target, true)">Submit / approve</button>
        <button class="control" :disabled="operationBusy || !['pending','initiated'].includes(target.state)" @click="respondTarget(target, false)">Skip</button>
      </div>
    </article>
    <div class="account-connector-actions"><button class="primary-button" :disabled="operationBusy" @click="continueOperation">Continue setup</button><button v-if="browserPending" class="control" :disabled="operationBusy" @click="wakeAfterBrowser">I returned from authorization</button></div>
  </section>

  <div v-if="pendingRemoval" class="connector-confirm panel" role="alertdialog" aria-label="Confirm account disconnection">
    <p>Disconnect “{{ pendingRemoval.label }}” from this account?</p>
    <div class="account-connector-actions"><button class="primary-button danger-button" :disabled="busy" @click="removeAccount">Confirm disconnect</button><button class="control" @click="pendingRemoval = null">Cancel</button></div>
  </div>
</section>
</template>

<style scoped>
.account-connectors-view{display:grid;gap:16px;min-width:0}.account-connectors-heading,.account-connector-card-head,.account-connector-actions,.connector-account,.connector-operation>header,.connector-target-head{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.account-connectors-heading,.account-connector-card-head,.connector-account,.connector-operation>header{justify-content:space-between}.account-connectors-heading h2,.account-connector-accounts h3{margin:0}.account-connectors-heading p{margin:5px 0 0}.account-connector-filter input{width:100%;max-width:480px}.account-connector-list{display:grid;gap:12px}.account-connector-card{display:grid;gap:10px}.account-connector-card h3{margin:0}.account-connector-card p{margin:4px 0 0}.connector-category,.connector-target-state{border-radius:999px;padding:4px 10px;background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container);font-size:.78rem}.connector-status{font-size:.9rem;color:var(--md-sys-color-on-surface-variant)}.connector-policy-toggle,.connector-tool{display:flex;align-items:flex-start;gap:8px}.connector-tools{display:grid;gap:9px;padding-top:10px;border-top:1px solid var(--md-sys-color-outline-variant)}.connector-tool span{display:grid;gap:2px}.connector-tool small{font-size:.78rem}.account-connector-accounts{display:grid;gap:10px}.account-connector-accounts h3{margin:0}.connector-account p{margin:4px 0 0}.danger{color:var(--md-sys-color-error)}.danger-button{background:var(--md-sys-color-error)!important;color:var(--md-sys-color-on-error)!important}.connector-operation{display:grid;gap:14px;border-color:var(--md-sys-color-primary)}.connector-operation h3{margin:0}.connector-operation header p{margin:4px 0 0}.connector-target{display:grid;gap:9px;padding-top:12px;border-top:1px solid var(--md-sys-color-outline-variant)}.connector-target-state[data-state="connected"]{background:var(--md-sys-color-tertiary-container);color:var(--md-sys-color-on-tertiary-container)}.connector-env-fields{display:grid;gap:9px}.connector-env-field{display:grid;gap:5px}.connector-env-field span{font-weight:600}.connector-env-field small{font-weight:400}.connector-confirm{position:sticky;bottom:12px;z-index:3;box-shadow:0 6px 24px #0002}@media(max-width:640px){.account-connector-card-head,.connector-account,.connector-operation>header{align-items:flex-start}.account-connector-actions>*{flex:1}}
</style>
