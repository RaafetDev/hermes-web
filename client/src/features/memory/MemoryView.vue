<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type {
  LearningGraphNode,
  LearningGraphResponse,
  MemoryProviderConfigResponse,
  MemoryProviderSetupResponse,
  MemoryProviderStatusRow,
  MemoryResponse
} from "@hermes-web/shared/types";
import { HermesMemoryService } from "../../services/memory/memoryService";

const props = defineProps<{ service: HermesMemoryService }>();
const memory = ref<MemoryResponse | null>(null);
const graph = ref<LearningGraphResponse | null>(null);
const loading = ref(true);
const error = ref("");
const notice = ref("");
const resetTarget = ref<"memory" | "user" | "all" | null>(null);
const resetting = ref(false);
const selectedProvider = ref("");
const providerConfig = ref<MemoryProviderConfigResponse | null>(null);
const providerStatus = ref<MemoryProviderStatusRow | null>(null);
const providerLoading = ref(false);
const providerError = ref("");
const edits = ref<Record<string, string>>({});
const saving = ref(false);
const runningSetup = ref(false);
const setupResult = ref<MemoryProviderSetupResponse | null>(null);

const skillNodes = computed(() => (graph.value?.nodes ?? []).filter(node => node.kind === "skill"));
const memoryNodes = computed(() => (graph.value?.nodes ?? []).filter(node => node.kind === "memory"));
const recentNodes = computed(() => (graph.value?.nodes ?? [])
  .filter(node => node.timestamp !== null || node.kind === "skill")
  .slice()
  .sort((a, b) => (b.timestamp ?? 0) - (a.timestamp ?? 0))
  .slice(0, 8));

function formatBytes(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value < 0) return "?";
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = value / 1024, index = 0;
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index++; }
  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[index]}`;
}

function statusLabel(status: string): string {
  if (status === "ready") return "Ready";
  if (status === "needs_config") return "Needs config";
  if (status === "unavailable") return "Unavailable";
  if (status === "missing") return "Missing";
  return status.replaceAll("_", " ");
}

function statusTone(status: string): string {
  if (status === "ready") return "success";
  if (status === "needs_config" || status === "missing") return "warning";
  if (status === "unavailable") return "error";
  return "neutral";
}

function eventDate(node: LearningGraphNode): string {
  if (node.timestamp == null) return node.kind === "skill" ? "Skill" : "";
  const date = new Date(node.timestamp * 1000);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = "";
  const [memoryResult, graphResult] = await Promise.allSettled([
    props.service.getMemory(),
    props.service.getLearningGraph()
  ]);
  if (memoryResult.status === "fulfilled") memory.value = memoryResult.value;
  else error.value = memoryResult.reason instanceof Error ? memoryResult.reason.message : "Could not load memory settings";
  if (graphResult.status === "fulfilled") graph.value = graphResult.value;
  loading.value = false;
}

async function openProvider(provider: MemoryProviderStatusRow): Promise<void> {
  selectedProvider.value = provider.name;
  providerConfig.value = null;
  providerStatus.value = provider;
  providerError.value = "";
  edits.value = {};
  setupResult.value = null;
  providerLoading.value = true;
  try {
    const [statusResult, config] = await Promise.all([
      props.service.getMemory().catch(() => null),
      props.service.getProviderConfig(provider.name)
    ]);
    if (selectedProvider.value !== provider.name) return;
    providerStatus.value = statusResult?.providers.find(row => row.name === provider.name) ?? provider;
    providerConfig.value = config;
    edits.value = Object.fromEntries(config.fields.filter(field => field.kind !== "secret").map(field => [field.key, field.value]));
  } catch (cause) {
    providerError.value = cause instanceof Error ? cause.message : "Could not load provider configuration";
  } finally {
    providerLoading.value = false;
  }
}

function closeProvider(): void {
  selectedProvider.value = "";
  providerConfig.value = null;
  providerStatus.value = null;
  edits.value = {};
  setupResult.value = null;
  providerError.value = "";
}

function setField(key: string, value: string): void {
  edits.value = { ...edits.value, [key]: value };
}

async function saveProvider(): Promise<void> {
  const config = providerConfig.value;
  if (!config || saving.value) return;
  const values = Object.fromEntries(config.fields.map(field => [
    field.key,
    field.kind === "secret" ? (edits.value[field.key] ?? "") : (edits.value[field.key] ?? field.value)
  ]));
  saving.value = true;
  providerError.value = "";
  try {
    await props.service.updateProviderConfig(config.name, { values });
    edits.value = Object.fromEntries(Object.entries(edits.value).filter(([key]) =>
      !config.fields.some(field => field.key === key && field.kind === "secret")
    ));
    notice.value = "Memory provider settings saved";
    try {
      const latest = await props.service.getMemory();
      memory.value = latest;
      providerStatus.value = latest.providers.find(row => row.name === config.name) ?? providerStatus.value;
    } catch {
      // The write succeeded; status refresh is best-effort, like the upstream view model.
    }
  } catch (cause) {
    providerError.value = cause instanceof Error ? cause.message : "Failed to save provider settings";
  } finally {
    saving.value = false;
  }
}

async function runSetup(): Promise<void> {
  const config = providerConfig.value;
  if (!config || runningSetup.value) return;
  runningSetup.value = true;
  providerError.value = "";
  try {
    setupResult.value = await props.service.setupProvider(config.name, { values: {} });
    notice.value = setupResult.value.ok ? "Provider setup completed" : "Setup finished with failures";
    try {
      const latest = await props.service.getMemory();
      memory.value = latest;
      providerStatus.value = latest.providers.find(row => row.name === config.name) ?? providerStatus.value;
    } catch {
      // The setup request succeeded; status refresh is best-effort.
    }
  } catch (cause) {
    providerError.value = cause instanceof Error ? cause.message : "Provider setup failed";
  } finally {
    runningSetup.value = false;
  }
}

async function confirmReset(): Promise<void> {
  const target = resetTarget.value;
  if (!target || resetting.value) return;
  resetting.value = true;
  error.value = "";
  notice.value = "";
  try {
    const result = await props.service.resetMemory({ target });
    notice.value = result.ok
      ? `Memory reset completed (${target})`
      : `Memory reset request completed for ${target}`;
    resetTarget.value = null;
    closeProvider();
    await load(true);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Memory reset failed";
  } finally {
    resetting.value = false;
  }
}

onMounted(() => { void load(); });
</script>

<template>
  <section class="memory-page">
    <header class="memory-heading">
      <div><h1>Memory</h1><p class="muted">Active memory provider, built-in files and self-improvement activity</p></div>
      <button class="control" type="button" :disabled="loading" @click="load()">Refresh</button>
    </header>

    <p v-if="notice" class="memory-notice" role="status">{{ notice }}</p>
    <div v-if="error" class="panel memory-error" role="alert">{{ error }}</div>
    <div v-if="loading && !memory" class="panel memory-state">Loading memory providers…</div>

    <template v-else-if="memory">
      <div class="panel memory-overview">
        <div class="memory-active">
          <div><span class="muted">Active provider</span><strong>{{ memory.active || "Built-in memory" }}</strong></div>
          <span class="memory-badge" :data-tone="memory.active ? 'success' : 'info'">{{ memory.active ? "External provider" : "Built-in" }}</span>
        </div>
        <div v-if="memory.builtin_files" class="memory-file-sizes">
          <span>MEMORY.md <strong>{{ formatBytes(memory.builtin_files.memory) }}</strong></span>
          <span>USER.md <strong>{{ formatBytes(memory.builtin_files.user) }}</strong></span>
        </div>
        <div class="memory-reset-actions">
          <button class="control" type="button" :disabled="resetting" @click="resetTarget = 'memory'">Reset memory</button>
          <button class="control" type="button" :disabled="resetting" @click="resetTarget = 'user'">Reset user</button>
          <button class="control" type="button" :disabled="resetting" @click="resetTarget = 'all'">Reset all</button>
        </div>
      </div>

      <section class="memory-section">
        <h2>Memory providers</h2>
        <div v-if="!memory.providers.length" class="panel memory-state"><p>No memory providers are reported by the server.</p></div>
        <button v-for="provider in memory.providers" :key="provider.name" class="panel memory-provider-row" type="button" @click="openProvider(provider)">
          <span class="memory-provider-main">
            <strong>{{ provider.name }}</strong>
            <small class="muted">{{ provider.description }}</small>
          </span>
          <span class="memory-provider-tags">
            <span v-if="provider.name === memory.active" class="memory-badge" data-tone="success">Active</span>
            <span class="memory-badge" :data-tone="statusTone(provider.status)">{{ statusLabel(provider.status) }}</span>
          </span>
        </button>
      </section>

      <section class="memory-section">
        <h2>Self-improvement</h2>
        <div class="panel memory-learning">
          <p class="muted">Learning graph activity reported by the server</p>
          <div v-if="!graph || !graph.nodes.length" class="memory-state muted">No learning activity found.</div>
          <template v-else>
            <div class="memory-stats">
              <div><strong>{{ skillNodes.length }}</strong><span class="muted">Learned skills</span></div>
              <div><strong>{{ memoryNodes.length }}</strong><span class="muted">Memories / facts</span></div>
            </div>
            <h3>Recent events</h3>
            <article v-for="node in recentNodes" :key="node.id" class="memory-event">
              <span class="memory-event-icon">{{ node.kind === "skill" ? "🛠" : "🧠" }}</span>
              <div class="memory-event-body">
                <strong>{{ node.label }}</strong>
                <small class="muted">[{{ node.category || node.kind }}]{{ node.createdBy ? " · by " + node.createdBy : "" }} · {{ eventDate(node) }}</small>
              </div>
              <span v-if="node.useCount > 0" class="memory-badge" data-tone="info">{{ node.useCount }} uses</span>
            </article>
          </template>
        </div>
      </section>
    </template>

    <div v-if="selectedProvider" class="memory-modal-backdrop" @click.self="closeProvider">
      <section class="memory-provider-dialog panel" role="dialog" aria-modal="true" :aria-label="selectedProvider + ' configuration'">
        <header class="memory-dialog-heading">
          <div><h2>{{ providerConfig?.label || selectedProvider }}</h2><p class="muted">Provider configuration</p></div>
          <button class="control" type="button" @click="closeProvider">Close</button>
        </header>
        <div v-if="providerLoading" class="memory-state">Loading provider configuration…</div>
        <div v-else-if="providerError && !providerConfig" class="memory-error" role="alert">{{ providerError }}</div>
        <template v-else-if="providerConfig">
          <div class="memory-provider-status">
            <span class="memory-badge" :data-tone="statusTone(providerStatus?.status || '')">{{ statusLabel(providerStatus?.status || 'unknown') }}</span>
            <a v-if="providerConfig.docs_url" :href="providerConfig.docs_url" target="_blank" rel="noreferrer">Provider documentation</a>
          </div>
          <div v-if="providerConfig.setup" class="memory-setup-summary muted">
            <span v-if="providerConfig.setup.pip_dependencies.length">Python dependencies: {{ providerConfig.setup.pip_dependencies.join(", ") }}</span>
            <span v-if="providerConfig.setup.required_env.length">Required environment: {{ providerConfig.setup.required_env.join(", ") }}</span>
          </div>
          <div class="memory-fields">
            <label v-for="field in providerConfig.fields" :key="field.key" class="memory-field">
              <span class="memory-field-title">{{ field.label || field.key }}
                <small v-if="field.kind === 'secret'" class="memory-badge" :data-tone="field.is_set ? 'success' : 'warning'">{{ field.is_set ? "Secret set" : "Not set" }}</small>
              </span>
              <small v-if="field.description" class="muted">{{ field.description }}</small>
              <select v-if="field.kind === 'select'" class="field-input" :value="edits[field.key] ?? field.value" :disabled="saving" @change="setField(field.key, ($event.target as HTMLSelectElement).value)">
                <option v-if="!field.options.length" :value="edits[field.key] ?? field.value">{{ edits[field.key] ?? field.value }}</option>
                <option v-for="option in field.options" :key="option.value" :value="option.value">{{ option.label || option.value }}</option>
              </select>
              <input v-else-if="field.kind === 'bool'" class="memory-checkbox" type="checkbox" :checked="(edits[field.key] ?? field.value) === 'true'" :disabled="saving" @change="setField(field.key, ($event.target as HTMLInputElement).checked ? 'true' : 'false')" />
              <input v-else class="field-input" :type="field.kind === 'secret' ? 'password' : field.kind === 'number' ? 'number' : 'text'" :autocomplete="field.kind === 'secret' ? 'new-password' : 'off'" :placeholder="field.kind === 'secret' ? (field.is_set ? 'Leave blank to keep existing secret' : field.placeholder) : field.placeholder" :value="edits[field.key] ?? ''" :disabled="saving" @input="setField(field.key, ($event.target as HTMLInputElement).value)" />
              <small v-if="field.info" class="muted">{{ field.info }}</small>
            </label>
          </div>
          <div v-if="providerError" class="memory-error" role="alert">{{ providerError }}</div>
          <div class="memory-provider-actions">
            <button class="primary-button" type="button" :disabled="saving" @click="saveProvider">{{ saving ? "Saving…" : "Save settings" }}</button>
            <button class="control" type="button" :disabled="runningSetup" @click="runSetup">{{ runningSetup ? "Running setup…" : "Run setup" }}</button>
          </div>
          <section v-if="setupResult" class="memory-setup-results">
            <h3>{{ setupResult.ok ? "Setup completed" : "Setup finished with failures" }}</h3>
            <article v-for="(result, index) in setupResult.results" :key="index" class="memory-setup-step">
              <strong>{{ result.name || result.kind }}</strong>
              <span class="memory-badge" :data-tone="result.status === 'failed' ? 'error' : 'success'">{{ result.status }}</span>
              <code v-if="result.command">{{ result.command }}</code>
              <pre v-if="result.stdout">{{ result.stdout }}</pre>
              <pre v-if="result.stderr" class="memory-error">{{ result.stderr }}</pre>
            </article>
          </section>
        </template>
      </section>
    </div>

    <div v-if="resetTarget" class="memory-modal-backdrop" @click.self="resetTarget = null">
      <section class="panel memory-confirm-dialog" role="dialog" aria-modal="true">
        <h2>Reset {{ resetTarget }} memory?</h2>
        <p class="muted">This sends the selected reset target to the Hermes dashboard. The operation cannot be undone from this screen.</p>
        <div class="memory-provider-actions">
          <button class="control" type="button" :disabled="resetting" @click="resetTarget = null">Cancel</button>
          <button class="primary-button" type="button" :disabled="resetting" @click="confirmReset">{{ resetting ? "Resetting…" : "Confirm reset" }}</button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.memory-page { display: grid; gap: 16px; }
.memory-heading, .memory-active, .memory-dialog-heading, .memory-provider-row, .memory-provider-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.memory-heading h1 { margin: 0 0 6px; }
.memory-heading p { margin: 0; }
.memory-overview, .memory-learning, .memory-section { display: grid; gap: 12px; }
.memory-active strong { display: block; margin-top: 4px; font-size: 18px; }
.memory-file-sizes { display: flex; flex-wrap: wrap; gap: 16px; padding: 10px 0; border-top: 1px solid var(--md-sys-color-outline-variant); border-bottom: 1px solid var(--md-sys-color-outline-variant); }
.memory-file-sizes span { display: flex; gap: 6px; color: var(--md-sys-color-on-surface-variant); }
.memory-reset-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.memory-section h2 { margin: 0; font-size: var(--md-sys-typescale-title-medium-font-size); }
.memory-provider-row { width: 100%; text-align: start; cursor: pointer; }
.memory-provider-main { display: grid; gap: 4px; min-width: 0; }
.memory-provider-main small { overflow-wrap: anywhere; }
.memory-provider-tags { display: flex; flex-wrap: wrap; gap: 6px; }
.memory-badge { display: inline-flex; flex: 0 0 auto; padding: 4px 9px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: 11px; text-transform: capitalize; }
.memory-badge[data-tone="success"] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.memory-badge[data-tone="warning"] { background: var(--md-sys-color-tertiary-container); color: var(--md-sys-color-on-tertiary-container); }
.memory-badge[data-tone="error"] { background: var(--md-sys-color-error-container); color: var(--md-sys-color-on-error-container); }
.memory-badge[data-tone="info"] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.memory-stats { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 10px; }
.memory-stats > div { display: grid; gap: 4px; padding: 12px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); }
.memory-stats strong { font-size: 22px; }
.memory-stats span { font-size: 12px; }
.memory-learning h3 { margin: 8px 0 0; font-size: 14px; }
.memory-event { display: flex; align-items: center; gap: 8px; padding: 9px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); }
.memory-event-icon { font-size: 17px; }
.memory-event-body { display: grid; flex: 1; min-width: 0; gap: 3px; }
.memory-event-body strong { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.memory-event-body small { overflow-wrap: anywhere; font-size: 11px; }
.memory-state { padding: 20px; text-align: center; }
.memory-error { color: var(--hermes-status-error); }
.memory-notice { margin: 0; color: var(--hermes-status-success); }
.memory-modal-backdrop { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 18px; background: rgb(0 0 0 / 48%); }
.memory-provider-dialog, .memory-confirm-dialog { width: min(720px, 100%); max-height: 88vh; overflow: auto; display: grid; gap: 14px; }
.memory-confirm-dialog { width: min(440px,100%); }
.memory-dialog-heading h2 { margin: 0 0 4px; }
.memory-dialog-heading p { margin: 0; }
.memory-provider-status { display: flex; flex-wrap: wrap; align-items: center; gap: 10px; }
.memory-setup-summary { display: grid; gap: 4px; font-size: 12px; }
.memory-fields { display: grid; gap: 12px; }
.memory-field { display: grid; gap: 6px; }
.memory-field-title { display: flex; justify-content: space-between; align-items: center; gap: 8px; font-weight: 600; }
.memory-field-title small { font-weight: 400; }
.memory-checkbox { width: 20px; height: 20px; accent-color: var(--md-sys-color-primary); }
.memory-provider-actions { justify-content: flex-start; flex-wrap: wrap; }
.memory-setup-results { display: grid; gap: 10px; }
.memory-setup-results h3 { margin: 0; }
.memory-setup-step { display: grid; gap: 5px; padding: 10px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); }
.memory-setup-step code, .memory-setup-step pre { white-space: pre-wrap; overflow-wrap: anywhere; }
.memory-setup-step pre { max-height: 180px; overflow: auto; margin: 0; font-size: 11px; }
@media (max-width: 600px) { .memory-provider-row { align-items: flex-start; } .memory-provider-tags { flex-direction: column; align-items: flex-end; } .memory-event { align-items: flex-start; } }
</style>
