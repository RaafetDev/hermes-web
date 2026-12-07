<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { filterEnvVars, groupEnvVars, type EnvVarConfig, type EnvVarMap } from "@hermes-web/shared/types";
import { getCachedEnvVars, HermesKeysService, setCachedEnvVars } from "../../services/keys/keysService";

const props = defineProps<{ service: HermesKeysService }>();
const envVars = ref<EnvVarMap | null>(null);
const loading = ref(false);
const error = ref("");
const query = ref("");
const selectedCategory = ref("ALL");
const expanded = ref(new Set<string>());
const revealed = ref<Record<string, string>>({});
const editing = ref<string | null>(null);
const editedValue = ref("");
const editVisible = ref(false);
const showAdd = ref(false);
const newKey = ref("");
const newValue = ref("");
const addVisible = ref(false);
const adding = ref(false);
const deleting = ref<string | null>(null);
const deleteTarget = ref<string | null>(null);
const keysChanged = ref(false);
const restarting = ref(false);
const toast = ref("");
let alive = true;
let loadGeneration = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const groups = computed(() => groupEnvVars(envVars.value ?? {}));
const categories = computed(() => groups.value.map(group => group.name));
const visibleGroups = computed(() => filterEnvVars(groups.value, query.value, selectedCategory.value === "ALL" ? null : selectedCategory.value));
const totalCount = computed(() => Object.keys(envVars.value ?? {}).length);

function notify(message: string): void {
  toast.value = message;
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.value = ""; toastTimer = null; }, 3200);
}

async function load(force = false): Promise<void> {
  const generation = ++loadGeneration;
  const cached = force ? null : getCachedEnvVars(props.service);
  if (cached) {
    envVars.value = cached;
    loading.value = false;
    if (expanded.value.size === 0) expanded.value = new Set(groupEnvVars(cached).map(group => group.name));
  } else if (!envVars.value) loading.value = true;
  error.value = "";
  try {
    const result = await props.service.getEnvVars();
    if (!alive || generation !== loadGeneration) return;
    envVars.value = result;
    setCachedEnvVars(props.service, result);
    if (expanded.value.size === 0) expanded.value = new Set(groupEnvVars(result).map(group => group.name));
  } catch (cause) {
    if (!alive || generation !== loadGeneration) return;
    error.value = "Failed to load environment keys: " + (cause instanceof Error ? cause.message : "Unknown error");
  } finally {
    if (alive && generation === loadGeneration) loading.value = false;
  }
}

function toggleGroup(name: string): void {
  const next = new Set(expanded.value);
  if (next.has(name)) next.delete(name); else next.add(name);
  expanded.value = next;
}

async function reveal(key: string): Promise<void> {
  try {
    const result = await props.service.revealEnvVar(key);
    if (!alive) return;
    revealed.value = { ...revealed.value, [result.key]: result.value };
  } catch (cause) {
    notify("Could not reveal key: " + (cause instanceof Error ? cause.message : "Unknown error"));
  }
}

function hide(key: string): void {
  const next = { ...revealed.value };
  delete next[key];
  revealed.value = next;
}

function beginEdit(key: string): void {
  editing.value = key;
  editedValue.value = revealed.value[key] ?? "";
  editVisible.value = false;
}

async function saveEdit(key: string): Promise<void> {
  try {
    await props.service.updateEnvVar(key, editedValue.value);
    editing.value = null;
    editedValue.value = "";
    hide(key);
    keysChanged.value = true;
    notify("Key updated");
    await load(true);
  } catch (cause) {
    notify("Could not update key: " + (cause instanceof Error ? cause.message : "Unknown error"));
  }
}

async function add(): Promise<void> {
  const key = newKey.value.trim();
  const value = newValue.value.trim();
  if (!key || !value || adding.value) return;
  adding.value = true;
  try {
    await props.service.updateEnvVar(key, value);
    showAdd.value = false;
    newKey.value = "";
    newValue.value = "";
    keysChanged.value = true;
    notify("Key added");
    await load(true);
  } catch (cause) {
    notify("Could not add key: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    adding.value = false;
  }
}

async function confirmDelete(): Promise<void> {
  const key = deleteTarget.value;
  if (!key || deleting.value) return;
  deleting.value = key;
  deleteTarget.value = null;
  try {
    await props.service.deleteEnvVar(key);
    hide(key);
    keysChanged.value = true;
    notify("Key deleted");
    await load(true);
  } catch (cause) {
    notify("Could not delete key: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    deleting.value = null;
  }
}

async function restartGateway(): Promise<void> {
  if (restarting.value) return;
  restarting.value = true;
  try {
    await props.service.restartGateway();
    keysChanged.value = false;
    notify("Gateway restart initiated");
  } catch (cause) {
    notify("Could not restart gateway: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    restarting.value = false;
  }
}

async function copyValue(key: string): Promise<void> {
  const value = revealed.value[key];
  if (value === undefined) return;
  try {
    await navigator.clipboard.writeText(value);
    notify("Copied to clipboard");
  } catch {
    notify("Clipboard access was denied");
  }
}

function safeDocUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function masked(config: EnvVarConfig): string {
  return config.is_set ? "••••••••" : "Not configured";
}

watch(() => props.service, () => {
  envVars.value = null;
  revealed.value = {};
  expanded.value = new Set();
  keysChanged.value = false;
  void load();
});

onMounted(() => void load());
onUnmounted(() => {
  alive = false;
  loadGeneration++;
  if (toastTimer !== null) clearTimeout(toastTimer);
});
</script>

<template>
  <section class="keys-page">
    <header class="keys-heading">
      <div>
        <h1>Environment keys</h1>
        <p class="muted">Manage provider credentials and agent environment settings for the active profile.</p>
      </div>
      <button class="primary-button" type="button" @click="showAdd = true">＋ Add key</button>
    </header>

    <div v-if="keysChanged" class="panel keys-restart">
      <div>
        <strong>Gateway restart required</strong>
        <p class="muted">Changes to environment keys may require a gateway restart before they take effect.</p>
      </div>
      <button class="primary-button" type="button" :disabled="restarting" @click="restartGateway">
        {{ restarting ? "Restarting…" : "Restart gateway" }}
      </button>
    </div>

    <p v-if="toast" class="keys-toast" role="status">{{ toast }}</p>
    <div class="keys-toolbar">
      <input v-model="query" class="field keys-search" type="search" placeholder="Search keys or descriptions…" aria-label="Search environment keys">
      <button class="control" type="button" :disabled="loading" @click="load(true)">Refresh</button>
    </div>
    <div v-if="categories.length" class="keys-filters" aria-label="Filter by category">
      <button class="chip" :class="{ 'chip-active': selectedCategory === 'ALL' }" type="button" @click="selectedCategory = 'ALL'">All ({{ totalCount }})</button>
      <button v-for="category in categories" :key="category" class="chip" :class="{ 'chip-active': selectedCategory === category }" type="button" @click="selectedCategory = category">
        {{ category }} ({{ groups.find(group => group.name === category)?.vars.length ?? 0 }})
      </button>
    </div>

    <div v-if="loading && !envVars" class="panel keys-state">Loading environment keys…</div>
    <div v-else-if="error && !envVars" class="panel keys-state">
      <p>{{ error }}</p><button class="control" type="button" @click="load()">Retry</button>
    </div>
    <div v-else-if="!totalCount && !query" class="panel keys-state">
      <h2>No environment keys</h2><p class="muted">The dashboard did not return any environment variables.</p>
      <button class="control" type="button" @click="showAdd = true">Add the first key</button>
    </div>
    <div v-else-if="!visibleGroups.length" class="panel keys-state">
      <h2>No matching keys</h2><p class="muted">Try another search term or category.</p>
      <button class="control" type="button" @click="query = ''; selectedCategory = 'ALL'">Clear filters</button>
    </div>
    <div v-else class="keys-groups">
      <section v-for="group in visibleGroups" :key="group.name" class="keys-group">
        <button class="keys-group-heading" type="button" :aria-expanded="expanded.has(group.name)" @click="toggleGroup(group.name)">
          <span>{{ group.name }} <small>{{ group.vars.length }}</small></span><span aria-hidden="true">{{ expanded.has(group.name) ? "−" : "+" }}</span>
        </button>
        <div v-if="expanded.has(group.name)" class="keys-items">
          <article v-for="[key, config] in group.vars" :key="key" class="panel keys-card">
            <div class="keys-card-head">
              <div class="keys-card-title">
                <code>{{ key }}</code>
                <span class="keys-status" :class="config.is_set ? 'is-set' : 'is-unset'">{{ config.is_set ? "Configured" : "Not set" }}</span>
                <p v-if="config.description" class="muted">{{ config.description }}</p>
                <a v-if="safeDocUrl(config.url)" :href="safeDocUrl(config.url)!" target="_blank" rel="noopener noreferrer">{{ config.url }} ↗</a>
              </div>
              <button class="icon-control danger-text" type="button" :disabled="deleting === key || editing === key" :aria-label="'Delete ' + key" @click="deleteTarget = key">Delete</button>
            </div>
            <div v-if="editing === key" class="keys-edit">
              <label class="field-label" :for="'edit-' + key">New value</label>
              <div class="keys-secret-input">
                <input :id="'edit-' + key" v-model="editedValue" class="field" :type="editVisible ? 'text' : 'password'" autocomplete="new-password">
                <button class="control" type="button" @click="editVisible = !editVisible">{{ editVisible ? "Hide" : "Show" }}</button>
              </div>
              <div class="keys-actions">
                <button class="control" type="button" @click="editing = null">Cancel</button>
                <button class="primary-button" type="button" :disabled="!editedValue" @click="saveEdit(key)">Save</button>
              </div>
            </div>
            <div v-else class="keys-value-row">
              <code class="keys-value">{{ revealed[key] ?? masked(config) }}</code>
              <div class="keys-actions">
                <button v-if="config.is_set" class="icon-control" type="button" @click="revealed[key] === undefined ? reveal(key) : hide(key)">{{ revealed[key] === undefined ? "Reveal" : "Hide" }}</button>
                <button v-if="revealed[key] !== undefined" class="icon-control" type="button" @click="copyValue(key)">Copy</button>
                <button class="icon-control" type="button" @click="beginEdit(key)">Edit</button>
              </div>
            </div>
          </article>
        </div>
      </section>
    </div>

    <div v-if="showAdd" class="keys-modal-backdrop" role="presentation" @click.self="showAdd = false">
      <section class="panel keys-modal" role="dialog" aria-modal="true" aria-labelledby="keys-add-title">
        <h2 id="keys-add-title">Add environment key</h2>
        <label class="field-label" for="new-key-name">Key name</label>
        <input id="new-key-name" v-model="newKey" class="field" autocomplete="off" spellcheck="false" placeholder="e.g. PROVIDER_API_KEY">
        <label class="field-label" for="new-key-value">Value</label>
        <div class="keys-secret-input">
          <input id="new-key-value" v-model="newValue" class="field" :type="addVisible ? 'text' : 'password'" autocomplete="new-password">
          <button class="control" type="button" @click="addVisible = !addVisible">{{ addVisible ? "Hide" : "Show" }}</button>
        </div>
        <div class="keys-actions">
          <button class="control" type="button" :disabled="adding" @click="showAdd = false">Cancel</button>
          <button class="primary-button" type="button" :disabled="adding || !newKey.trim() || !newValue.trim()" @click="add">{{ adding ? "Adding…" : "Add key" }}</button>
        </div>
      </section>
    </div>

    <div v-if="deleteTarget" class="keys-modal-backdrop" role="presentation" @click.self="deleteTarget = null">
      <section class="panel keys-modal" role="alertdialog" aria-modal="true" aria-labelledby="keys-delete-title">
        <h2 id="keys-delete-title">Delete environment key?</h2>
        <p>Delete <code>{{ deleteTarget }}</code> from the active profile?</p>
        <div class="keys-actions">
          <button class="control" type="button" @click="deleteTarget = null">Cancel</button>
          <button class="primary-button danger-button" type="button" @click="confirmDelete">Delete</button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.keys-page { display: grid; gap: 14px; }
.keys-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.keys-heading h1 { margin: 0 0 6px; }
.keys-heading p { margin: 0; }
.keys-restart { display: flex; align-items: center; justify-content: space-between; gap: 14px; padding: 14px; border-color: color-mix(in srgb, var(--hermes-status-warning) 45%, var(--md-sys-color-outline-variant)); background: color-mix(in srgb, var(--hermes-status-warning) 9%, var(--md-sys-color-surface-container)); }
.keys-restart p { margin: 4px 0 0; }
.keys-toolbar { display: flex; gap: 8px; }
.keys-search { flex: 1; min-width: 0; }
.keys-filters, .keys-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; }
.keys-filters { overflow-x: auto; padding-block: 2px; }
.keys-group { display: grid; gap: 8px; }
.keys-group-heading { display: flex; justify-content: space-between; align-items: center; width: 100%; padding: 8px 2px; border: 0; background: transparent; color: var(--md-sys-color-on-surface); text-align: start; font: inherit; font-weight: 650; cursor: pointer; }
.keys-group-heading small { margin-inline-start: 6px; color: var(--md-sys-color-on-surface-variant); }
.keys-groups, .keys-items { display: grid; gap: 10px; }
.keys-card { padding: 14px; display: grid; gap: 12px; }
.keys-card-head, .keys-value-row { display: flex; justify-content: space-between; align-items: flex-start; gap: 12px; }
.keys-card-title { min-width: 0; display: grid; gap: 6px; }
.keys-card-title code, .keys-value { overflow-wrap: anywhere; font-family: ui-monospace, SFMono-Regular, Consolas, monospace; }
.keys-card-title p { margin: 0; }
.keys-card-title a { color: var(--md-sys-color-primary); font-size: var(--md-sys-typescale-body-small-font-size); overflow-wrap: anywhere; }
.keys-status { width: fit-content; border-radius: 999px; padding: 3px 8px; font-size: var(--md-sys-typescale-label-small-font-size); }
.keys-status.is-set { color: var(--hermes-status-success); background: color-mix(in srgb, var(--hermes-status-success) 12%, transparent); }
.keys-status.is-unset { color: var(--hermes-status-warning); background: color-mix(in srgb, var(--hermes-status-warning) 12%, transparent); }
.keys-value-row { align-items: center; padding: 10px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--md-sys-shape-corner-medium); background: var(--md-sys-color-surface-container-lowest); }
.keys-value { min-width: 0; overflow-x: auto; white-space: nowrap; }
.keys-secret-input { display: flex; gap: 8px; }
.keys-secret-input .field { flex: 1; min-width: 0; }
.keys-edit { display: grid; gap: 8px; }
.field-label { color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-medium-font-size); }
.icon-control { border: 0; background: transparent; color: var(--md-sys-color-primary); cursor: pointer; padding: 7px; }
.danger-text { color: var(--hermes-status-error); }
.danger-button { background: var(--hermes-status-error); }
.keys-state { display: grid; justify-items: center; gap: 8px; padding: 28px; text-align: center; }
.keys-state h2, .keys-state p { margin: 0; }
.keys-toast { margin: 0; color: var(--hermes-status-success); }
.keys-modal-backdrop { position: fixed; inset: 0; z-index: 50; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 42%); }
.keys-modal { width: min(100%, 440px); padding: 20px; display: grid; gap: 10px; box-shadow: 0 18px 48px rgb(0 0 0 / 24%); }
.keys-modal h2, .keys-modal p { margin: 0; }
@media (max-width: 620px) {
  .keys-heading, .keys-restart { flex-direction: column; align-items: stretch; }
  .keys-value-row, .keys-card-head { flex-direction: column; align-items: stretch; }
  .keys-actions { justify-content: flex-end; }
}
</style>
