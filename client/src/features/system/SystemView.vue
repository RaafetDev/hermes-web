<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import type { ActionStatusResponse, CheckpointsResponse, CredentialPoolProvider, CuratorResponse, DebugShareResponse, GatewayMigrationPlan, HookEntry, HookResponse, PortalResponse, SystemStatsResponse, SystemStatusResponse, UpdateCheckResponse, UpdateReceiptResponse } from "@hermes-web/shared/types";
import { HermesSystemService } from "../../services/system/systemService";
import { HermesApiError } from "../../services/http/httpClient";

const props = defineProps<{ service: HermesSystemService }>();
const stats = ref<SystemStatsResponse | null>(null);
const status = ref<SystemStatusResponse | null>(null);
const portal = ref<PortalResponse | null>(null);
const curator = ref<CuratorResponse | null>(null);
const credentials = ref<CredentialPoolProvider[]>([]);
const backupArchive = ref<string | null>(null);
const creatingBackup = ref(false);
const downloadingBackup = ref(false);
const selectedRestoreFile = ref<File | null>(null);
const restoreConfirmation = ref(false);
const debugShare = ref<DebugShareResponse | null>(null);
const shareRedact = ref(true);
const sharing = ref(false);
const credentialsLoaded = ref(false);
const checkpoints = ref<CheckpointsResponse | null>(null);
const hooks = ref<HookResponse | null>(null);
const updateInfo = ref<UpdateCheckResponse | null>(null);
const updateReceipt = ref<UpdateReceiptResponse | null>(null);
const migrationPlan = ref<GatewayMigrationPlan | null>(null);
const checkingUpdate = ref(false);
const updateConfirmation = ref(false);
const migrationConfirmation = ref(false);
const credentialProvider = ref("openrouter");
const credentialKey = ref("");
const credentialLabel = ref("");
const addingCredential = ref(false);
const pendingCredential = ref<{ provider: string; index: number } | null>(null);
const pendingHook = ref<HookEntry | null>(null);
const pruneConfirmation = ref(false);
const hookForm = ref({ event: "pre_tool_call", command: "", matcher: "", timeout: "", approve: true });
const creatingHook = ref(false);
const showHookForm = ref(false);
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
  const [hostResult, statusResult, portalResult, curatorResult, credentialsResult, checkpointsResult, hooksResult, migrationResult] = await Promise.allSettled([
    props.service.getHostStats(), props.service.getStatus(), props.service.getPortal(), props.service.getCurator(),
    props.service.getCredentials(), props.service.getCheckpoints(), props.service.getHooks(), props.service.getGatewayMigrationPlan()
  ]);
  if (generation !== requestGeneration) return;
  if (hostResult.status === "fulfilled") stats.value = hostResult.value;
  if (statusResult.status === "fulfilled") status.value = statusResult.value;
  if (portalResult.status === "fulfilled") portal.value = portalResult.value;
  if (curatorResult.status === "fulfilled") curator.value = curatorResult.value;
  if (credentialsResult.status === "fulfilled") { credentials.value = credentialsResult.value.providers ?? []; credentialsLoaded.value = true; }
  if (checkpointsResult.status === "fulfilled") checkpoints.value = checkpointsResult.value;
  if (hooksResult.status === "fulfilled") hooks.value = hooksResult.value;
  if (migrationResult.status === "fulfilled") migrationPlan.value = migrationResult.value;
  const failures = [hostResult, statusResult, portalResult, curatorResult, credentialsResult, checkpointsResult, hooksResult].filter(result => result.status === "rejected");
  if (failures.length === 7) {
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


async function checkForUpdate(force = false): Promise<void> {
  if (checkingUpdate.value) return;
  checkingUpdate.value = true;
  error.value = "";
  try {
    updateInfo.value = await props.service.checkForUpdate(force);
    notice.value = updateInfo.value.update_available
      ? "A Hermes update is available."
      : "Hermes update check completed.";
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not check for Hermes updates.";
  } finally { checkingUpdate.value = false; }
}

function receiptLines(value: UpdateReceiptResponse | null): string[] {
  if (!value || (!value.summary && !value.receipt)) return [];
  const full = value.receipt;
  const summary = value.summary;
  const lines = ["Update receipt"];
  const outcome = summary?.outcome ?? full?.outcome;
  if (outcome) lines.push(`Outcome: ${outcome}`);
  const from = full?.preUpdate?.version ?? full?.preUpdate?.sha?.slice(0, 8);
  const to = full?.postUpdate?.version ?? full?.postUpdate?.sha?.slice(0, 8) ?? summary?.postVersion;
  if (from || to) lines.push(`Version: ${from ?? "?"} → ${to ?? "?"}`);
  const fleet = full?.fleet?.map(item => `${item.profile ?? "?"}: ${item.state ?? "?"}`) ?? summary?.fleetStates ?? [];
  if (fleet.length) lines.push(`Fleet: ${fleet.join(", ")}`);
  for (const followup of full?.followups ?? summary?.followups ?? []) {
    if (followup.step) lines.push(`Follow-up owed: ${followup.step}${followup.reason ? ` — ${followup.reason}` : ""}`);
  }
  const action = full?.userAction ?? summary?.userAction;
  if (action) {
    const detail = [action.step, action.reason].filter((item): item is string => typeof item === "string" && !!item.trim()).join(" — ");
    lines.push(detail ? `Action required from you: ${detail}` : "Action required from you");
  }
  return lines;
}

async function trackBackgroundAction(
  label: string,
  start: () => Promise<{ ok?: boolean | null; name?: string | null; message?: string | null }>,
  afterFinish?: () => Promise<void>,
  rejectIfNotOk = false,
  onAccepted?: () => void
): Promise<void> {
  if (action.value) return;
  action.value = label;
  actionLog.value = null;
  error.value = "";
  notice.value = "";
  try {
    const started = await start();
    if (rejectIfNotOk && started.ok !== true) throw new Error(started.message || `${label} was rejected by the server.`);
    onAccepted?.();
    if (!started.name) throw new Error(`${label} started but the server did not return an action name.`);
    notice.value = `${label} started; tracking server progress.`;
    let consecutiveFailures = 0;
    while (!disposed) {
      await new Promise(resolve => setTimeout(resolve, 1500));
      if (disposed) break;
      try {
        const result = await props.service.getActionStatus(started.name);
        consecutiveFailures = 0;
        actionLog.value = result;
        if (result.running !== true) {
          if (result.exit_code === 0) notice.value = `${label} finished successfully.`;
          else error.value = result.exit_code == null ? `${label} finished; exit status unavailable.` : `${label} failed with exit code ${result.exit_code}.`;
          await afterFinish?.();
          break;
        }
      } catch (cause) {
        consecutiveFailures++;
        if (consecutiveFailures >= 5) throw cause;
      }
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `${label} failed.`;
  } finally { action.value = ""; }
}

function applyUpdate(): void {
  updateConfirmation.value = false;
  void trackBackgroundAction("Hermes update", () => props.service.applyUpdate(), async () => {
    try { updateReceipt.value = await props.service.getUpdateReceipt(); } catch { updateReceipt.value = null; }
    await load();
  });
}

function startMigration(): void {
  migrationConfirmation.value = false;
  if (!migrationPlan.value || migrationPlan.value.already_multiplexed || migrationPlan.value.blockers.length) return;
  void trackBackgroundAction("Gateway migration", () => props.service.startGatewayMigration(), async () => {
    migrationPlan.value = await props.service.getGatewayMigrationPlan();
    status.value = await props.service.getStatus();
  }, true);
}


async function createBackup(): Promise<void> {
  if (creatingBackup.value) return;
  creatingBackup.value = true;
  error.value = "";
  try {
    const result = await props.service.triggerBackup();
    backupArchive.value = result.archive ?? null;
    notice.value = result.archive ? "Backup creation started. Download will become available when the archive is ready." : "Backup request accepted, but the server did not return an archive path.";
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not start backup.";
  } finally { creatingBackup.value = false; }
}

type StreamSaveHandle = {
  createWritable(): Promise<{
    write(data: Uint8Array): Promise<void>;
    close(): Promise<void>;
    abort?(): Promise<void>;
  }>;
};
type WindowWithSavePicker = Window & {
  showSaveFilePicker?: (options: { suggestedName: string; types?: Array<{ description: string; accept: Record<string, string[]> }> }) => Promise<StreamSaveHandle>;
};

async function downloadBackup(): Promise<void> {
  const archive = backupArchive.value;
  if (!archive || downloadingBackup.value) return;
  const picker = (window as WindowWithSavePicker).showSaveFilePicker;
  if (!picker) {
    error.value = "This browser does not support streaming file downloads. Use a Chromium-based desktop browser to save large backup archives safely.";
    return;
  }
  const fileName = archive.split(/[\\/]/).pop() || "hermes-backup.zip";
  let handle: StreamSaveHandle;
  try {
    handle = await picker.call(window, {
      suggestedName: fileName,
      types: [{ description: "Hermes backup archive", accept: { "application/zip": [".zip"] } }]
    });
  } catch (cause) {
    if (cause instanceof DOMException && cause.name === "AbortError") return;
    error.value = cause instanceof Error ? cause.message : "Could not open the save dialog.";
    return;
  }
  downloadingBackup.value = true;
  error.value = "";
  try {
    let response: Response | null = null;
    for (let attempt = 0; attempt < 36; attempt++) {
      try {
        response = await props.service.downloadBackup(archive);
        break;
      } catch (cause) {
        if (!(cause instanceof HermesApiError) || cause.status !== 404) throw cause;
        notice.value = `Waiting for backup archive… ${attempt * 5}s`;
        if (attempt < 35) await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }
    if (!response?.body) throw new Error("Backup is still being created. Try downloading again shortly.");
    const writable = await handle.createWritable();
    const reader = response.body.getReader();
    try {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) await writable.write(value);
      }
      await writable.close();
    } catch (cause) {
      await writable.abort?.();
      throw cause;
    }
    notice.value = "Backup archive saved successfully.";
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Backup download failed.";
  } finally { downloadingBackup.value = false; }
}

function selectRestoreFile(event: Event): void {
  const target = event.target as HTMLInputElement;
  selectedRestoreFile.value = target.files?.[0] ?? null;
}

function startRestore(): void {
  const file = selectedRestoreFile.value;
  if (!file) return;
  restoreConfirmation.value = false;
  void trackBackgroundAction("Backup restore", () => props.service.importBackup(file, false), async () => {
    await load();
  }, true, () => { selectedRestoreFile.value = null; });
}

async function createDebugShare(): Promise<void> {
  if (sharing.value) return;
  sharing.value = true;
  error.value = "";
  try {
    debugShare.value = await props.service.runDebugShare(shareRedact.value);
    if (debugShare.value.ok) notice.value = "Debug share created.";
    else error.value = (debugShare.value.failures ?? []).join("; ") || "Debug share could not be created.";
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Debug share failed.";
  } finally { sharing.value = false; }
}

async function copyShareUrl(value: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(value);
    notice.value = "Share URL copied.";
  } catch {
    error.value = "Clipboard access is unavailable in this browser.";
  }
}

async function addCredential(): Promise<void> {
  if (addingCredential.value || !credentialKey.value.trim()) return;
  addingCredential.value = true;
  error.value = "";
  notice.value = "";
  try {
    await props.service.addCredential(credentialProvider.value.trim(), credentialKey.value, credentialLabel.value.trim() || undefined);
    credentialKey.value = "";
    credentialLabel.value = "";
    notice.value = "Credential added.";
    const result = await props.service.getCredentials();
    credentials.value = result.providers ?? [];
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not add credential.";
  } finally { addingCredential.value = false; }
}

async function confirmRemoveCredential(): Promise<void> {
  const pending = pendingCredential.value;
  if (!pending) return;
  action.value = "Credential removal";
  error.value = "";
  try {
    await props.service.removeCredential(pending.provider, pending.index);
    pendingCredential.value = null;
    notice.value = "Credential removed.";
    credentials.value = (await props.service.getCredentials()).providers ?? [];
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not remove credential.";
  } finally { action.value = ""; }
}

async function createHook(): Promise<void> {
  if (creatingHook.value || !hookForm.value.command.trim()) return;
  creatingHook.value = true;
  error.value = "";
  try {
    const timeout = hookForm.value.timeout.trim() ? Number.parseInt(hookForm.value.timeout, 10) || 30 : null;
    await props.service.createHook({
      event: hookForm.value.event,
      command: hookForm.value.command,
      matcher: hookForm.value.matcher.trim() || null,
      timeout,
      approve: hookForm.value.approve
    });
    hookForm.value = { ...hookForm.value, command: "", matcher: "", timeout: "" };
    notice.value = "Shell hook created.";
    hooks.value = await props.service.getHooks();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not create shell hook.";
  } finally { creatingHook.value = false; }
}

async function confirmDeleteHook(): Promise<void> {
  const pending = pendingHook.value;
  if (!pending?.event || !pending.command) return;
  action.value = "Hook deletion";
  error.value = "";
  try {
    await props.service.deleteHook(pending.event, pending.command);
    pendingHook.value = null;
    notice.value = "Shell hook deleted.";
    hooks.value = await props.service.getHooks();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not delete shell hook.";
  } finally { action.value = ""; }
}

async function confirmPruneCheckpoints(): Promise<void> {
  if (action.value) return;
  action.value = "Checkpoint pruning";
  actionLog.value = null;
  pruneConfirmation.value = false;
  error.value = "";
  try {
    const started = await props.service.pruneCheckpoints();
    if (started.name) {
      notice.value = "Checkpoint pruning started.";
      while (!disposed) {
        await new Promise(resolve => setTimeout(resolve, 1200));
        if (disposed) break;
        const result = await props.service.getActionStatus(started.name);
        actionLog.value = result;
        if (result.running !== true) {
          notice.value = result.exit_code === 0 ? "Checkpoint pruning finished successfully." : "Checkpoint pruning finished.";
          checkpoints.value = await props.service.getCheckpoints();
          break;
        }
      }
    } else {
      notice.value = "Checkpoint pruning request accepted.";
      checkpoints.value = await props.service.getCheckpoints();
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Checkpoint pruning failed.";
  } finally { action.value = ""; }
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

onMounted(() => { void load(); void checkForUpdate(false); });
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
    <section v-if="actionLog?.lines?.length" class="panel system-action-log" aria-label="System action log"><h2>System action log</h2><pre>{{ actionLog.lines.join("\n") }}</pre></section>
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





      <section class="system-section">
        <h2>Backup and restore</h2>
        <div class="panel">
          <div class="control-row">
            <button class="primary-button" type="button" :disabled="creatingBackup || !!action" @click="createBackup">{{ creatingBackup ? "Starting backup…" : "Create backup" }}</button>
            <button v-if="backupArchive" class="control" type="button" :disabled="downloadingBackup" @click="downloadBackup">{{ downloadingBackup ? "Downloading…" : "Download archive" }}</button>
          </div>
          <p v-if="backupArchive" class="muted">Archive: {{ backupArchive }}</p>
          <p class="muted">Large archives are streamed directly to a file. The download retries while the server is still preparing the archive.</p>
          <div class="system-divider"></div>
          <label class="system-field"><span>Restore from backup archive (maximum 100 MiB)</span><input type="file" accept=".zip,application/zip" @change="selectRestoreFile" /></label>
          <p v-if="selectedRestoreFile" class="muted">{{ selectedRestoreFile.name }} · {{ formatBytes(selectedRestoreFile.size) }}</p>
          <button class="control" type="button" :disabled="!selectedRestoreFile || !!action" @click="restoreConfirmation = true">Restore backup</button>
          <div v-if="restoreConfirmation" class="system-confirm" role="alertdialog" aria-label="Confirm backup restore">
            <p>This uploads the selected archive to the active profile with force=false. Restore may modify existing server data.</p>
            <div class="control-row"><button class="primary-button" type="button" :disabled="!!action" @click="startRestore">Confirm restore</button><button class="control" type="button" @click="restoreConfirmation = false">Cancel</button></div>
          </div>
        </div>
      </section>

      <section class="system-section">
        <h2>Debug share</h2>
        <div class="panel">
          <p class="muted">Generate a temporary diagnostic share. Redaction is enabled by default.</p>
          <label class="system-check"><input v-model="shareRedact" type="checkbox" /> Redact sensitive information</label>
          <button class="primary-button system-actions" type="button" :disabled="sharing" @click="createDebugShare">{{ sharing ? "Generating…" : "Generate debug share" }}</button>
          <div v-if="debugShare" class="system-debug-result">
            <span class="system-status" :data-state="debugShare.ok ? 'success' : 'error'">{{ debugShare.ok ? "Uploaded" : "Failed" }}</span>
            <span v-if="debugShare.redacted != null" class="muted">{{ debugShare.redacted ? "Redacted" : "Not redacted" }}</span>
            <span v-if="debugShare.auto_delete_seconds != null" class="muted">Auto-delete in {{ Math.floor(debugShare.auto_delete_seconds / 3600) }} hour(s)</span>
            <div v-for="(url, name) in debugShare.urls ?? {}" :key="name" class="system-list-row">
              <div><strong>{{ name }}</strong><a v-if="safeExternalUrl(url)" :href="safeExternalUrl(url)!" target="_blank" rel="noopener noreferrer">{{ url }}</a><span v-else>{{ url }}</span></div>
              <button class="control" type="button" @click="copyShareUrl(url)">Copy</button>
            </div>
            <p v-for="failure in debugShare.failures ?? []" :key="failure" class="system-error">{{ failure }}</p>
          </div>
        </div>
      </section>

      <section class="system-section">
        <h2>Operations</h2>
        <div class="panel">
          <p class="muted">Run server-side maintenance commands. Each operation reports its progress and final output from the dashboard action log.</p>
          <div class="system-operation-grid">
            <button class="control" type="button" :disabled="!!action" @click="trackBackgroundAction('Doctor', () => props.service.runDoctor(), undefined, true)">Run doctor</button>
            <button class="control" type="button" :disabled="!!action" @click="trackBackgroundAction('Security audit', () => props.service.runSecurityAudit())">Security audit</button>
            <button class="control" type="button" :disabled="!!action" @click="trackBackgroundAction('Prompt size', () => props.service.runPromptSize())">Prompt size</button>
            <button class="control" type="button" :disabled="!!action" @click="trackBackgroundAction('System dump', () => props.service.runDump())">System dump</button>
            <button class="control" type="button" :disabled="!!action" @click="trackBackgroundAction('Config migration', () => props.service.runConfigMigrate())">Config migration</button>
            <button class="control" type="button" :disabled="!!action" @click="trackBackgroundAction('Skills update', () => props.service.updateSkillsFromHub())">Update skills from Hub</button>
          </div>
        </div>
      </section>

      <section v-if="updateInfo" class="system-section">
        <h2>Hermes update</h2>
        <div class="panel">
          <div class="system-card-heading"><strong>{{ updateInfo.current_version || stats?.hermes_version || "Current version unknown" }}</strong><span class="system-status" :data-state="updateInfo.update_available ? 'warning' : 'success'">{{ updateInfo.update_available ? "Update available" : "Up to date" }}</span></div>
          <p v-if="updateInfo.message" class="muted">{{ updateInfo.message }}</p>
          <p v-if="updateInfo.behind != null" class="muted">{{ updateInfo.behind }} commit(s) behind</p>
          <p v-if="updateInfo.install_method" class="muted">Install method: {{ updateInfo.install_method }}</p>
          <code v-if="updateInfo.update_command" class="system-command">{{ updateInfo.update_command }}</code>
          <div class="control-row system-actions">
            <button class="control" type="button" :disabled="checkingUpdate" @click="checkForUpdate(true)">{{ checkingUpdate ? "Checking…" : "Check again" }}</button>
            <button v-if="updateInfo.update_available && updateInfo.can_apply" class="primary-button" type="button" :disabled="!!action" @click="updateConfirmation = true">Update now</button>
          </div>
          <div v-if="updateConfirmation" class="system-confirm" role="alertdialog" aria-label="Confirm Hermes update">
            <p>Apply the Hermes update now? This starts a server-side update action.</p>
            <div class="control-row"><button class="primary-button" type="button" :disabled="!!action" @click="applyUpdate">Confirm update</button><button class="control" type="button" @click="updateConfirmation = false">Cancel</button></div>
          </div>
          <div v-if="receiptLines(updateReceipt).length" class="system-receipt"><strong>Last update receipt</strong><p v-for="line in receiptLines(updateReceipt)" :key="line">{{ line }}</p></div>
        </div>
      </section>

      <section v-if="migrationPlan" class="system-section">
        <h2>Gateway migration</h2>
        <div class="panel">
          <p class="muted">Review the backend preflight plan before migrating the gateway to multiplexed profile serving.</p>
          <div class="system-info-grid compact">
            <div><span class="muted">Automatic eligibility</span><strong>{{ migrationPlan.eligible ? "Yes" : "No" }}</strong></div>
            <div><span class="muted">Already multiplexed</span><strong>{{ migrationPlan.already_multiplexed ? "Yes" : "No" }}</strong></div>
            <div><span class="muted">Interrupted migration</span><strong>{{ migrationPlan.interrupted ? "Yes" : "No" }}</strong></div>
          </div>
          <div v-if="migrationPlan.profiles.length || migrationPlan.live_served?.length" class="system-platforms">
            <div v-for="(profile, index) in migrationPlan.profiles" :key="profile.profile ?? index"><span>{{ profile.profile || "Unnamed profile" }}</span><span class="muted">{{ profile.home || profile.runtime_home || "Home unavailable" }}</span></div>
            <div v-if="!migrationPlan.profiles.length" class="muted">Live served: {{ migrationPlan.live_served?.join(" · ") }}</div>
          </div>
          <div v-if="migrationPlan.blockers.length" class="system-plan-list"><strong class="system-error">Blockers</strong><p v-for="item in migrationPlan.blockers" :key="item">{{ item }}</p></div>
          <div v-if="migrationPlan.notices.length" class="system-plan-list"><strong>Notices</strong><p v-for="item in migrationPlan.notices" :key="item">{{ item }}</p></div>
          <code v-if="migrationPlan.command" class="system-command">{{ migrationPlan.command }}</code>
          <button v-if="!migrationPlan.already_multiplexed && !migrationPlan.blockers.length" class="primary-button system-actions" type="button" :disabled="!!action" @click="migrationConfirmation = true">Start migration</button>
          <div v-if="migrationConfirmation" class="system-confirm" role="alertdialog" aria-label="Confirm gateway migration">
            <p>Start the gateway migration using the backend's reviewed plan? This is a server-side operation.</p>
            <div class="control-row"><button class="primary-button" type="button" :disabled="!!action" @click="startMigration">Confirm migration</button><button class="control" type="button" @click="migrationConfirmation = false">Cancel</button></div>
          </div>
        </div>
      </section>

      <section class="system-section">
        <h2>Credential pool</h2>
        <div class="panel">
          <p class="muted">Add provider API keys to the server credential pool. Existing secrets are never returned in full.</p>
          <div class="system-form-grid">
            <label class="system-field"><span>Provider</span><input v-model="credentialProvider" class="field-input" autocomplete="off" /></label>
            <label class="system-field"><span>API key</span><input v-model="credentialKey" class="field-input" type="password" autocomplete="new-password" /></label>
            <label class="system-field"><span>Label (optional)</span><input v-model="credentialLabel" class="field-input" autocomplete="off" /></label>
          </div>
          <button class="primary-button" type="button" :disabled="addingCredential || !credentialKey.trim()" @click="addCredential">{{ addingCredential ? "Adding…" : "Add credential" }}</button>
          <div v-if="pendingCredential" class="system-confirm" role="alertdialog" aria-label="Confirm credential removal">
            <p>Remove credential {{ pendingCredential.provider }} #{{ pendingCredential.index }}?</p>
            <div class="control-row"><button class="primary-button" type="button" :disabled="!!action" @click="confirmRemoveCredential">Remove</button><button class="control" type="button" @click="pendingCredential = null">Cancel</button></div>
          </div>
          <div v-if="credentials.length" class="system-list">
            <div v-for="provider in credentials" :key="provider.provider ?? 'unknown'" class="system-list-group">
              <strong>{{ provider.provider ?? "Unknown provider" }}</strong>
              <div v-for="(entry, entryIndex) in provider.entries ?? []" :key="`${provider.provider ?? 'provider'}-${entry.index ?? entryIndex}`" class="system-list-row">
                <div><span>{{ entry.label || "Credential" }}</span><small class="muted">{{ entry.token_preview || "Secret hidden" }} · {{ entry.auth_type || "API key" }} · {{ entry.last_status || "Status unknown" }}</small></div>
                <button class="control" type="button" :disabled="!!action" @click="pendingCredential = { provider: provider.provider ?? '', index: entry.index ?? 0 }">Remove</button>
              </div>
            </div>
          </div>
          <p v-if="!credentialsLoaded" class="muted">Credential pool data is unavailable.</p>
          <p v-else-if="!credentials.length" class="muted">No credentials are configured in the pool.</p>
        </div>
      </section>

      <section v-if="checkpoints" class="system-section">
        <h2>Checkpoints</h2>
        <div class="panel">
          <div class="system-card-heading"><strong>{{ checkpoints.sessions?.length ?? 0 }} session(s)</strong><span class="muted">{{ formatBytes(checkpoints.total_bytes) }} total</span></div>
          <div v-if="checkpoints.sessions?.length" class="system-list">
            <div v-for="(item, itemIndex) in checkpoints.sessions" :key="`${item.session ?? 'checkpoint'}-${itemIndex}`" class="system-list-row"><div><strong>{{ item.session || "Unknown session" }}</strong><small class="muted">{{ item.files ?? 0 }} file(s) · {{ formatBytes(item.bytes) }}</small></div></div>
          </div>
          <p v-else class="muted">No checkpoints found.</p>
          <div v-if="pruneConfirmation" class="system-confirm" role="alertdialog" aria-label="Confirm checkpoint pruning">
            <p>Prune stored checkpoints? This removes checkpoint data from the server.</p>
            <div class="control-row"><button class="primary-button" type="button" :disabled="!!action" @click="confirmPruneCheckpoints">Confirm prune</button><button class="control" type="button" @click="pruneConfirmation = false">Cancel</button></div>
          </div>
          <button class="control" type="button" :disabled="!checkpoints.sessions?.length || !!action" @click="pruneConfirmation = true">Prune checkpoints</button>
        </div>
      </section>

      <section v-if="hooks" class="system-section">
        <div class="system-card-heading"><h2>Shell hooks</h2><button class="control" type="button" @click="showHookForm = !showHookForm">{{ showHookForm ? "Close" : "New hook" }}</button></div>
        <div v-if="showHookForm" class="panel system-hook-form">
          <label class="system-field"><span>Event</span><input v-model="hookForm.event" class="field-input" list="system-hook-events" /><datalist id="system-hook-events"><option v-for="event in hooks.valid_events ?? []" :key="event" :value="event" /></datalist></label>
          <label class="system-field"><span>Command</span><input v-model="hookForm.command" class="field-input" autocomplete="off" /></label>
          <label class="system-field"><span>Matcher (optional)</span><input v-model="hookForm.matcher" class="field-input" /></label>
          <label class="system-field"><span>Timeout seconds (optional)</span><input v-model="hookForm.timeout" class="field-input" type="number" min="1" /></label>
          <label class="system-check"><input v-model="hookForm.approve" type="checkbox" /> Approve this command</label>
          <p class="system-error">Shell hooks execute commands on the host. Only add commands you trust.</p>
          <button class="primary-button" type="button" :disabled="creatingHook || !hookForm.command.trim()" @click="createHook">{{ creatingHook ? "Creating…" : "Create hook" }}</button>
        </div>
        <div v-if="pendingHook" class="panel system-confirm" role="alertdialog" aria-label="Confirm shell hook deletion">
          <p>Delete hook <strong>{{ pendingHook.command }}</strong> for event {{ pendingHook.event }}?</p>
          <div class="control-row"><button class="primary-button" type="button" :disabled="!!action" @click="confirmDeleteHook">Delete hook</button><button class="control" type="button" @click="pendingHook = null">Cancel</button></div>
        </div>
        <div v-if="hooks.hooks?.length" class="system-hook-list">
          <article v-for="(hook, index) in hooks.hooks" :key="hook.event + ':' + hook.command + ':' + index" class="panel system-hook">
            <div><strong>{{ hook.command || "Unknown command" }}</strong><small class="muted">{{ hook.event }}{{ hook.matcher ? " · " + hook.matcher : "" }}</small><small class="muted">{{ hook.executable === false ? "Not executable" : "Executable" }} · {{ hook.allowed ? "Approved" : "Not approved" }}{{ hook.timeout ? " · " + hook.timeout + "s" : "" }}</small></div>
            <button class="control" type="button" :disabled="!!action" @click="pendingHook = hook">Delete</button>
          </article>
        </div>
        <p v-else class="panel muted">No shell hooks configured.</p>
      </section>

      <div v-if="!stats && !status && !portal && !curator && !checkpoints && !hooks && !credentials.length" class="panel system-state">No System data is currently available.</div>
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
.system-form-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(170px, 1fr)); gap: 12px; margin: 14px 0; }
.system-field { display: grid; gap: 6px; min-width: 0; color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-medium-font-size); }
.system-list, .system-hook-list { display: grid; gap: 10px; margin-top: 16px; }
.system-list-group { display: grid; gap: 8px; padding-top: 12px; border-top: 1px solid var(--md-sys-color-outline-variant); }
.system-list-row, .system-hook { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.system-list-row > div, .system-hook > div { display: grid; gap: 4px; min-width: 0; }
.system-list-row small, .system-hook small { overflow-wrap: anywhere; }
.system-confirm { margin-top: 14px; border-color: var(--hermes-status-warning); }
.system-hook-form { display: grid; gap: 12px; }
.system-check { display: flex; align-items: center; gap: 8px; }
.system-hook { padding: 14px; }
.system-command { display: block; margin-top: 12px; padding: 10px; border-radius: var(--hermes-shape-small); background: var(--md-sys-color-surface-container-low); overflow-wrap: anywhere; }
.system-plan-list { margin-top: 14px; }
.system-plan-list p { margin: 6px 0; }
.system-receipt { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--md-sys-color-outline-variant); }
.system-receipt p { margin: 6px 0; color: var(--md-sys-color-on-surface-variant); }
.system-operation-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(150px, 1fr)); gap: 10px; margin-top: 14px; }
.system-divider { height: 1px; margin: 16px 0; background: var(--md-sys-color-outline-variant); }
.system-debug-result { display: grid; gap: 10px; margin-top: 14px; }
.system-debug-result a { color: var(--md-sys-color-primary); overflow-wrap: anywhere; }\n.system-command { display: block; margin-top: 12px; padding: 10px; border-radius: var(--hermes-shape-small); background: var(--md-sys-color-surface-container-low); overflow-wrap: anywhere; }\n.system-plan-list { margin-top: 14px; }\n.system-plan-list p { margin: 6px 0; }\n.system-receipt { margin-top: 14px; padding-top: 12px; border-top: 1px solid var(--md-sys-color-outline-variant); }\n.system-receipt p { margin: 6px 0; color: var(--md-sys-color-on-surface-variant); }
.system-action-log pre { max-height: 260px; overflow: auto; margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--md-sys-color-on-surface-variant); font: inherit; }
@media (max-width: 520px) { .system-heading { align-items: flex-start; } }
</style>
