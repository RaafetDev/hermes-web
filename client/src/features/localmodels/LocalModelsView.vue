<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import { HermesApiError } from "../../services/http/httpClient";
import type { HermesLocalModelsService } from "../../services/localmodels/localModelsService";
import type { LocalModelsStatus, LocalModelsHardware, LocalModelJob } from "@hermes-web/shared/types";

const props = defineProps<{ service: HermesLocalModelsService }>();
const status = ref<LocalModelsStatus | null>(null);
const hardware = ref<LocalModelsHardware | null>(null);
const jobs = ref<LocalModelJob[]>([]);
const loading = ref(false);
const unavailable = ref(false);
const error = ref("");
const busyJobIds = ref<Set<string>>(new Set());
const activeJobs = computed(() => jobs.value.filter(job => job.isActive));
const recentJobs = computed(() => jobs.value.filter(job => !job.isActive));
let generation = 0;
let loadingGeneration: number | null = null;
let pollTimer: number | null = null;

function bytes(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = value, unit = 0;
  while (Math.abs(amount) >= 1024 && unit < units.length - 1) { amount /= 1024; unit++; }
  return `${amount.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
function duration(value: number | null | undefined): string {
  if (value == null || value <= 0 || !Number.isFinite(value)) return "—";
  const total = Math.floor(value), hours = Math.floor(total / 3600), minutes = Math.floor(total % 3600 / 60), seconds = total % 60;
  return [hours ? `${hours}h` : "", minutes ? `${minutes}m` : "", !hours && !minutes ? `${seconds}s` : ""].filter(Boolean).join(" ");
}
function jobProgress(job: LocalModelJob): number | null {
  if (job.totalBytes == null || job.totalBytes <= 0) return null;
  return Math.max(0, Math.min(1, job.doneBytes / job.totalBytes));
}
function progressWidth(job: LocalModelJob): string { return String((jobProgress(job) ?? 0) * 100) + "%"; }
async function load(): Promise<void> {
  if (loadingGeneration === generation) return;
  const current = ++generation;
  loadingGeneration = current;
  if (!status.value) loading.value = true;
  const [statusResult, hardwareResult, jobsResult] = await Promise.allSettled([
    props.service.getStatus(), props.service.getHardware(), props.service.getJobs()
  ]);
  if (current !== generation) { if (loadingGeneration === current) loadingGeneration = null; return; }
  if (statusResult.status === "fulfilled") {
    status.value = statusResult.value;
    unavailable.value = false;
    error.value = "";
    if (hardwareResult.status === "fulfilled") hardware.value = hardwareResult.value;
    if (jobsResult.status === "fulfilled") jobs.value = jobsResult.value.jobs;
  } else if (statusResult.reason instanceof HermesApiError && statusResult.reason.status === 404) {
    unavailable.value = true;
    error.value = "";
  } else if (!status.value) {
    error.value = statusResult.reason instanceof Error ? statusResult.reason.message : "Could not load local-model status.";
  }
  loading.value = false;
  if (loadingGeneration === current) loadingGeneration = null;
}
async function act(job: LocalModelJob, action: "pause" | "resume"): Promise<void> {
  if (busyJobIds.value.has(job.jobId)) return;
  busyJobIds.value = new Set(busyJobIds.value).add(job.jobId);
  error.value = "";
  try {
    if (action === "pause") await props.service.pauseDownload(job.jobId);
    else await props.service.resumeDownload(job.jobId);
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `Could not ${action} download.`;
  } finally {
    const next = new Set(busyJobIds.value);
    next.delete(job.jobId);
    busyJobIds.value = next;
  }
}
function startPolling(): void {
  if (pollTimer !== null) return;
  pollTimer = window.setInterval(() => { void load(); }, 3000);
}
function stopPolling(): void {
  if (pollTimer !== null) window.clearInterval(pollTimer);
  pollTimer = null;
  generation++;
  loadingGeneration = null;
}
watch(() => props.service, () => { generation++; loadingGeneration = null; status.value = null; hardware.value = null; jobs.value = []; unavailable.value = false; void load(); });
onMounted(() => { void load(); startPolling(); });
onUnmounted(stopPolling);
</script>

<template>
  <section class="local-models-page">
    <header class="local-models-heading">
      <div><h1>Local models</h1><p class="muted">Managed llama.cpp runtime, hardware capacity, staged models and background downloads.</p></div>
      <button class="control" type="button" :disabled="loading" @click="load">{{ loading ? "Refreshing…" : "Refresh" }}</button>
    </header>
    <p v-if="error" class="local-models-error" role="alert">{{ error }}</p>
    <div v-if="loading && !status" class="panel local-models-placeholder">Loading local-model status…</div>
    <section v-else-if="unavailable" class="panel local-models-placeholder">
      <h2>Local models unavailable</h2>
      <p class="muted">This Hermes gateway does not expose the managed local-models API (HTTP 404). The feature may require a newer gateway build.</p>
    </section>
    <section v-else-if="!status" class="panel local-models-placeholder">
      <h2>Unable to load local models</h2><p class="muted">{{ error || "No local-model status was returned." }}</p>
      <button class="control" type="button" @click="load">Retry</button>
    </section>
    <div v-else class="local-models-grid">
      <section class="panel local-models-card">
        <div class="local-models-card-title"><h2>Engine</h2><span class="local-models-badge" :class="!status.runtimeInstalled ? 'is-warning' : status.serverRunning ? 'is-success' : ''">{{ !status.runtimeInstalled ? "Not installed" : status.serverRunning ? "Running" : "Stopped" }}</span></div>
        <dl class="local-models-details">
          <div v-if="status.runtimeBackend"><dt>Backend</dt><dd>{{ status.runtimeBackend }}</dd></div>
          <div v-if="status.tag"><dt>Version</dt><dd>{{ status.tag }}</dd></div>
          <div v-if="status.activeModelId"><dt>Active model</dt><dd>{{ status.activeModelId }}</dd></div>
          <div v-if="status.serverBaseUrl"><dt>Server URL</dt><dd>{{ status.serverBaseUrl }}</dd></div>
          <div v-if="status.modelsDir"><dt>Models directory</dt><dd>{{ status.modelsDir }}</dd></div>
        </dl>
        <p v-if="status.updateAvailable" class="local-models-update">A local runtime update is available.</p>
      </section>

      <section v-if="hardware" class="panel local-models-card">
        <div class="local-models-card-title"><h2>Hardware</h2><span class="muted">{{ hardware.gpuName ?? "CPU / RAM" }}</span></div>
        <dl class="local-models-details">
          <div v-if="hardware.gpuName"><dt>GPU</dt><dd>{{ hardware.gpuName }}</dd></div>
          <div v-if="hardware.vramTotalBytes > 0"><dt>{{ hardware.uma ? "Unified memory" : "VRAM" }}</dt><dd>{{ hardware.vramUsedBytes != null ? bytes(hardware.vramUsedBytes) + " / " : "" }}{{ bytes(hardware.vramTotalBytes) }}</dd></div>
          <div v-if="hardware.vramTotalBytes > 0"><dt>Usable VRAM</dt><dd>{{ bytes(hardware.vramUsableBytes) }}</dd></div>
          <div v-if="hardware.gpuUtilPercent != null"><dt>GPU utilization</dt><dd>{{ hardware.gpuUtilPercent }}%</dd></div>
          <div><dt>RAM</dt><dd>{{ bytes(hardware.ramAvailableBytes) }} available / {{ bytes(hardware.ramTotalBytes) }}</dd></div>
        </dl>
      </section>

      <section class="panel local-models-card">
        <div class="local-models-card-title"><h2>Downloads</h2><span class="muted">{{ activeJobs.length }} active</span></div>
        <p v-if="!activeJobs.length" class="muted">No active downloads or background jobs.</p>
        <article v-for="job in activeJobs" :key="job.jobId" class="local-model-job">
          <div class="local-model-job-head">
            <div class="local-model-job-copy"><strong>{{ job.target }}</strong><p class="muted">{{ job.error && job.status === "error" ? job.error : job.detail || job.phase }}</p></div>
            <span class="local-models-badge" :class="job.status === 'running' ? 'is-info' : 'is-warning'">{{ job.status }}</span>
          </div>
          <div v-if="jobProgress(job) != null" class="local-model-progress"><span :style="{ width: progressWidth(job) }"></span></div>
          <div v-else-if="job.status === 'running'" class="local-model-progress is-indeterminate"><span></span></div>
          <p v-if="job.totalBytes != null && job.totalBytes > 0" class="muted local-model-job-meta">
            {{ bytes(job.doneBytes) }} / {{ bytes(job.totalBytes) }}<span v-if="job.bytesPerSec != null && job.bytesPerSec > 0"> · {{ bytes(job.bytesPerSec) }}/s</span><span v-if="job.etaSeconds != null && job.etaSeconds > 0"> · {{ duration(job.etaSeconds) }} left</span>
          </p>
          <div class="local-model-job-actions">
            <button v-if="job.status === 'running' && job.canPause" class="control" type="button" :disabled="busyJobIds.has(job.jobId)" @click="act(job, 'pause')">{{ busyJobIds.has(job.jobId) ? "Working…" : "Pause" }}</button>
            <button v-if="job.canResume" class="control" type="button" :disabled="busyJobIds.has(job.jobId)" @click="act(job, 'resume')">{{ busyJobIds.has(job.jobId) ? "Working…" : "Resume" }}</button>
          </div>
        </article>
      </section>

      <section class="panel local-models-card">
        <div class="local-models-card-title"><h2>Staged models</h2><span class="muted">{{ status.models.length }} models</span></div>
        <p v-if="!status.models.length" class="muted">No local models are staged on this host.</p>
        <div v-for="model in status.models" :key="model.id" class="local-model-row">
          <div class="local-model-job-copy"><strong>{{ model.id }}</strong><p class="muted">{{ model.sizeLabel ?? bytes(model.sizeBytes) }}</p></div>
          <div class="local-model-state">
            <span v-if="model.id === status.activeModelId" class="local-models-badge is-info">Default</span>
            <span v-if="status.loadedModels[model.id] === 'loading'" class="local-models-badge is-warning">Loading</span>
            <span v-else-if="status.loadedModels[model.id]" class="local-models-badge is-success">Loaded</span>
          </div>
        </div>
      </section>

      <section v-if="recentJobs.length" class="panel local-models-card">
        <div class="local-models-card-title"><h2>Recent jobs</h2><span class="muted">{{ recentJobs.length }}</span></div>
        <article v-for="job in recentJobs" :key="job.jobId" class="local-model-job">
          <div class="local-model-job-head">
            <div class="local-model-job-copy"><strong>{{ job.target }}</strong><p class="muted">{{ job.error ?? (job.detail || job.phase) }}</p></div>
            <span class="local-models-badge" :class="job.status === 'done' ? 'is-success' : 'is-error'">{{ job.status }}</span>
          </div>
        </article>
      </section>
    </div>
  </section>
</template>

<style scoped>
.local-models-page{display:grid;gap:14px}.local-models-heading,.local-models-card-title,.local-model-job-head{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.local-models-heading h1,.local-models-card h2{margin:0}.local-models-heading p{margin:5px 0 0}.local-models-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.local-models-card{padding:16px;display:grid;align-content:start;gap:12px;min-width:0}.local-models-card-title{align-items:center}.local-models-card-title h2{font-size:var(--md-sys-typescale-title-large-font-size)}.local-models-details{margin:0;display:grid;gap:9px}.local-models-details div{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid var(--md-sys-color-outline-variant);padding-bottom:7px}.local-models-details dt,.muted{color:var(--md-sys-color-on-surface-variant)}.local-models-details dd{margin:0;text-align:end;overflow-wrap:anywhere}.local-models-badge{padding:4px 9px;border-radius:999px;background:var(--md-sys-color-surface-container-high);font-size:var(--md-sys-typescale-label-medium-font-size);white-space:nowrap}.local-models-badge.is-success{color:var(--hermes-status-success)}.local-models-badge.is-warning{color:var(--hermes-status-warning)}.local-models-badge.is-error,.local-models-error{color:var(--hermes-status-error)}.local-models-badge.is-info{color:var(--md-sys-color-primary)}.local-models-update{margin:0;color:var(--md-sys-color-primary)}.local-model-job{display:grid;gap:8px;padding-top:10px;border-top:1px solid var(--md-sys-color-outline-variant)}.local-model-job-copy{min-width:0}.local-model-job-copy strong{overflow-wrap:anywhere}.local-model-job-copy p{margin:3px 0 0;font-size:var(--md-sys-typescale-body-small-font-size)}.local-model-progress{height:6px;border-radius:999px;overflow:hidden;background:var(--md-sys-color-surface-container-high)}.local-model-progress span{display:block;height:100%;background:var(--md-sys-color-primary);border-radius:inherit}.local-model-progress.is-indeterminate span{width:35%;animation:local-progress 1.4s ease-in-out infinite alternate}.local-model-job-meta{margin:0;font-size:var(--md-sys-typescale-label-small-font-size)}.local-model-job-actions{display:flex;justify-content:flex-end;gap:8px}.local-model-row{display:flex;justify-content:space-between;align-items:center;gap:12px;padding:10px 0;border-top:1px solid var(--md-sys-color-outline-variant)}.local-model-state{display:flex;gap:6px;flex-wrap:wrap;justify-content:flex-end}.local-models-placeholder{padding:20px;display:grid;gap:10px}.local-models-placeholder h2,.local-models-placeholder p{margin:0}@keyframes local-progress{from{transform:translateX(-60%)}to{transform:translateX(220%)}}@media(max-width:760px){.local-models-grid{grid-template-columns:1fr}}@media(max-width:480px){.local-models-heading{align-items:stretch;flex-direction:column}.local-models-details div{align-items:flex-start;flex-direction:column}.local-models-details dd{text-align:start}}
</style>
