<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { ManagedFileEntry, ManagedFilesListResponse } from "@hermes-web/shared/types";
import { HermesFilesService } from "../../services/files/filesService";
const props = defineProps<{ service: HermesFilesService }>();
const state = ref<ManagedFilesListResponse | null>(null);
const loading = ref(false), uploading = ref(false), creating = ref(false);
const error = ref(""), notice = ref(""), folderName = ref("");
const selectedFile = ref<File | null>(null), deleteTarget = ref<ManagedFileEntry | null>(null), busyPath = ref("");
let generation = 0;
const currentPath = computed(() => state.value?.path ?? "");
const crumbs = computed(() => {
  let path = "";
  return currentPath.value.split("/").filter(Boolean).map(name => {
    path = path ? path + "/" + name : name;
    return { name, path };
  });
});
function sizeLabel(size?: number | null): string {
  if (size == null) return "—";
  if (size >= 1048576) return (size / 1048576).toFixed(1) + " MB";
  if (size >= 1024) return (size / 1024).toFixed(1) + " KB";
  return size + " B";
}
function dateLabel(mtime?: number | null): string {
  if (mtime == null) return "";
  const date = new Date(mtime * 1000);
  return Number.isNaN(date.getTime()) ? "" : date.toLocaleString();
}
async function load(path?: string): Promise<void> {
  const id = ++generation;
  loading.value = true; error.value = "";
  try {
    const result = await props.service.list(path);
    if (id === generation) state.value = result;
  } catch (cause) {
    if (id === generation) error.value = cause instanceof Error ? cause.message : "Could not list managed files.";
  } finally { if (id === generation) loading.value = false; }
}
function navigate(path?: string): void { void load(path); }
function makePath(name: string): string { return currentPath.value ? currentPath.value + "/" + name : name; }
async function createFolder(): Promise<void> {
  const name = folderName.value.trim();
  if (!name || name.includes("/")) { error.value = "Folder name is required and cannot contain /."; return; }
  creating.value = true; error.value = "";
  try {
    const result = await props.service.createDirectory({ path: makePath(name) });
    if (result.ok !== true) throw new Error("Server did not confirm folder creation.");
    folderName.value = ""; notice.value = "Folder created.";
    await load(currentPath.value || undefined);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not create folder."; }
  finally { creating.value = false; }
}
function selectFile(event: Event): void {
  selectedFile.value = (event.target as HTMLInputElement).files?.[0] ?? null;
}
async function upload(): Promise<void> {
  const file = selectedFile.value;
  if (!file || uploading.value) return;
  uploading.value = true; error.value = "";
  try {
    const result = await props.service.upload(makePath(file.name), file, true);
    if (result.ok !== true) throw new Error("Server did not confirm upload.");
    notice.value = "Uploaded " + file.name + ".";
    selectedFile.value = null;
    const input = document.getElementById("managed-file-input") as HTMLInputElement | null;
    if (input) input.value = "";
    await load(currentPath.value || undefined);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Upload failed."; }
  finally { uploading.value = false; }
}
async function download(entry: ManagedFileEntry): Promise<void> {
  if (busyPath.value) return;
  busyPath.value = entry.path; error.value = "";
  try {
    const result = await props.service.read(entry.path);
    const comma = result.data_url.indexOf(",");
    if (comma < 0) throw new Error("The server returned an invalid data URL.");
    const binary = atob(result.data_url.slice(comma + 1));
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    const blob = new Blob([bytes], { type: result.mime_type || entry.mime_type || "application/octet-stream" });
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = result.name || entry.name;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 60000);
    notice.value = "Download started: " + entry.name + ".";
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not download file."; }
  finally { busyPath.value = ""; }
}
async function confirmDelete(): Promise<void> {
  const item = deleteTarget.value;
  if (!item) return;
  deleteTarget.value = null; busyPath.value = item.path; error.value = "";
  try {
    const result = await props.service.delete({ path: item.path, recursive: item.is_directory });
    if (result.ok !== true) throw new Error("Server did not confirm deletion.");
    notice.value = "Deleted " + item.name + ".";
    await load(currentPath.value || undefined);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Delete failed."; }
  finally { busyPath.value = ""; }
}
watch(() => props.service, () => { state.value = null; selectedFile.value = null; void load(); });
onMounted(() => void load());
onUnmounted(() => { generation++; });
</script>
<template>
<section class="files-view">
  <header class="files-heading"><div><h2>Files</h2><p class="muted">Browse and manage files stored on the connected Hermes gateway.</p></div><button class="control" :disabled="loading" @click="load(currentPath || undefined)">Refresh</button></header>
  <p v-if="error" class="error" role="alert">{{ error }}</p><p v-if="notice" class="notice" role="status">{{ notice }}</p>
  <div class="toolbar">
    <button v-if="state?.parent !== null && state?.parent !== undefined" class="control" @click="navigate(state.parent || undefined)">↑ Up</button>
    <nav class="breadcrumbs"><button @click="navigate(undefined)">Root</button><template v-for="crumb in crumbs" :key="crumb.path"><span>/</span><button @click="navigate(crumb.path)">{{ crumb.name }}</button></template></nav>
    <label class="control upload-label" for="managed-file-input">{{ uploading ? "Uploading…" : "Choose file" }}</label>
    <input id="managed-file-input" class="file-input" type="file" :disabled="uploading" @change="selectFile" />
  </div>
  <div v-if="selectedFile" class="panel upload-panel"><div>{{ selectedFile.name }} · {{ sizeLabel(selectedFile.size) }}</div><div class="actions"><button class="primary" :disabled="uploading" @click="upload">{{ uploading ? "Uploading…" : "Upload" }}</button><button class="control" :disabled="uploading" @click="selectedFile = null">Cancel</button></div><p class="muted">Maximum upload size: 100 MiB. Browser upload progress percentage is unavailable.</p></div>
  <div v-if="state?.locked_root" class="panel muted">Restricted root: {{ state.locked_root }}</div>
  <div v-if="loading && !state" class="panel">Loading files…</div>
  <div v-else-if="!state?.entries.length" class="panel empty">This directory is empty.</div>
  <div v-else class="files-list">
    <article v-for="entry in state.entries" :key="entry.path" class="panel file-row">
      <button class="file-main" :disabled="busyPath === entry.path" @click="entry.is_directory ? navigate(entry.path) : download(entry)">
        <span class="file-icon">{{ entry.is_directory ? "📁" : entry.mime_type?.startsWith("image/") ? "🖼️" : entry.mime_type?.startsWith("text/") ? "📄" : "📎" }}</span>
        <span class="file-meta"><strong>{{ entry.name }}</strong><small>{{ entry.is_directory ? "Folder" : sizeLabel(entry.size) }}<template v-if="dateLabel(entry.mtime)"> · {{ dateLabel(entry.mtime) }}</template></small></span>
      </button>
      <div class="actions"><span v-if="busyPath === entry.path" class="muted">Working…</span><button v-else-if="!entry.is_directory" class="control" @click="download(entry)">Download</button><button v-if="!entry.is_directory" class="danger" @click="deleteTarget = entry">Delete</button></div>
    </article>
  </div>
  <div class="panel create-panel"><div><strong>New folder</strong><p class="muted">Create a folder in the current directory.</p></div><div class="folder-form"><input v-model="folderName" placeholder="Folder name" @keydown.enter="createFolder"><button class="primary" :disabled="creating || !folderName.trim()" @click="createFolder">{{ creating ? "Creating…" : "Create" }}</button></div></div>
  <div v-if="deleteTarget" class="modal-backdrop"><div class="panel modal"><h3>Delete {{ deleteTarget.name }}?</h3><p>This permanently deletes the selected file from the gateway.</p><div class="actions"><button class="control" @click="deleteTarget = null">Cancel</button><button class="danger" @click="confirmDelete">Delete</button></div></div></div>
</section>
</template>
<style scoped>
.files-view{display:grid;gap:14px;max-width:1000px;margin:auto}.files-heading,.toolbar,.upload-panel,.file-row,.actions,.create-panel,.folder-form{display:flex;align-items:center;justify-content:space-between;gap:10px}.files-heading h2{margin:4px 0}.toolbar{flex-wrap:wrap}.breadcrumbs{display:flex;align-items:center;gap:6px;flex:1;min-width:180px;flex-wrap:wrap}.breadcrumbs button{border:0;background:none;color:var(--md-sys-color-primary);cursor:pointer}.upload-label{cursor:pointer}.file-input{display:none}.upload-panel,.create-panel{padding:14px;flex-wrap:wrap}.upload-panel p{width:100%;margin:0}.files-list{display:grid;gap:8px}.file-row{padding:10px 12px}.file-main{display:flex;align-items:center;gap:12px;min-width:0;flex:1;text-align:left;border:0;background:none;color:inherit;cursor:pointer}.file-icon{font-size:22px}.file-meta{display:grid;gap:3px;min-width:0}.file-meta strong{overflow-wrap:anywhere}.file-meta small,.muted{color:var(--md-sys-color-on-surface-variant)}.danger,.primary,.control{padding:8px 12px;border-radius:999px;border:1px solid var(--md-sys-color-outline);cursor:pointer;background:var(--md-sys-color-surface-container);color:var(--md-sys-color-on-surface)}.primary{background:var(--md-sys-color-primary);color:var(--md-sys-color-on-primary);border-color:transparent}.danger,.error{color:var(--md-sys-color-error)}.notice{color:var(--md-sys-color-primary)}.folder-form input{min-width:0;padding:10px;border:1px solid var(--md-sys-color-outline);border-radius:10px;background:var(--md-sys-color-surface-container);color:var(--md-sys-color-on-surface)}.empty{text-align:center;padding:30px}.modal-backdrop{position:fixed;inset:0;z-index:1000;background:#0008;display:grid;place-items:center;padding:16px}.modal{width:min(420px,100%);display:grid;gap:12px;padding:20px}.modal .actions{justify-content:flex-end}@media(max-width:600px){.files-heading,.create-panel{align-items:flex-start;flex-direction:column}.file-row{align-items:flex-start;flex-direction:column}.file-row .actions{align-self:flex-end}.folder-form{width:100%}.folder-form input{flex:1}}
</style>