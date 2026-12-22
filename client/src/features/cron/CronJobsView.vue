<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  cronJobDisplayState,
  cronJobIsRunInFlight,
  cronJobLastRunStatus,
  cronJobNextRunTime,
  cronJobScheduleText,
  type CronJob
} from "@hermes-web/shared/types";
import { HermesCronService } from "../../services/cron/cronService";
import CronJobEditor from "./CronJobEditor.vue";
import { cronToHumanReadable } from "./cronExpression";

const props = defineProps<{ service: HermesCronService; refreshKey?: number }>();
const jobs = ref<CronJob[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const busyIds = ref<Set<string>>(new Set());
const selected = ref<CronJob | null>(null);
const editorOpen = ref(false);
const editorIsNew = ref(true);
const editorJobId = ref<string | null>(null);
const hasJobs = computed(() => jobs.value.length > 0);
let loadingRequest = false;
let pendingLoad = false;

function openNewEditor(): void {
  editorIsNew.value = true;
  editorJobId.value = null;
  editorOpen.value = true;
}

function openEditEditor(id: string): void {
  selected.value = null;
  editorIsNew.value = false;
  editorJobId.value = id;
  editorOpen.value = true;
}

async function onEditorSaved(): Promise<void> {
  editorOpen.value = false;
  await load();
}

function isBusy(id: string): boolean { return busyIds.value.has(id); }
function setBusy(id: string, busy: boolean): void {
  const next = new Set(busyIds.value);
  if (busy) next.add(id); else next.delete(id);
  busyIds.value = next;
}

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
        const result = await service.getCronJobs();
        if (service === props.service) jobs.value = result;
      } catch (cause) {
        if (service === props.service) {
          error.value = cause instanceof Error ? cause.message : "Could not load scheduled jobs.";
        }
      }
    } while (pendingLoad);
  } finally {
    loadingRequest = false;
    loading.value = false;
  }
}

watch(() => props.refreshKey, (value, previous) => {
  if (value !== previous) void load();
});

watch(() => props.service, () => {
  jobs.value = props.service.getCachedCronJobs() ?? [];
  selected.value = null;
  error.value = "";
  pendingLoad = true;
  if (!loadingRequest) void load();
});

async function runAction(id: string, action: "pause" | "resume" | "trigger" | "stop" | "delete"): Promise<void> {
  if (isBusy(id)) return;
  if (action === "delete") {
    const job = jobs.value.find((item) => item.id === id);
    if (!window.confirm(`Delete scheduled job “${job?.name ?? id}”?`)) return;
  }
  setBusy(id, true);
  error.value = "";
  notice.value = "";
  try {
    if (action === "pause") await props.service.pauseCronJob(id);
    else if (action === "resume") await props.service.resumeCronJob(id);
    else if (action === "trigger") await props.service.triggerCronJob(id);
    else if (action === "stop") {
      const result = await props.service.cancelCronJob(id);
      notice.value = result.cancelled ? "Stop requested for the running job." : (result.detail ?? "No run of this job is in flight.");
    } else await props.service.deleteCronJob(id);
    if (action === "trigger") notice.value = "Job trigger request accepted.";
    if (selected.value?.id === id && action === "delete") selected.value = null;
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `Could not ${action} this job.`;
  } finally {
    setBusy(id, false);
  }
}

function cronLastStatus(job: CronJob): string {
  return cronJobLastRunStatus(job);
}

function displayLabel(job: CronJob): string {
  const state = cronJobDisplayState(job.state);
  return ({ active: "Scheduled", paused: "Paused", completed: "Completed", error: "Error" })[state];
}

onMounted(() => {
  jobs.value = props.service.getCachedCronJobs() ?? [];
  void load();
});
</script>

<template>
  <section class="cron-page">
    <header class="cron-heading">
      <div>
        <h1>Cron jobs</h1>
        <p class="muted">Scheduled tasks configured in Hermes. Actions are sent to the connected dashboard.</p>
      </div>
      <div class="cron-heading-actions">
        <button class="control" type="button" :disabled="loading" @click="load">{{ loading ? "Refreshing…" : "Refresh" }}</button>
        <button class="primary-button" type="button" @click="openNewEditor">New job</button>
      </div>
    </header>

    <p v-if="error" class="cron-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="cron-notice" role="status">{{ notice }}</p>

    <div v-if="loading && !hasJobs" class="panel cron-empty">Loading scheduled jobs…</div>
    <div v-else-if="!hasJobs && !error" class="panel cron-empty">
      <h2>No cron jobs</h2>
      <p class="muted">Scheduled tasks from Hermes will appear here.</p>
    </div>
    <div v-else-if="hasJobs" class="cron-list">
      <article v-for="job in jobs" :key="job.id" class="panel cron-card">
        <button class="cron-card-main" type="button" @click="selected = job">
          <span class="cron-card-title">{{ job.name }}</span>
          <span class="cron-state" :data-state="cronJobDisplayState(job.state)">{{ displayLabel(job) }}</span>
          <span v-if="cronJobIsRunInFlight(job)" class="cron-state" data-state="running">Running</span>
          <span v-if="cronLastStatus(job) === 'blocked_config'" class="cron-state" data-state="error">Blocked configuration</span>
          <span v-if="cronLastStatus(job) === 'no_change'" class="cron-state" data-state="info">No change</span>
          <span v-if="job.context_from?.includes('self')" class="cron-state" data-state="info">Continuity</span>
          <span v-if="job.last_fire_error" class="cron-state" data-state="error">Dispatch error</span>
          <span class="cron-human">{{ cronToHumanReadable(cronJobScheduleText(job)) }}</span>
          <code class="cron-schedule">{{ cronJobScheduleText(job) || "Schedule unavailable" }}</code>
          <span v-if="cronJobNextRunTime(job)" class="muted cron-next">Next: {{ cronJobNextRunTime(job) }}</span>
        </button>
        <div class="cron-actions">
          <button class="control" type="button" :disabled="isBusy(job.id)" @click="openEditEditor(job.id)">Edit</button>
          <button v-if="cronJobDisplayState(job.state) === 'active'" class="control" type="button" :disabled="isBusy(job.id)" @click="runAction(job.id, 'pause')">Pause</button>
          <button v-else-if="cronJobDisplayState(job.state) === 'paused' || cronJobDisplayState(job.state) === 'error'" class="control" type="button" :disabled="isBusy(job.id)" @click="runAction(job.id, 'resume')">Resume</button>
          <button class="control" type="button" :disabled="isBusy(job.id)" @click="runAction(job.id, 'trigger')">Run now</button>
          <button v-if="cronJobIsRunInFlight(job)" class="control cron-danger" type="button" :disabled="isBusy(job.id)" @click="runAction(job.id, 'stop')">{{ isBusy(job.id) ? "Working…" : "Stop" }}</button>
          <button class="control cron-danger" type="button" :disabled="isBusy(job.id)" @click="runAction(job.id, 'delete')">Delete</button>
        </div>
      </article>
    </div>

    <div v-if="selected" class="cron-dialog-scrim" role="presentation" @click.self="selected = null" @keydown.esc="selected = null" tabindex="-1">
      <section class="cron-dialog" role="dialog" aria-modal="true" aria-labelledby="cron-detail-title">
      <div class="cron-dialog-content">
        <h2 id="cron-detail-title">{{ selected.name }}</h2>
        <dl class="cron-details">
          <dt>Status</dt><dd>{{ displayLabel(selected) }}</dd>
          <dt>Last run status</dt><dd>{{ cronLastStatus(selected) || "Unknown" }}</dd>
          <dt>Schedule</dt><dd>{{ cronToHumanReadable(cronJobScheduleText(selected)) }} <code>{{ cronJobScheduleText(selected) }}</code></dd>
          <dt v-if="selected.last_run_at">Last run</dt><dd v-if="selected.last_run_at">{{ selected.last_run_at }}</dd>
          <dt v-if="cronJobNextRunTime(selected)">Next run</dt><dd v-if="cronJobNextRunTime(selected)">{{ cronJobNextRunTime(selected) }}</dd>
          <dt v-if="selected.timezone">Timezone</dt><dd v-if="selected.timezone">{{ selected.timezone }}</dd>
          <dt v-if="selected.last_error">Last error</dt><dd v-if="selected.last_error">{{ selected.last_error }}</dd>
          <dt v-if="selected.last_fire_error?.detail">Dispatch error</dt><dd v-if="selected.last_fire_error?.detail">{{ selected.last_fire_error.detail }}</dd>
          <dt v-if="selected.script">Script</dt><dd v-if="selected.script"><code>{{ selected.script }}</code></dd>
          <dt v-if="selected.monitor_script || selected.monitor_url">Monitor</dt><dd v-if="selected.monitor_script || selected.monitor_url">{{ selected.monitor_script || selected.monitor_url }}</dd>
          <dt v-if="selected.grace_minutes !== null && selected.grace_minutes !== undefined">Grace window</dt><dd v-if="selected.grace_minutes !== null && selected.grace_minutes !== undefined">{{ selected.grace_minutes }} minutes</dd>
          <dt v-if="selected.catch_up !== null && selected.catch_up !== undefined">Catch-up policy</dt><dd v-if="selected.catch_up !== null && selected.catch_up !== undefined">{{ selected.catch_up ? "Run missed job" : "Skip missed job" }}</dd>
        </dl>
        <button class="primary-button" type="button" @click="selected = null">Close</button>
      </div>
      </section>
    </div>

    <CronJobEditor
      v-if="editorOpen"
      :service="service"
      :is-new="editorIsNew"
      :job-id="editorJobId"
      @close="editorOpen = false"
      @saved="onEditorSaved"
    />
  </section>
</template>

<style scoped>
.cron-page { display: grid; gap: 16px; }
.cron-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.cron-heading h1 { margin: 0 0 6px; }
.cron-heading p { margin: 0; }
.cron-heading-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.cron-list { display: grid; gap: 12px; }
.cron-card { display: grid; gap: 12px; }
.cron-card-main { display: grid; grid-template-columns: minmax(0, 1fr) auto auto; gap: 8px 12px; width: 100%; padding: 0; border: 0; background: transparent; text-align: start; cursor: pointer; }
.cron-card-title { font-weight: 650; min-width: 0; overflow-wrap: anywhere; }
.cron-state { justify-self: start; padding: 3px 8px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface); font-size: var(--md-sys-typescale-label-small-font-size); }
.cron-state[data-state="active"] { border: 1px solid var(--hermes-status-success); }
.cron-state[data-state="error"] { border: 1px solid var(--hermes-status-error); }
.cron-state[data-state="running"], .cron-state[data-state="info"] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.cron-human { grid-column: 1 / -1; color: var(--md-sys-color-on-surface-variant); }
.cron-schedule { grid-column: 1 / -1; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--md-sys-color-on-surface-variant); }
.cron-next { grid-column: 1 / -1; font-size: var(--md-sys-typescale-body-small-font-size); }
.cron-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 8px; }
.cron-danger { color: var(--hermes-status-error); }
.cron-empty { padding: 28px; text-align: center; }
.cron-empty h2 { margin-top: 0; }
.cron-error { color: var(--hermes-status-error); }
.cron-notice { color: var(--hermes-status-success); }
.cron-dialog-scrim { position: fixed; inset: 0; z-index: 10; display: grid; place-items: center; padding: 16px; background: #0008; }
.cron-dialog { width: min(560px, 100%); max-height: min(80vh, 720px); overflow: auto; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container); color: var(--md-sys-color-on-surface); box-shadow: 0 18px 48px #0005; }
.cron-dialog-content { display: grid; gap: 16px; padding: 24px; }
.cron-dialog-content h2 { margin: 0; }
.cron-details { display: grid; grid-template-columns: minmax(120px, auto) minmax(0, 1fr); gap: 8px 12px; margin: 0; }
.cron-details dt { color: var(--md-sys-color-on-surface-variant); }
.cron-details dd { margin: 0; overflow-wrap: anywhere; }
@media (max-width: 600px) { .cron-heading { align-items: stretch; flex-direction: column; } .cron-card-main { grid-template-columns: minmax(0, 1fr) auto; } .cron-card-main .cron-state:nth-of-type(n+3) { grid-column: 1 / -1; } }
</style>
