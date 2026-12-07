<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import type { LocalModelJob, LocalModelsHardware, LocalModelsStatus } from "@hermes-web/shared/types";
import { HermesLocalModelsService } from "../../services/localModels/localModelsService";

const props = defineProps<{ service: HermesLocalModelsService }>();
const status = ref<LocalModelsStatus | null>(null);
const hardware = ref<LocalModelsHardware | null>(null);
const jobs = ref<LocalModelJob[]>([]);
const loading = ref(true);
const unavailable = ref(false);
const error = ref("");
const busyJobs = ref(new Set<string>());
const notice = ref("");
let pollTimer: ReturnType<typeof setInterval> | null = null;
let generation = 0;
let alive = true;

const activeJobs = computed(() => jobs.value.filter(job => job.status === "running" || job.status === "paused"));
const recentJobs = computed(() => jobs.value.filter(job => job.status !== "running" && job.status !== "paused"));

function formatBytes(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value) || value < 0) return "—";
  if (value < 1024) return `${Math.round(value)} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let size = value / 1024;
  let index = 0;
  while (size >= 1024 && index < units.length - 1) { size /= 1024; index++; }
  return `${size.toFixed(size >= 100 ? 0 : 1)} ${units[index]}`;
}

function formatDuration(seconds: number | null | undefined): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "—";
  const total = Math.round(seconds);
  if (total < 60) return `${total}s`;
  if (total < 3600) return `${Math.floor(total / 60)}m ${total % 60}s`;
  return `${Math.floor(total / 3600)}h ${Math.floor((total % 3600) / 60)}m`;
}

function progressOf(job: LocalModelJob): number | null {
  if (typeof job.percent === "number" && Number.isFinite(job.percent)) return Math.max(0, Math.min(100, job.percent));
  if (job.totalBytes && job.totalBytes > 0) return Math.max(0, Math.min(100, job.doneBytes / job.totalBytes * 100));
  return null;
}

function progressLabel(job: LocalModelJob): string {
  const progress = progressOf(job);
  return progress === null ? formatBytes(job.doneBytes) : `${Math.round(progress)}%`;
}

function isNotFound(cause: unknown): boolean {
  return typeof cause === "object" && cause !== null && "status" in cause && (cause as { status?: unknown }).status === 404;
}

async function load(): Promise<void> {
  const current = ++generation;
  if (!status.value) loading.value = true;
  error.value = "";
  try {
    const [nextStatus, nextHardware, nextJobs] = await Promise.all([
      props.service.getStatus(),
      props.service.getHardware().catch(() => hardware.value),
      props.service.getJobs().catch(() => ({ jobs: jobs.value }))
    ]);
    if (!alive || current !== generation) return;
    status.value = nextStatus;
    hardware.value = nextHardware;
    jobs.value = Array.isArray(nextJobs.jobs) ? nextJobs.jobs : [];
    unavailable.value = false;
    loading.value = false;
  } catch (cause) {
    if (!alive || current !== generation) return;
    loading.value = false;
    if (isNotFound(cause)) {
      unavailable.value = true;
      error.value = "";
    } else {
      error.value = cause instanceof Error ? cause.message : "Could not load local model status";
    }
  }
}

async function act(job: LocalModelJob, action: "pause" | "resume"): Promise<void> {
  if (busyJobs.value.has(job.jobId)) return;
  busyJobs.value = new Set(busyJobs.value).add(job.jobId);
  notice.value = "";
  error.value = "";
  try {
    if (action === "pause") await props.service.pauseDownload(job.jobId);
    else await props.service.resumeDownload(job.jobId);
    notice.value = action === "pause" ? "Pause requested" : "Resume requested";
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `Could not ${action} download`;
  } finally {
    const next = new Set(busyJobs.value);
    next.delete(job.jobId);
    busyJobs.value = next;
  }
}

function startPolling(): void {
  if (pollTimer !== null) return;
  pollTimer = setInterval(() => {
    if (document.visibilityState === "visible") void load();
  }, 3000);
}

function stopPolling(): void {
  if (pollTimer !== null) clearInterval(pollTimer);
  pollTimer = null;
}

function onVisibilityChange(): void {
  if (document.visibilityState === "visible") {
    void load();
    startPolling();
  } else stopPolling();
}

onMounted(() => {
  void load();
  document.addEventListener("visibilitychange", onVisibilityChange);
  onVisibilityChange();
});
onUnmounted(() => {
  alive = false;
  generation++;
  stopPolling();
  document.removeEventListener("visibilitychange", onVisibilityChange);
});
</script>

<template>
  <section class="local-models-page">
    <header class="local-models-heading">
      <div>
        <h1>Local models</h1>
        <p class="muted">Managed llama.cpp runtime, staged GGUF models and background download jobs</p>
      </div>
      <button class="control" type="button" :disabled="loading" @click="load">Refresh</button>
    </header>

    <div v-if="notice" class="local-models-notice" role="status">{{ notice }}</div>
    <div v-if="error" class="panel local-models-error" role="alert">
      <p>{{ error }}</p>
      <button class="control" type="button" @click="load">Retry</button>
    </div>
    <div v-if="loading && !status && !unavailable" class="panel local-models-state">Loading local model status…</div>
    <div v-else-if="unavailable" class="panel local-models-state">
      <h2>Local models are unavailable</h2>
      <p class="muted">This dashboard does not expose the managed local-models API (HTTP 404).</p>
    </div>

    <template v-else-if="status">
      <section class="local-models-grid">
        <article class="panel local-models-card">
          <div class="local-models-card-title"><h2>Runtime</h2><span class="local-models-badge" :data-state="!status.runtimeInstalled ? 'warning' : status.serverRunning ? 'success' : 'neutral'">{{ !status.runtimeInstalled ? "Not installed" : status.serverRunning ? "Running" : "Stopped" }}</span></div>
          <dl>
            <div><dt>Engine</dt><dd>llama.cpp</dd></div>
            <div v-if="status.runtimeBackend"><dt>Backend</dt><dd>{{ status.runtimeBackend }}</dd></div>
            <div v-if="status.tag"><dt>Version</dt><dd>{{ status.tag }}</dd></div>
            <div v-if="status.activeModelId"><dt>Active model</dt><dd>{{ status.activeModelId }}</dd></div>
            <div v-if="status.serverBaseUrl"><dt>Server URL</dt><dd><code>{{ status.serverBaseUrl }}</code></dd></div>
          </dl>
          <p v-if="status.updateAvailable" class="local-models-update">A runtime update is available.</p>
          <p v-if="!status.enabled" class="muted">Local model management is disabled on this host.</p>
        </article>

        <article v-if="hardware" class="panel local-models-card">
          <h2>Host hardware</h2>
          <dl>
            <div v-if="hardware.gpuName"><dt>GPU</dt><dd>{{ hardware.gpuName }}</dd></div>
            <div v-if="hardware.vramTotalBytes > 0"><dt>{{ hardware.uma ? "Unified memory" : "VRAM" }}</dt><dd>{{ hardware.vramUsedBytes == null ? formatBytes(hardware.vramTotalBytes) : formatBytes(hardware.vramUsedBytes) + " / " + formatBytes(hardware.vramTotalBytes) }}</dd></div>
            <div v-if="hardware.vramTotalBytes > 0"><dt>Usable VRAM</dt><dd>{{ formatBytes(hardware.vramUsableBytes) }}</dd></div>
            <div v-if="hardware.gpuUtilPercent != null"><dt>GPU utilization</dt><dd>{{ hardware.gpuUtilPercent }}%</dd></div>
            <div><dt>RAM available</dt><dd>{{ formatBytes(hardware.ramAvailableBytes) }} / {{ formatBytes(hardware.ramTotalBytes) }}</dd></div>
          </dl>
        </article>
      </section>

      <section class="panel local-models-section">
        <div class="local-models-section-title"><h2>Downloads and background jobs</h2><span class="muted">{{ activeJobs.length }} active</span></div>
        <div v-if="!activeJobs.length" class="muted local-models-empty">No active downloads or jobs</div>
        <article v-for="job in activeJobs" :key="job.jobId" class="local-models-job">
          <div class="local-models-job-heading">
            <div><strong>{{ job.target || job.modelId || job.kind || job.jobId }}</strong><p class="muted">{{ job.phase || job.kind }}<span v-if="job.detail"> · {{ job.detail }}</span></p></div>
            <span class="local-models-badge" :data-state="job.status === 'running' ? 'info' : 'warning'">{{ job.status }}</span>
          </div>
          <div class="local-models-progress" v-if="progressOf(job) !== null"><span :style="{ width: (progressOf(job) ?? 0) + '%' }"></span></div>
          <div class="local-models-job-meta">
            <span>{{ progressLabel(job) }}</span>
            <span v-if="job.totalBytes">{{ formatBytes(job.doneBytes) }} / {{ formatBytes(job.totalBytes) }}</span>
            <span v-if="job.bytesPerSec">{{ formatBytes(job.bytesPerSec) }}/s</span>
            <span v-if="job.etaSeconds != null">ETA {{ formatDuration(job.etaSeconds) }}</span>
          </div>
          <p v-if="job.error" class="local-models-error-text">{{ job.error }}</p>
          <div class="local-models-job-actions">
            <button v-if="job.canPause" class="control" type="button" :disabled="busyJobs.has(job.jobId)" @click="act(job, 'pause')">{{ busyJobs.has(job.jobId) ? "Working…" : "Pause" }}</button>
            <button v-if="job.canResume" class="control" type="button" :disabled="busyJobs.has(job.jobId)" @click="act(job, 'resume')">{{ busyJobs.has(job.jobId) ? "Working…" : "Resume" }}</button>
          </div>
        </article>
      </section>

      <section class="panel local-models-section">
        <div class="local-models-section-title"><h2>Installed models</h2><span class="muted">{{ status.models.length }} models</span></div>
        <div v-if="!status.models.length" class="muted local-models-empty">No staged models found</div>
        <div v-for="model in status.models" :key="model.id" class="local-models-model">
          <div><strong>{{ model.id }}</strong><small class="muted">{{ model.sizeLabel || formatBytes(model.sizeBytes) }}</small></div>
          <div class="local-models-model-status">
            <span v-if="model.id === status.activeModelId" class="local-models-badge" data-state="info">Default</span>
            <span v-if="status.loadedModels[model.id]" class="local-models-badge" :data-state="status.loadedModels[model.id] === 'loading' ? 'warning' : 'success'">{{ status.loadedModels[model.id] === "loading" ? "Loading" : "Loaded" }}</span>
          </div>
        </div>
      </section>

      <section v-if="recentJobs.length" class="panel local-models-section">
        <h2>Recent jobs</h2>
        <div v-for="job in recentJobs" :key="job.jobId" class="local-models-model">
          <div><strong>{{ job.target || job.modelId || job.kind || job.jobId }}</strong><small class="muted">{{ job.detail || job.phase || job.kind }}</small></div>
          <span class="local-models-badge" :data-state="job.status === 'done' ? 'success' : job.status === 'error' ? 'error' : 'neutral'">{{ job.status }}</span>
        </div>
      </section>
      <p class="muted local-models-footnote">Status is refreshed every 3 seconds while this screen is open and the page is visible.</p>
    </template>
  </section>
</template>

<style scoped>
.local-models-page { display: grid; gap: 14px; }
.local-models-heading, .local-models-section-title, .local-models-card-title, .local-models-job-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.local-models-heading h1 { margin: 0 0 6px; }
.local-models-heading p { margin: 0; }
.local-models-grid { display: grid; grid-template-columns: repeat(2,minmax(0,1fr)); gap: 14px; }
.local-models-card h2, .local-models-section h2 { margin: 0; font-size: var(--md-sys-typescale-title-medium-font-size); }
.local-models-card dl { display: grid; gap: 9px; margin: 14px 0 0; }
.local-models-card dl > div { display: flex; justify-content: space-between; gap: 12px; }
.local-models-card dt { color: var(--md-sys-color-on-surface-variant); }
.local-models-card dd { margin: 0; text-align: end; overflow-wrap: anywhere; }
.local-models-badge { display: inline-flex; flex: 0 0 auto; padding: 4px 9px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: 11px; text-transform: capitalize; }
.local-models-badge[data-state="success"] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.local-models-badge[data-state="warning"] { background: var(--md-sys-color-surface-container-high); color: var(--hermes-status-warning); }
.local-models-badge[data-state="error"] { background: var(--md-sys-color-error-container); color: var(--md-sys-color-on-error-container); }
.local-models-badge[data-state="info"] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.local-models-section { display: grid; gap: 12px; }
.local-models-empty { padding: 8px 0; }
.local-models-job { display: grid; gap: 8px; padding-top: 12px; border-top: 1px solid var(--md-sys-color-outline-variant); }
.local-models-job-heading p { margin: 4px 0 0; font-size: var(--md-sys-typescale-body-small-font-size); }
.local-models-progress { height: 7px; overflow: hidden; border-radius: 999px; background: var(--md-sys-color-surface-container-highest); }
.local-models-progress span { display: block; height: 100%; border-radius: inherit; background: var(--md-sys-color-primary); }
.local-models-job-meta { display: flex; flex-wrap: wrap; gap: 12px; color: var(--md-sys-color-on-surface-variant); font-size: 11px; }
.local-models-job-actions { display: flex; gap: 8px; }
.local-models-model { display: flex; justify-content: space-between; align-items: center; gap: 12px; padding-top: 10px; border-top: 1px solid var(--md-sys-color-outline-variant); }
.local-models-model > div:first-child { display: grid; gap: 3px; min-width: 0; }
.local-models-model strong { overflow-wrap: anywhere; }
.local-models-model small { font-size: 11px; }
.local-models-model-status { display: flex; flex-wrap: wrap; gap: 6px; }
.local-models-error { color: var(--hermes-status-error); }
.local-models-error p { margin: 0; }
.local-models-error-text { margin: 0; color: var(--hermes-status-error); font-size: 12px; }
.local-models-notice, .local-models-update { color: var(--hermes-status-success); }
.local-models-state { display: grid; justify-items: center; gap: 8px; padding: 30px; text-align: center; }
.local-models-state h2, .local-models-state p { margin: 0; }
.local-models-footnote { margin: 0; font-size: 11px; }
@media (max-width: 760px) { .local-models-grid { grid-template-columns: 1fr; } .local-models-heading { align-items: flex-start; } }
</style>
