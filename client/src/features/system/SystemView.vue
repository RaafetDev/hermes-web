<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import type { ActionStatusResponse, CuratorResponse, PortalResponse, SystemStatsResponse, SystemStatusResponse } from "@hermes-web/shared/types";
import { HermesSystemService } from "../../services/system/systemService";

const props = defineProps<{ service: HermesSystemService }>();
const stats = ref<SystemStatsResponse | null>(null);
const status = ref<SystemStatusResponse | null>(null);
const portal = ref<PortalResponse | null>(null);
const curator = ref<CuratorResponse | null>(null);
const loading = ref(true);
const refreshing = ref(false);
const error = ref("");
const notice = ref("");
const action = ref("");
const actionLog = ref<ActionStatusResponse | null>(null);
let disposed = false;
let requestGeneration = 0;

const gatewayRunning = computed(() => status.value?.gateway_running === true);
const curatorState = computed(() => {
  if (curator.value?.enabled !== true) return "Disabled";
  return curator.value.paused === true ? "Paused" : "Active";
});

function formatBytes(value?: number | null): string {
  if (value == null || !Number.isFinite(value)) return "Unavailable";
  if (value < 1024) return `${value} B`;
  const units = ["KB", "MB", "GB", "TB"];
  let amount = value / 1024;
  let index = 0;
  while (amount >= 1024 && index < units.length - 1) { amount /= 1024; index++; }
  return `${amount.toFixed(1)} ${units[index]}`;
}

function formatDuration(seconds?: number | null): string {
  if (seconds == null || !Number.isFinite(seconds) || seconds < 0) return "Unavailable";
  const total = Math.floor(seconds);
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  return days ? `${days}d ${hours}h ${minutes}m` : hours ? `${hours}h ${minutes}m` : `${minutes}m`;
}

function safeExternalUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch { return null; }
}

function percent(value?: number | null): string {
  return value == null || !Number.isFinite(value) ? "Unavailable" : `${Math.round(value)}%`;
}

async function load(): Promise<void> {
  const generation = ++requestGeneration;
  loading.value = !stats.value && !status.value;
  refreshing.value = true;
  error.value = "";
  const [hostResult, statusResult, portalResult, curatorResult] = await Promise.allSettled([
    props.service.getHostStats(), props.service.getStatus(), props.service.getPortal(), props.service.getCurator()
  ]);
  if (generation !== requestGeneration) return;
  if (hostResult.status === "fulfilled") stats.value = hostResult.value;
  if (statusResult.status === "fulfilled") status.value = statusResult.value;
  if (portalResult.status === "fulfilled") portal.value = portalResult.value;
  if (curatorResult.status === "fulfilled") curator.value = curatorResult.value;
  const failures = [hostResult, statusResult, portalResult, curatorResult].filter(result => result.status === "rejected");
  if (failures.length === 4) {
    error.value = failures[0]?.status === "rejected" && failures[0].reason instanceof Error
      ? failures[0].reason.message : "System endpoints are unavailable.";
  } else if (failures.length) {
    error.value = `${failures.length} System section(s) could not be refreshed; available data is shown.`;
  }
  loading.value = false;
  refreshing.value = false;
}

async function perform(name: string, task: () => Promise<unknown>, reload: () => Promise<unknown>): Promise<void> {
  if (action.value) return;
  action.value = name;
  actionLog.value = null;
  notice.value = "";
  error.value = "";
  try {
    await task();
    notice.value = `${name} completed.`;
    await reload();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `${name} failed.`;
  } finally {
    action.value = "";
  }
}

function gatewayAction(name: "Start" | "Stop" | "Restart"): void {
  const operation = name === "Start" ? () => props.service.startGateway()
    : name === "Stop" ? () => props.service.stopGateway() : () => props.service.restartGateway();
  void perform(`Gateway ${name.toLowerCase()}`, operation, () => props.service.getStatus().then(value => { status.value = value; }));
}

function toggleCurator(): void {
  const paused = curator.value?.paused === true;
  void perform(paused ? "Curator resume" : "Curator pause",
    () => props.service.setCuratorPaused(!paused),
    () => props.service.getCurator().then(value => { curator.value = value; }));
}

async function runCurator(): Promise<void> {
  if (action.value) return;
  action.value = "Curator run";
  actionLog.value = null;
  notice.value = "";
  error.value = "";
  try {
    const started = await props.service.runCurator();
    if (!started.name) {
      notice.value = "Curator run request accepted by the server.";
      return;
    }
    notice.value = "Curator run started; waiting for the server action to finish.";
    while (!disposed) {
      await new Promise(resolve => setTimeout(resolve, 1200));
      if (disposed) break;
      const result = await props.service.getActionStatus(started.name);
      actionLog.value = result;
      if (result.running !== true) {
        notice.value = result.exit_code === 0
          ? "Curator run finished successfully."
          : result.exit_code == null ? "Curator run finished." : `Curator run finished with exit code ${result.exit_code}.`;
        await props.service.getCurator().then(value => { curator.value = value; });
        break;
      }
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Curator run failed.";
  } finally {
    action.value = "";
  }
}

onMounted(() => { void load(); });
onUnmounted(() => { disposed = true; requestGeneration++; });
</script>

<template>
  <section class="system-page">
    <header class="system-heading">
      <div><h1>System</h1><p class="muted">Host diagnostics and live Hermes service controls</p></div>
      <button class="control" type="button" :disabled="refreshing" @click="load">{{ refreshing ? "Refreshing…" : "Refresh" }}</button>
    </header>

    <p v-if="notice" class="system-notice" role="status">{{ notice }}</p>
    <p v-if="error" class="system-error" role="alert">{{ error }}</p>
    <section v-if="actionLog?.lines?.length" class="panel system-action-log" aria-label="Curator action log"><h2>Curator action log</h2><pre>{{ actionLog.lines.join("\\n") }}</pre></section>
    <div v-if="loading" class="panel system-state" aria-live="polite">Loading system information…</div>

    <template v-else>
      <section v-if="stats" class="system-section">
        <h2>Host</h2>
        <div class="panel">
          <div class="system-info-grid">
            <div v-if="stats.os"><span class="muted">Operating system</span><strong>{{ stats.os }}{{ stats.os_release ? ` ${stats.os_release}` : "" }}</strong></div>
            <div v-if="stats.arch"><span class="muted">Architecture</span><strong>{{ stats.arch }}</strong></div>
            <div v-if="stats.hostname"><span class="muted">Hostname</span><strong>{{ stats.hostname }}</strong></div>
            <div v-if="stats.python_version"><span class="muted">Python</span><strong>{{ stats.python_version }}{{ stats.python_impl ? ` (${stats.python_impl})` : "" }}</strong></div>
            <div v-if="stats.hermes_version"><span class="muted">Hermes version</span><strong>{{ stats.hermes_version }}</strong></div>
            <div v-if="stats.uptime_seconds != null"><span class="muted">Uptime</span><strong>{{ formatDuration(stats.uptime_seconds) }}</strong></div>
          </div>
          <div class="system-metrics">
            <article v-if="stats.cpu_percent != null" class="system-metric"><span>CPU</span><strong>{{ percent(stats.cpu_percent) }}</strong><small>{{ stats.cpu_count ?? "—" }} cores</small><div class="system-meter"><i :style="{ width: `${Math.max(0, Math.min(100, stats.cpu_percent))}%` }"></i></div></article>
            <article v-if="stats.memory?.percent != null" class="system-metric"><span>Memory</span><strong>{{ percent(stats.memory.percent) }}</strong><small>{{ formatBytes(stats.memory.used) }} / {{ formatBytes(stats.memory.total) }}</small><div class="system-meter"><i :style="{ width: `${Math.max(0, Math.min(100, stats.memory.percent))}%` }"></i></div></article>
            <article v-if="stats.disk?.percent != null" class="system-metric"><span>Disk</span><strong>{{ percent(stats.disk.percent) }}</strong><small>{{ formatBytes(stats.disk.used) }} / {{ formatBytes(stats.disk.total) }}</small><div class="system-meter"><i :style="{ width: `${Math.max(0, Math.min(100, stats.disk.percent))}%` }"></i></div></article>
          </div>
          <div v-if="stats.load_avg?.length" class="system-subdetail"><span class="muted">Load average</span><strong>{{ stats.load_avg.map(value => value.toFixed(2)).join(" · ") }}</strong></div>
          <div v-if="stats.process" class="system-subdetail"><span class="muted">Hermes process</span><strong>PID {{ stats.process.pid ?? "—" }} · {{ formatBytes(stats.process.rss) }} RSS · {{ stats.process.num_threads ?? "—" }} threads</strong></div>
        </div>
      </section>

      <section v-if="status" class="system-section">
        <h2>Gateway</h2>
        <div class="panel">
          <div class="system-card-heading"><span class="system-status" :data-state="gatewayRunning ? 'success' : 'error'">{{ gatewayRunning ? "Running" : "Stopped" }}</span><span class="muted">{{ status.version ?? "Version unavailable" }}</span></div>
          <div class="system-info-grid compact">
            <div v-if="status.active_sessions != null"><span class="muted">Active sessions</span><strong>{{ status.active_sessions }}</strong></div>
            <div v-if="status.gateway_pid != null"><span class="muted">Gateway PID</span><strong>{{ status.gateway_pid }}</strong></div>
            <div v-if="status.auth_required != null"><span class="muted">Authentication required</span><strong>{{ status.auth_required ? "Yes" : "No" }}</strong></div>
          </div>
          <div v-if="status.gateway_platforms && Object.keys(status.gateway_platforms).length" class="system-platforms">
            <div v-for="(platform, name) in status.gateway_platforms" :key="name"><span>{{ name }}</span><span class="system-status" :data-state="['connected','running','ready'].includes((platform?.state ?? '').toLowerCase()) ? 'success' : ['error','disconnected','failed'].includes((platform?.state ?? '').toLowerCase()) ? 'error' : 'neutral'">{{ platform?.state ?? "Unknown" }}</span></div>
          </div>
          <div class="control-row system-actions">
            <button v-if="!gatewayRunning" class="primary-button" type="button" :disabled="!!action" @click="gatewayAction('Start')">{{ action === "Gateway start" ? "Starting…" : "Start gateway" }}</button>
            <template v-else>
              <button class="primary-button" type="button" :disabled="!!action" @click="gatewayAction('Restart')">{{ action === "Gateway restart" ? "Restarting…" : "Restart gateway" }}</button>
              <button class="control" type="button" :disabled="!!action" @click="gatewayAction('Stop')">{{ action === "Gateway stop" ? "Stopping…" : "Stop gateway" }}</button>
            </template>
          </div>
        </div>
      </section>

      <section v-if="portal" class="system-section">
        <h2>Portal</h2>
        <div class="panel">
          <div class="system-card-heading"><span class="system-status" :data-state="portal.logged_in ? 'success' : 'warning'">{{ portal.logged_in ? "Logged in" : "Not logged in" }}</span><span v-if="portal.provider" class="muted">{{ portal.provider }}</span></div>
          <div v-if="portal.features?.length" class="system-platforms">
            <div v-for="(feature, index) in portal.features" :key="feature.label ?? index"><span>{{ feature.label ?? "Feature routing" }}</span><span>{{ feature.state ?? "—" }}</span></div>
          </div>
          <a v-if="safeExternalUrl(portal.subscription_url)" class="system-link" :href="safeExternalUrl(portal.subscription_url)!" target="_blank" rel="noopener noreferrer">Manage subscription ↗</a>
        </div>
      </section>

      <section v-if="curator" class="system-section">
        <h2>Curator</h2>
        <div class="panel">
          <div class="system-card-heading"><span class="system-status" :data-state="curator.enabled !== true ? 'error' : curator.paused ? 'warning' : 'success'">{{ curatorState }}</span><span v-if="curator.interval_hours != null" class="muted">Every {{ curator.interval_hours }} hours</span></div>
          <div class="system-info-grid compact">
            <div><span class="muted">Last run</span><strong>{{ curator.last_run_at ?? "Never run" }}</strong></div>
            <div v-if="curator.min_idle_hours != null"><span class="muted">Minimum idle</span><strong>{{ curator.min_idle_hours }} hours</strong></div>
            <div v-if="curator.stale_after_days != null"><span class="muted">Stale after</span><strong>{{ curator.stale_after_days }} days</strong></div>
            <div v-if="curator.archive_after_days != null"><span class="muted">Archive after</span><strong>{{ curator.archive_after_days }} days</strong></div>
          </div>
          <div v-if="curator.enabled" class="control-row system-actions">
            <button class="control" type="button" :disabled="!!action" @click="toggleCurator">{{ curator.paused ? "Resume curator" : "Pause curator" }}</button>
            <button class="primary-button" type="button" :disabled="!!action" @click="runCurator">{{ action === "Curator run" ? "Starting…" : "Run now" }}</button>
          </div>
        </div>
      </section>

      <div v-if="!stats && !status && !portal && !curator" class="panel system-state">No System data is currently available.</div>
    </template>
  </section>
</template>

<style scoped>
.system-page { display: grid; gap: 18px; }
.system-heading, .system-card-heading { display: flex; align-items: center; justify-content: space-between; gap: 14px; }
.system-heading h1 { margin: 0 0 4px; font-size: var(--md-sys-typescale-headline-medium-font-size); }
.system-heading p { margin: 0; }
.system-section { display: grid; gap: 10px; }
.system-section > h2 { margin: 0; font-size: var(--md-sys-typescale-title-large-font-size); }
.system-info-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 16px; }
.system-info-grid > div, .system-metric { display: grid; gap: 4px; min-width: 0; }
.system-info-grid strong, .system-subdetail strong { overflow-wrap: anywhere; font-weight: 600; }
.system-info-grid.compact { margin-top: 16px; }
.system-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(160px, 1fr)); gap: 12px; margin-top: 20px; }
.system-metric { padding: 14px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-low); }
.system-metric > span { color: var(--md-sys-color-on-surface-variant); }
.system-metric > strong { font-size: 24px; }
.system-metric > small { color: var(--md-sys-color-on-surface-variant); }
.system-meter { height: 6px; overflow: hidden; border-radius: 999px; background: var(--md-sys-color-surface-container-highest); }
.system-meter i { display: block; height: 100%; border-radius: inherit; background: var(--md-sys-color-primary); }
.system-subdetail { display: flex; justify-content: space-between; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
.system-status { display: inline-flex; align-items: center; padding: 5px 11px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); font-size: var(--md-sys-typescale-label-medium-font-size); }
.system-status[data-state="success"] { color: var(--hermes-status-success); }
.system-status[data-state="warning"] { color: var(--hermes-status-warning); }
.system-status[data-state="error"] { color: var(--hermes-status-error); }
.system-platforms { display: grid; gap: 8px; margin-top: 16px; padding-top: 14px; border-top: 1px solid var(--md-sys-color-outline-variant); }
.system-platforms > div { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.system-actions { margin-top: 18px; }
.system-link { display: inline-flex; margin-top: 16px; color: var(--md-sys-color-primary); text-decoration: none; }
.system-link:hover { text-decoration: underline; }
.system-notice { color: var(--hermes-status-success); }
.system-error { color: var(--hermes-status-error); }
.system-state { color: var(--md-sys-color-on-surface-variant); }
.system-action-log pre { max-height: 260px; overflow: auto; margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--md-sys-color-on-surface-variant); font: inherit; }
@media (max-width: 520px) { .system-heading { align-items: flex-start; } }
</style>
