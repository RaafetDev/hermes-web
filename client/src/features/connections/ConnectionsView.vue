<script setup lang="ts">
import { computed, ref, watch } from "vue";
import type { SavedConnectionProfile } from "@hermes-web/shared/types";
import { normalizeSavedConnection } from "../../services/connections/connectionProfiles";
import { ServerEndpoint } from "../../services/network/serverEndpoint";

const props = defineProps<{
  profiles: readonly SavedConnectionProfile[];
  activeUrl: string;
  locked?: boolean;
}>();
const emit = defineEmits<{
  select: [profile: SavedConnectionProfile];
  save: [profile: SavedConnectionProfile];
  remove: [id: string];
}>();

const editingId = ref<string | null>(null);
const editorOpen = ref(false);
const name = ref("");
const baseUrl = ref("");
const error = ref("");
const deleteTarget = ref<string | null>(null);
const activeNormalized = computed(() => {
  try { return ServerEndpoint.parseForBuild(props.activeUrl).baseUrl.toString(); }
  catch { return ""; }
});
const sortedProfiles = computed(() => [...props.profiles].sort((a, b) => a.name.localeCompare(b.name)));

function createId(): string {
  if (typeof crypto !== "undefined" && "randomUUID" in crypto) return crypto.randomUUID();
  return `connection-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 9)}`;
}

function beginAdd(): void {
  editorOpen.value = true;
  editingId.value = null;
  name.value = "";
  baseUrl.value = props.activeUrl || "https://";
  error.value = "";
}

function beginEdit(profile: SavedConnectionProfile): void {
  if (props.locked) return;
  editorOpen.value = true;
  editingId.value = profile.id;
  name.value = profile.name;
  baseUrl.value = profile.baseUrl;
  error.value = "";
}

function cancelEdit(): void {
  editorOpen.value = false;
  editingId.value = null;
  name.value = "";
  baseUrl.value = "";
  error.value = "";
}

function save(): void {
  try {
    const profile = normalizeSavedConnection({
      id: editingId.value ?? createId(),
      name: name.value,
      baseUrl: baseUrl.value
    });
    emit("save", profile);
    cancelEdit();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Invalid connection profile.";
  }
}

function confirmRemove(): void {
  if (!deleteTarget.value || props.locked) return;
  emit("remove", deleteTarget.value);
  deleteTarget.value = null;
}

watch(() => props.locked, locked => {
  if (locked) {
    cancelEdit();
    deleteTarget.value = null;
  }
});
</script>

<template>
  <section class="connections-page">
    <header class="connections-heading">
      <div>
        <h1>Connections</h1>
        <p class="muted">Save dashboard addresses and switch between Hermes servers. Authentication is requested separately for each connection; credentials are never saved in these profiles.</p>
      </div>
      <button class="primary-button" type="button" :disabled="locked" @click="beginAdd">＋ Add connection</button>
    </header>

    <div v-if="locked" class="panel connections-lock" role="status">
      Connection changes are disabled while the profile lock is active.
    </div>

    <form v-if="editingId !== null || name !== '' || baseUrl !== '' && profiles.length === 0" class="panel connection-editor" @submit.prevent="save">
      <h2>{{ editingId ? "Edit connection" : "Add connection" }}</h2>
      <label class="connection-field">
        <span>Connection name</span>
        <input v-model="name" class="field" type="text" maxlength="80" autocomplete="off" placeholder="Home server" required>
      </label>
      <label class="connection-field">
        <span>Dashboard base URL</span>
        <input v-model="baseUrl" class="field" type="url" autocomplete="url" placeholder="https://hermes.example.com/" required>
      </label>
      <p v-if="error" class="connection-error" role="alert">{{ error }}</p>
      <p class="muted connection-hint">Use HTTPS for remote servers. HTTP is allowed for trusted local development networks, but it exposes traffic to anyone on that network.</p>
      <div class="connection-actions">
        <button class="primary-button" type="submit">Save connection</button>
        <button class="control" type="button" @click="cancelEdit">Cancel</button>
      </div>
    </form>

    <div v-if="!sortedProfiles.length && !editorOpen" class="panel connections-empty">
      <h2>No saved connections</h2>
      <p class="muted">Add a dashboard address to keep it available for quick switching. The current connection can be saved too.</p>
      <button class="primary-button" type="button" :disabled="locked" @click="beginAdd">Add first connection</button>
    </div>

    <div v-else-if="sortedProfiles.length" class="connections-list">
      <article v-for="profile in sortedProfiles" :key="profile.id" class="panel connection-card" :class="{ 'connection-active': profile.baseUrl === activeNormalized }">
        <div class="connection-main">
          <div class="connection-title-row">
            <h2>{{ profile.name }}</h2>
            <span v-if="profile.baseUrl === activeNormalized" class="connection-active-label">Current</span>
          </div>
          <code>{{ profile.baseUrl }}</code>
        </div>
        <div class="connection-card-actions">
          <button class="primary-button" type="button" :disabled="locked || profile.baseUrl === activeNormalized" @click="emit('select', profile)">
            {{ profile.baseUrl === activeNormalized ? "Connected address" : "Switch" }}
          </button>
          <button class="control" type="button" :disabled="locked" @click="beginEdit(profile)">Edit</button>
          <button class="control danger-control" type="button" :disabled="locked" @click="deleteTarget = profile.id">Delete</button>
        </div>
      </article>
    </div>

    <div v-if="deleteTarget" class="panel connection-delete" role="alertdialog" aria-label="Delete saved connection">
      <p>Delete this saved connection? This only removes its name and URL from this browser; it does not change the Hermes server.</p>
      <div class="connection-actions">
        <button class="danger-button" type="button" @click="confirmRemove">Delete connection</button>
        <button class="control" type="button" @click="deleteTarget = null">Cancel</button>
      </div>
    </div>
  </section>
</template>

<style scoped>
.connections-page{display:grid;gap:16px}.connections-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}.connections-heading h1{margin:0 0 6px}.connections-heading p{margin:0;max-width:760px}.connections-list{display:grid;gap:10px}.connection-card{display:flex;justify-content:space-between;align-items:center;gap:16px;flex-wrap:wrap}.connection-active{outline:1px solid var(--md-sys-color-primary)}.connection-main{min-width:0;display:grid;gap:6px}.connection-main code{font-size:.82rem;overflow-wrap:anywhere;color:var(--md-sys-color-on-surface-variant)}.connection-title-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.connection-title-row h2,.connection-editor h2,.connections-empty h2{font-size:1.05rem;margin:0}.connection-active-label{font-size:.75rem;color:var(--md-sys-color-primary);font-weight:650}.connection-card-actions,.connection-actions{display:flex;align-items:center;gap:8px;flex-wrap:wrap}.connection-editor{display:grid;gap:12px}.connection-field{display:grid;gap:6px}.connection-field span{font-weight:600;font-size:.9rem}.connection-hint,.connection-empty p{margin:0}.connection-error{margin:0;color:var(--md-sys-color-error)}.connection-lock,.connections-empty,.connection-delete{padding:18px}.danger-control,.danger-button{color:var(--md-sys-color-error)}.danger-button{border:1px solid var(--md-sys-color-error);border-radius:999px;padding:9px 14px;background:transparent;font:inherit;cursor:pointer}@media(max-width:640px){.connections-heading{display:grid}.connections-heading>*{width:100%}.connection-card{align-items:stretch}.connection-card-actions>*{flex:1}.connection-actions>*{flex:1}}
</style>
