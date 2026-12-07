<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { HermesSystemService } from "../../services/system/systemService";
import { HermesApiError } from "../../services/http/httpClient";
import { formatUpdateReceiptLines } from "@hermes-web/shared/types";
import type { SystemStatsResponse, SystemStatusResponse, SystemUpdateCheckResponse, SystemPortalResponse, SystemCuratorResponse, SystemGatewayMigrationPlan, SystemCredentialPoolProvider, SystemCredentialPoolEntry, SystemCheckpointsResponse, SystemHooksResponse, SystemHookEntry, SystemDebugShareResponse } from "@hermes-web/shared/types";

const props = defineProps<{ service: HermesSystemService }>();
const stats = ref<SystemStatsResponse | null>(null);
const status = ref<SystemStatusResponse | null>(null);
const update = ref<SystemUpdateCheckResponse | null>(null);
const portal = ref<SystemPortalResponse | null>(null);
const curator = ref<SystemCuratorResponse | null>(null);
const migrationPlan = ref<SystemGatewayMigrationPlan | null>(null);
const credentials = ref<SystemCredentialPoolProvider[]>([]);
const checkpoints = ref<SystemCheckpointsResponse | null>(null);
const hooks = ref<SystemHooksResponse | null>(null);
const hookEvent = ref("pre_tool_call");
const hookCommand = ref("");
const hookMatcher = ref("");
const hookTimeout = ref("");
const hookApprove = ref(true);
const hookBusy = ref(false);
const hookRemoveTarget = ref<{ event: string; command: string } | null>(null);
const pruneConfirmOpen = ref(false);
const pruneBusy = ref(false);
const shareRedact = ref(true);
const sharing = ref(false);
const debugShare = ref<SystemDebugShareResponse | null>(null);
const shareMessage = ref("");
const backupArchive = ref<string | null>(null);
const backupTriggering = ref(false);
const backupDownloading = ref(false);
const backupMessage = ref("");
const restoreFile = ref<File | null>(null);
const restoreFileInput = ref<HTMLInputElement | null>(null);
const restoreConfirmOpen = ref(false);
const restoring = ref(false);
const restoreMessage = ref("");
const credentialProvider = ref("openrouter");
const credentialKey = ref("");
const credentialLabel = ref("");
const credentialBusy = ref(false);
const credentialRemoveTarget = ref<{ provider: string; index: number; label: string } | null>(null);
const curatorRunStarting = ref(false);
const operationStarting = ref<string | null>(null);
const actionProgress = ref<{ name: string; phase: "running" | "succeeded" | "failed"; lines: string[]; exitCode: number | null; error: string | null } | null>(null);
let actionGeneration = 0;
const migrationSupported = ref<boolean | null>(null);
const migrationConfirmOpen = ref(false);
const migrationStarting = ref(false);
const migrationMessage = ref("");
const curatorBusy = ref(false);
const gatewayAction = ref<"start" | "stop" | "restart" | null>(null);
const loading = ref(false);
const checkingUpdate = ref(false);
const error = ref("");
const updateMessage = ref("");
const updateConfirmOpen = ref(false);
const updateStarting = ref(false);
let generation = 0;

const gatewayLabel = computed(() => status.value?.gateway_running === true ? "Running" : "Stopped");

function bytes(value: number | null | undefined): string {
  if (value == null || !Number.isFinite(value)) return "—";
  const units = ["B", "KB", "MB", "GB", "TB"];
  let amount = value, unit = 0;
  while (Math.abs(amount) >= 1024 && unit < units.length - 1) { amount /= 1024; unit++; }
  return `${amount.toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}
function duration(value: number | null | undefined): string {
  if (value == null || value < 0 || !Number.isFinite(value)) return "—";
  const total = Math.floor(value), days = Math.floor(total / 86400), hours = Math.floor(total % 86400 / 3600), minutes = Math.floor(total % 3600 / 60);
  return [days ? `${days}d` : "", hours ? `${hours}h` : "", `${minutes}m`].filter(Boolean).join(" ");
}
function metric(value: number | null | undefined): string { return value == null ? "—" : `${Math.trunc(value)}%`; }
function pressureLabel(value: string | null | undefined): string {
  if (!value) return "Not reported";
  return value === "unknown" ? "Unknown (sample unavailable or stale)" : value;
}

async function load(): Promise<void> {
  const current = ++generation;
  loading.value = true;
  error.value = "";
  const [host, gateway, portalResult, curatorResult, migrationResult, credentialResult, checkpointsResult, hooksResult, updateCheck] = await Promise.allSettled([
    props.service.getSystemStats(), props.service.getStatus(), props.service.getPortal(), props.service.getCurator(), props.service.getGatewayMigrationPlan(), props.service.getCredentialPool(), props.service.getCheckpoints(), props.service.getHooks(), props.service.checkForUpdate(false)
  ]);
  if (current !== generation) return;
  if (host.status === "fulfilled") stats.value = host.value;
  if (gateway.status === "fulfilled") status.value = gateway.value;
  if (portalResult.status === "fulfilled") portal.value = portalResult.value;
  if (curatorResult.status === "fulfilled") curator.value = curatorResult.value;
  if (migrationResult.status === "fulfilled") {
    migrationPlan.value = migrationResult.value;
    migrationSupported.value = true;
  } else if (migrationResult.reason instanceof HermesApiError && [404, 405].includes(migrationResult.reason.status)) {
    migrationPlan.value = null;
    migrationSupported.value = false;
  } else {
    migrationSupported.value = null;
  }
  if (credentialResult.status === "fulfilled") credentials.value = credentialResult.value.providers ?? [];
  if (checkpointsResult.status === "fulfilled") checkpoints.value = checkpointsResult.value;
  if (hooksResult.status === "fulfilled") hooks.value = hooksResult.value;
  if (updateCheck.status === "fulfilled") update.value = updateCheck.value;
  const failures = [host, gateway].filter((result) => result.status === "rejected");
  if (failures.length === 2 && !stats.value && !status.value) {
    error.value = failures.map(result => result.status === "rejected" ? result.reason instanceof Error ? result.reason.message : "Request failed" : "").join("; ");
  }
  loading.value = false;
}
async function applyUpdate(): Promise<void> {
  if (updateStarting.value) return;
  updateStarting.value = true;
  updateConfirmOpen.value = false;
  updateMessage.value = "";
  error.value = "";
  try {
    const result = await props.service.updateHermes();
    if (!result.ok) throw new Error(result.error ?? "The dashboard rejected the update request.");
    if (!result.name) throw new Error("The dashboard accepted the update but did not return an action name.");
    updateMessage.value = "Hermes update started. Follow the action log below.";
    void trackAction(result.name);
  } catch (cause) {
    updateMessage.value = cause instanceof Error ? cause.message : "Could not start Hermes update.";
  } finally { updateStarting.value = false; }
}
async function checkUpdate(): Promise<void> {
  checkingUpdate.value = true;
  updateMessage.value = "";
  try {
    update.value = await props.service.checkForUpdate(true);
    updateMessage.value = update.value.message ?? (update.value.update_available ? "An update is available." : "No update is reported.");
  } catch (cause) {
    updateMessage.value = cause instanceof Error ? cause.message : "Update check failed.";
  } finally { checkingUpdate.value = false; }
}
async function runGatewayAction(action: "start" | "stop" | "restart"): Promise<void> {
  if (gatewayAction.value) return;
  gatewayAction.value = action;
  error.value = "";
  try {
    if (action === "start") await props.service.startGateway();
    else if (action === "stop") await props.service.stopGateway();
    else await props.service.restartGateway();
    status.value = await props.service.getStatus();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `Could not ${action} gateway.`;
  } finally { gatewayAction.value = null; }
}
async function addCredential(): Promise<void> {
  if (!credentialKey.value.trim() || credentialBusy.value) return;
  credentialBusy.value = true;
  error.value = "";
  try {
    await props.service.addCredentialPoolEntry({
      provider: credentialProvider.value,
      api_key: credentialKey.value,
      label: credentialLabel.value.trim() ? credentialLabel.value : null
    });
    credentialKey.value = "";
    credentialLabel.value = "";
    credentials.value = (await props.service.getCredentialPool()).providers ?? [];
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not add credential.";
  } finally { credentialBusy.value = false; }
}
function requestCredentialRemoval(provider: SystemCredentialPoolProvider, entry: SystemCredentialPoolEntry): void {
  if (!provider.provider || entry.index == null) return;
  credentialRemoveTarget.value = {
    provider: provider.provider,
    index: entry.index,
    label: entry.label ?? `API key ${entry.index}`
  };
}
async function removeCredential(): Promise<void> {
  const target = credentialRemoveTarget.value;
  if (!target || credentialBusy.value) return;
  credentialBusy.value = true;
  credentialRemoveTarget.value = null;
  error.value = "";
  try {
    await props.service.removeCredentialPoolEntry(target.provider, target.index);
    credentials.value = (await props.service.getCredentialPool()).providers ?? [];
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not remove credential.";
  } finally { credentialBusy.value = false; }
}
function dismissActionProgress(): void {
  actionGeneration++;
  actionProgress.value = null;
}
async function trackAction(name: string): Promise<void> {
  const generation = ++actionGeneration;
  actionProgress.value = { name, phase: "running", lines: [], exitCode: null, error: null };
  let consecutiveFailures = 0;
  while (generation === actionGeneration) {
    await new Promise(resolve => setTimeout(resolve, 1500));
    if (generation !== actionGeneration) return;
    try {
      const status = await props.service.getActionStatus(name);
      if (generation !== actionGeneration) return;
      consecutiveFailures = 0;
      const done = status.running !== true;
      actionProgress.value = {
        name,
        phase: !done ? "running" : status.exit_code === 0 ? "succeeded" : "failed",
        lines: status.lines ?? actionProgress.value?.lines ?? [],
        exitCode: status.exit_code,
        error: null
      };
      if (done) {
        if (status.exit_code === 0) {
          if (name === "hermes-update") {
            try {
              const receipt = await props.service.getUpdateReceipt();
              if (generation === actionGeneration) {
                const receiptLines = formatUpdateReceiptLines(receipt);
                if (receiptLines.length && actionProgress.value) {
                  actionProgress.value = { ...actionProgress.value, lines: [...actionProgress.value.lines, ...receiptLines] };
                }
              }
            } catch {
              // Old backends and updates without a durable receipt legitimately return 404.
            }
          }
          if (generation === actionGeneration) void load();
        }
        return;
      }
    } catch (cause) {
      if (generation !== actionGeneration) return;
      consecutiveFailures++;
      if (consecutiveFailures >= 5) {
        actionProgress.value = {
          name, phase: "failed", lines: actionProgress.value?.lines ?? [],
          exitCode: null, error: cause instanceof Error ? cause.message : "Action status tracking failed."
        };
        return;
      }
    }
  }
}
async function createHook(): Promise<void> {
  if (!hookCommand.value.trim() || hookBusy.value) return;
  hookBusy.value = true;
  error.value = "";
  const parsedTimeout = hookTimeout.value.trim() ? Number.parseInt(hookTimeout.value, 10) : null;
  try {
    await props.service.createHook({
      event: hookEvent.value,
      command: hookCommand.value,
      matcher: hookMatcher.value.trim() ? hookMatcher.value : null,
      timeout: parsedTimeout == null ? null : Number.isFinite(parsedTimeout) ? parsedTimeout : 30,
      approve: hookApprove.value
    });
    hookCommand.value = "";
    hookMatcher.value = "";
    hookTimeout.value = "";
    hooks.value = await props.service.getHooks();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not create shell hook.";
  } finally { hookBusy.value = false; }
}
function requestHookRemoval(hook: SystemHookEntry): void {
  if (!hook.event || !hook.command) return;
  hookRemoveTarget.value = { event: hook.event, command: hook.command };
}
async function removeHook(): Promise<void> {
  const target = hookRemoveTarget.value;
  if (!target || hookBusy.value) return;
  hookBusy.value = true;
  hookRemoveTarget.value = null;
  error.value = "";
  try {
    await props.service.deleteHook(target);
    hooks.value = await props.service.getHooks();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not delete shell hook.";
  } finally { hookBusy.value = false; }
}
function onRestoreFileChange(event: Event): void {
  const input = event.target as HTMLInputElement;
  restoreFile.value = input.files?.[0] ?? null;
  restoreMessage.value = "";
}
async function restoreBackup(): Promise<void> {
  const file = restoreFile.value;
  if (!file || restoring.value) return;
  restoreConfirmOpen.value = false;
  restoring.value = true;
  restoreMessage.value = "";
  error.value = "";
  try {
    const result = await props.service.importBackup(file);
    if (!result.ok) throw new Error(result.error ?? "Restore upload was rejected by the dashboard.");
    restoreFile.value = null;
    if (restoreFileInput.value) restoreFileInput.value.value = "";
    restoreMessage.value = "Restore accepted. The dashboard action is running.";
    if (result.name) void trackAction(result.name);
    else restoreMessage.value = "Restore upload was accepted, but the dashboard did not return an action name.";
  } catch (cause) {
    restoreMessage.value = cause instanceof Error ? cause.message : "Restore upload failed.";
  } finally { restoring.value = false; }
}
async function createBackup(): Promise<void> {
  if (backupTriggering.value) return;
  backupTriggering.value = true;
  backupMessage.value = "";
  error.value = "";
  try {
    const result = await props.service.triggerBackup();
    if (!result.ok) throw new Error(result.error ?? "Backup request was rejected by the dashboard.");
    if (!result.archive) throw new Error("The dashboard accepted the backup request but did not return an archive path.");
    backupArchive.value = result.archive;
    backupMessage.value = "Backup creation started. The archive may take time to become available.";
  } catch (cause) {
    backupMessage.value = cause instanceof Error ? cause.message : "Could not start backup.";
  } finally { backupTriggering.value = false; }
}
async function downloadBackup(): Promise<void> {
  const archive = backupArchive.value;
  if (!archive || backupDownloading.value) return;
  backupDownloading.value = true;
  backupMessage.value = "";
  const fileName = archive.split("/").filter(Boolean).at(-1) || "hermes-backup.zip";
  try {
    type SaveHandle = { createWritable(): Promise<WritableStream<Uint8Array>> };
    const picker = (window as Window & { showSaveFilePicker?: (options: { suggestedName: string }) => Promise<SaveHandle> }).showSaveFilePicker;
    const saveHandle = picker ? await picker({ suggestedName: fileName }) : null;
    let response: Response | null = null;
    for (let attempt = 0; attempt < 36; attempt++) {
      try {
        response = await props.service.downloadBackup(archive);
        break;
      } catch (cause) {
        if (!(cause instanceof HermesApiError) || cause.status !== 404) throw cause;
        backupMessage.value = `Waiting for backup archive… ${attempt * 5}s elapsed.`;
        if (attempt === 35) throw new Error("Backup is still being created. Try downloading it again shortly.");
        await new Promise(resolve => setTimeout(resolve, 5000));
      }
    }
    if (!response) throw new Error("Backup download did not return a response.");
    if (saveHandle && response.body) {
      await response.body.pipeTo(await saveHandle.createWritable());
    } else {
      const blob = await response.blob();
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = fileName;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
    }
    backupMessage.value = "Backup downloaded.";
  } catch (cause) {
    backupMessage.value = cause instanceof Error ? cause.message : "Backup download failed.";
  } finally { backupDownloading.value = false; }
}
async function copyShareUrl(url: string): Promise<void> {
  try {
    await navigator.clipboard.writeText(url);
    shareMessage.value = "Share URL copied.";
  } catch {
    shareMessage.value = "Clipboard access is unavailable in this browser context.";
  }
}
async function createDebugShare(): Promise<void> {
  if (sharing.value) return;
  sharing.value = true;
  shareMessage.value = "";
  error.value = "";
  try {
    debugShare.value = await props.service.runDebugShare(shareRedact.value);
    if (!debugShare.value.ok) throw new Error("The dashboard did not confirm creation of the debug share.");
    shareMessage.value = "Debug share created. Review the destination before sharing it.";
  } catch (cause) {
    shareMessage.value = cause instanceof Error ? cause.message : "Debug share creation failed.";
  } finally { sharing.value = false; }
}
async function pruneCheckpoints(): Promise<void> {
  if (pruneBusy.value) return;
  pruneBusy.value = true;
  pruneConfirmOpen.value = false;
  error.value = "";
  try {
    const result = await props.service.pruneCheckpoints();
    if (!result.ok) throw new Error(result.error ?? "Checkpoint pruning was rejected.");
    if (!result.name) throw new Error("Checkpoint pruning was accepted but no action name was returned.");
    void trackAction(result.name);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not prune checkpoints.";
  } finally { pruneBusy.value = false; }
}
async function runSystemOperation(operation: "doctor" | "security-audit" | "prompt-size" | "dump" | "config-migrate" | "update-skills"): Promise<void> {
  if (operationStarting.value) return;
  operationStarting.value = operation;
  error.value = "";
  try {
    const result = operation === "doctor" ? await props.service.runDoctor()
      : operation === "security-audit" ? await props.service.runSecurityAudit()
      : operation === "prompt-size" ? await props.service.runPromptSize()
      : operation === "dump" ? await props.service.runDump()
      : operation === "config-migrate" ? await props.service.runConfigMigrate()
      : await props.service.runUpdateSkills();
    if (!result.ok) throw new Error(result.error ?? `${operation} was rejected by the backend.`);
    if (!result.name) throw new Error(`${operation} was accepted but no action name was returned.`);
    void trackAction(result.name);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `Could not start ${operation}.`;
  } finally { operationStarting.value = null; }
}
async function runCuratorNow(): Promise<void> {
  if (curatorRunStarting.value) return;
  curatorRunStarting.value = true;
  error.value = "";
  try {
    const result = await props.service.runCurator();
    if (!result.ok) throw new Error(result.error ?? "Curator run was rejected by the backend.");
    if (!result.name) throw new Error("Curator run was accepted but no action name was returned.");
    void trackAction(result.name);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not start curator run.";
  } finally { curatorRunStarting.value = false; }
}
async function startMigration(): Promise<void> {
  const plan = migrationPlan.value;
  if (!plan || plan.already_multiplexed || plan.blockers.length || migrationStarting.value) return;
  migrationStarting.value = true;
  migrationConfirmOpen.value = false;
  migrationMessage.value = "";
  try {
    const result = await props.service.startGatewayMigration();
    if (!result.ok) throw new Error("Migration was rejected by the backend.");
    if (!result.name) throw new Error("Migration was accepted but the backend did not report an action name.");
    migrationMessage.value = `Migration action "${result.name}" started.`;
    void trackAction(result.name);
    migrationPlan.value = await props.service.getGatewayMigrationPlan().catch(() => migrationPlan.value);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not start gateway migration.";
  } finally { migrationStarting.value = false; }
}
const migrationProfiles = computed(() => {
  const names = migrationPlan.value?.profiles.map(item => item.profile?.trim()).filter((name): name is string => Boolean(name)) ?? [];
  return names.length ? names : migrationPlan.value?.live_served ?? [];
});
async function toggleCurator(): Promise<void> {
  if (curator.value?.enabled !== true || curator.value.paused == null || curatorBusy.value) return;
  curatorBusy.value = true;
  try {
    await props.service.setCuratorPaused(!curator.value.paused);
    curator.value = await props.service.getCurator();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not update curator state.";
  } finally { curatorBusy.value = false; }
}
function safeHttpUrl(value: string | null | undefined): string | null {
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null; }
  catch { return null; }
}
watch(() => props.service, () => { dismissActionProgress(); stats.value = null; status.value = null; portal.value = null; curator.value = null; migrationPlan.value = null; migrationSupported.value = null; credentials.value = []; checkpoints.value = null; hooks.value = null; update.value = null; void load(); });
onMounted(() => void load());
onUnmounted(() => { generation++; dismissActionProgress(); });
</script>

<template>
  <section class="system-page">
    <header class="system-heading">
      <div><h1>System</h1><p class="muted">Host diagnostics and gateway status reported by the connected Hermes dashboard.</p></div>
      <button class="control" type="button" :disabled="loading" @click="load">{{ loading ? "Refreshing…" : "Refresh" }}</button>
    </header>
    <p v-if="error" class="system-error" role="alert">{{ error }}</p>
    <div class="system-grid">
      <section class="panel system-card">
        <div class="system-card-title"><h2>Host</h2><span class="muted">{{ stats?.platform ?? stats?.os ?? "—" }}</span></div>
        <div v-if="!stats && loading" class="system-state">Loading host statistics…</div>
        <div v-else-if="!stats" class="system-state">Host statistics are unavailable.</div>
        <template v-else>
          <dl class="system-details">
            <div v-if="stats.os"><dt>Operating system</dt><dd>{{ stats.os }}<span v-if="stats.os_release"> {{ stats.os_release }}</span></dd></div>
            <div v-if="stats.arch"><dt>Architecture</dt><dd>{{ stats.arch }}</dd></div>
            <div v-if="stats.hostname"><dt>Hostname</dt><dd>{{ stats.hostname }}</dd></div>
            <div v-if="stats.python_version"><dt>Python</dt><dd>{{ stats.python_version }}<span v-if="stats.python_impl"> ({{ stats.python_impl }})</span></dd></div>
            <div v-if="stats.hermes_version"><dt>Hermes version</dt><dd>{{ stats.hermes_version }}<span v-if="update?.update_available === true"> (Update available<span v-if="update.behind != null && update.behind > 0">: {{ update.behind }} behind</span>)</span><span v-else-if="update?.update_available === false"> (Latest)</span></dd></div>
          </dl>
          <div class="system-metrics">
            <article v-if="stats.cpu_percent != null"><span>CPU</span><strong>{{ metric(stats.cpu_percent) }}</strong><small>{{ stats.cpu_count ?? "—" }} cores</small></article>
            <article v-if="stats.memory?.percent != null"><span>Memory</span><strong>{{ metric(stats.memory.percent) }}</strong><small>{{ bytes(stats.memory.used ?? 0) }} / {{ bytes(stats.memory.total ?? 0) }}</small></article>
            <article v-if="stats.disk?.percent != null"><span>Disk</span><strong>{{ metric(stats.disk.percent) }}</strong><small>{{ bytes(stats.disk.used ?? 0) }} / {{ bytes(stats.disk.total ?? 0) }}</small></article>
          </div>
          <dl class="system-details">
            <div v-if="stats.uptime_seconds != null"><dt>Uptime</dt><dd>{{ duration(stats.uptime_seconds) }}</dd></div>
            <div v-if="stats.load_avg?.length"><dt>Load average</dt><dd>{{ stats.load_avg.map(n => n.toFixed(2)).join(", ") }}<span v-if="stats.cpu_count != null"> ({{ stats.cpu_count }} cores)</span></dd></div>
            <div v-else-if="stats.cpu_count != null"><dt>CPU</dt><dd>{{ stats.cpu_count }} cores</dd></div>
          </dl>
          <p v-if="stats.psutil === false" class="system-warning">Install the psutil extra on the host to provide CPU, memory and disk metrics.</p>
        </template>
      </section>

      <section class="panel system-card">
        <div class="system-card-title"><h2>Gateway</h2><span class="system-status" :class="status?.gateway_running === true ? 'is-running' : 'is-stopped'">{{ gatewayLabel }}</span></div>
        <div v-if="!status && loading" class="system-state">Loading gateway status…</div>
        <div v-else-if="!status" class="system-state">Gateway status is unavailable.</div>
        <template v-else>
          <dl class="system-details">
            <div v-if="status.version"><dt>Version</dt><dd>{{ status.version }}<span v-if="status.active_sessions != null"> · {{ status.active_sessions }} session(s)</span><span v-if="status.gateway_pid != null && status.gateway_pid > 0"> · pid {{ status.gateway_pid }}</span></dd></div>
            <div v-if="status.auth_required != null"><dt>Authentication required</dt><dd>{{ status.auth_required ? "Yes" : "No" }}</dd></div>
            <div v-if="status.gateway_shared_with?.length"><dt>Shared with</dt><dd>{{ status.gateway_shared_with.join(", ") }}</dd></div>
          </dl>
          <div v-if="status.gateway_running === true || status.gateway_running === false" class="system-gateway-actions">
            <button v-if="status.gateway_running !== true" class="primary-button" type="button" :disabled="gatewayAction !== null" @click="runGatewayAction('start')">{{ gatewayAction === "start" ? "Starting…" : "Start gateway" }}</button>
            <template v-else>
              <button class="control" type="button" :disabled="gatewayAction !== null" @click="runGatewayAction('restart')">{{ gatewayAction === "restart" ? "Restarting…" : "Restart gateway" }}</button>
              <button class="control danger-control" type="button" :disabled="gatewayAction !== null" @click="runGatewayAction('stop')">{{ gatewayAction === "stop" ? "Stopping…" : "Stop gateway" }}</button>
            </template>
          </div>
          <div v-if="status.gateway_platforms && Object.keys(status.gateway_platforms).length" class="system-platforms">
            <h3>Connected platforms</h3>
            <div v-for="(platform, name) in status.gateway_platforms" :key="name" class="system-platform">
              <span>{{ name }}</span><span class="muted">{{ platform?.state ?? "Unknown" }}</span>
            </div>
          </div>
          <div v-if="status.memory || status.disk" class="system-pressure">
            <h3>Host pressure (advisory)</h3>
            <p v-if="status.memory">Memory: <strong>{{ pressureLabel(status.memory.pressure) }}</strong><span v-if="status.memory.system_available_mb != null"> · {{ status.memory.system_available_mb }} MB available</span></p>
            <p v-if="status.disk">Disk: <strong>{{ pressureLabel(status.disk.pressure) }}</strong><span v-if="status.disk.used_percent != null"> · {{ metric(status.disk.used_percent) }} used</span></p>
          </div>
        </template>
        <div class="system-update">
          <div><h3>Hermes updates</h3><p class="muted">{{ update?.message ?? (update?.update_available ? `${update.behind ?? "A"} commits behind` : "Update status not checked yet.") }}</p></div>
          <div class="system-curator-actions">
            <button class="control" type="button" :disabled="checkingUpdate" @click="checkUpdate">{{ checkingUpdate ? "Checking…" : "Check updates" }}</button>
            <button v-if="update?.update_available === true && update.can_apply === true" class="primary-button" type="button" :disabled="updateStarting" @click="updateConfirmOpen = true">{{ updateStarting ? "Starting…" : "Apply update" }}</button>
          </div>
        </div>
        <p v-if="updateMessage" class="system-update-message" role="status">{{ updateMessage }}</p>
        <p v-if="update?.update_available && update.behind != null" class="muted">{{ update.behind }} commits behind upstream.</p>
      </section>

      <section v-if="migrationPlan" class="panel system-card system-migration-card">
        <div class="system-card-title"><h2>Gateway migration</h2><span class="system-status" :class="migrationPlan.already_multiplexed ? 'is-running' : migrationPlan.interrupted ? 'is-stopped' : ''">{{ migrationPlan.already_multiplexed ? "Already multiplexed" : migrationPlan.interrupted ? "Interrupted" : "Preflight ready" }}</span></div>
        <div v-if="migrationProfiles.length" class="system-platforms"><h3>Profiles</h3><p>{{ migrationProfiles.join(" · ") }}</p></div>
        <dl class="system-details">
          <div><dt>Automatic eligibility</dt><dd>{{ migrationPlan.eligible ? "Yes" : "No" }}</dd></div>
          <div v-if="migrationPlan.default_home"><dt>Default home</dt><dd>{{ migrationPlan.default_home }}</dd></div>
          <div><dt>Multiplex flag</dt><dd>{{ migrationPlan.multiplex_flag_on ? "Enabled" : "Disabled" }}</dd></div>
        </dl>
        <div v-if="migrationPlan.blockers.length" class="system-migration-list is-blocked"><strong>Blockers</strong><ul><li v-for="(item,index) in migrationPlan.blockers" :key="index">{{ item }}</li></ul></div>
        <div v-if="migrationPlan.notices.length" class="system-migration-list"><strong>Notices</strong><ul><li v-for="(item,index) in migrationPlan.notices" :key="index">{{ item }}</li></ul></div>
        <button v-if="!migrationPlan.already_multiplexed && migrationPlan.blockers.length === 0" class="primary-button" type="button" :disabled="migrationStarting" @click="migrationConfirmOpen = true">{{ migrationStarting ? "Starting migration…" : "Start migration" }}</button>
        <p v-if="migrationMessage" class="system-update-message" role="status">{{ migrationMessage }}</p>
      </section>

      <p v-else-if="migrationSupported === false" class="system-footnote">This Hermes backend does not advertise gateway migration preflight support.</p>
      <section class="panel system-card">
        <div class="system-card-title"><h2>Backup</h2><span class="muted">Create and download an archive</span></div>
        <div class="system-curator-actions">
          <button class="primary-button" type="button" :disabled="backupTriggering" @click="createBackup">{{ backupTriggering ? "Starting…" : "Create backup" }}</button>
          <button class="control" type="button" :disabled="!backupArchive || backupDownloading" @click="downloadBackup">{{ backupDownloading ? "Downloading…" : "Download archive" }}</button>
        </div>
        <p v-if="backupArchive" class="muted">Archive: {{ backupArchive }}</p>
        <p v-if="backupMessage" class="system-update-message" role="status">{{ backupMessage }}</p>
        <p class="muted">The browser streams the archive to a save picker where supported; otherwise it falls back to a Blob download, which may use substantial memory for very large backups.</p>
      </section>

      <section class="panel system-card">
        <div class="system-card-title"><h2>Restore backup</h2><span class="muted">Upload a ZIP archive</span></div>
        <label class="system-file-picker">Backup archive<input ref="restoreFileInput" type="file" accept=".zip,application/zip" :disabled="restoring" @change="onRestoreFileChange"></label>
        <p v-if="restoreFile" class="muted">{{ restoreFile.name }} · {{ bytes(restoreFile.size) }}</p>
        <p class="muted">Maximum upload size: 100 MiB. The upload uses the dashboard's multipart restore endpoint; the browser reports an indeterminate upload state.</p>
        <button class="control danger-control" type="button" :disabled="!restoreFile || restoring" @click="restoreConfirmOpen = true">{{ restoring ? "Uploading…" : "Restore from archive" }}</button>
        <p v-if="restoreMessage" class="system-update-message" role="status">{{ restoreMessage }}</p>
      </section>

      <section class="panel system-card">
        <div class="system-card-title"><h2>Debug share</h2><span class="muted">External diagnostic report</span></div>
        <label class="system-checkbox"><input v-model="shareRedact" type="checkbox"> Redact sensitive values</label>
        <p class="muted">Creating a share sends the dashboard's diagnostic summary to its configured sharing service. Check the returned destination before distributing it.</p>
        <button class="control" type="button" :disabled="sharing" @click="createDebugShare">{{ sharing ? "Creating…" : "Create debug share" }}</button>
        <p v-if="shareMessage" class="system-update-message" role="status">{{ shareMessage }}</p>
        <div v-if="debugShare" class="system-platforms">
          <p>Redacted: {{ debugShare.redacted == null ? "Unknown" : debugShare.redacted ? "Yes" : "No" }}</p>
          <p v-if="debugShare.auto_delete_seconds != null">Auto-delete after {{ duration(debugShare.auto_delete_seconds) }}</p>
          <div v-for="(url,label) in debugShare.urls ?? {}" :key="label" class="system-platform">
            <span>{{ label }}</span><div v-if="safeHttpUrl(url)" class="system-curator-actions"><a class="system-link" :href="safeHttpUrl(url) ?? ''" target="_blank" rel="noopener noreferrer">Open share ↗</a><button class="control" type="button" @click="copyShareUrl(url)">Copy</button></div><span v-else class="muted">Invalid or unsupported URL</span>
          </div>
          <ul v-if="debugShare.failures?.length"><li v-for="(failure,index) in debugShare.failures" :key="index">{{ failure }}</li></ul>
        </div>
      </section>

      <section v-if="checkpoints" class="panel system-card">
        <div class="system-card-title"><h2>Checkpoints</h2><span class="muted">{{ checkpoints.sessions?.length ?? 0 }} sessions</span></div>
        <p class="muted">{{ bytes(checkpoints.total_bytes ?? 0) }} stored across checkpoint files.</p>
        <button class="control danger-control" type="button" :disabled="!(checkpoints.sessions?.length) || pruneBusy" @click="pruneConfirmOpen = true">{{ pruneBusy ? "Pruning…" : "Prune checkpoints" }}</button>
      </section>

      <section v-if="hooks" class="panel system-card">
        <div class="system-card-title"><h2>Shell hooks</h2><span class="muted">{{ hooks.hooks?.length ?? 0 }} configured</span></div>
        <form class="system-hook-form" @submit.prevent="createHook">
          <label>Event
            <select v-if="hooks.valid_events?.length" v-model="hookEvent" class="field">
              <option v-for="event in hooks.valid_events" :key="event" :value="event">{{ event }}</option>
            </select>
            <input v-else v-model="hookEvent" class="field" autocomplete="off">
          </label>
          <label>Command<input v-model="hookCommand" class="field" required autocomplete="off" placeholder="Command to execute"></label>
          <label>Matcher (optional)<input v-model="hookMatcher" class="field" autocomplete="off" placeholder="Optional event matcher"></label>
          <label>Timeout in seconds (optional)<input v-model="hookTimeout" class="field" inputmode="numeric" autocomplete="off" placeholder="Backend default"></label>
          <label class="system-checkbox"><input v-model="hookApprove" type="checkbox"> Approve command and write the consent allowlist entry</label>
          <button class="primary-button" type="submit" :disabled="hookBusy || !hookCommand.trim()">{{ hookBusy ? "Saving…" : "Create hook" }}</button>
        </form>
        <div v-if="!hooks.hooks?.length" class="system-state">No shell hooks are configured.</div>
        <div v-for="(hook,index) in hooks.hooks ?? []" :key="`${hook.event}:${hook.command}:${index}`" class="system-hook-row">
          <div><strong>{{ hook.event ?? "Unknown event" }}</strong><p class="muted">{{ hook.command }}</p><p v-if="hook.matcher" class="muted">Matcher: {{ hook.matcher }}</p><p class="muted">Allowed: {{ hook.allowed == null ? "Unknown" : hook.allowed ? "Yes" : "No" }}<span v-if="hook.timeout != null"> · Timeout: {{ hook.timeout }}s</span><span v-if="hook.executable != null"> · Executable: {{ hook.executable ? "Yes" : "No" }}</span></p></div>
          <button class="icon-control danger-control" type="button" :disabled="hookBusy" :aria-label="`Remove hook for ${hook.event ?? 'event'}`" @click="requestHookRemoval(hook)">Remove</button>
        </div>
      </section>

      <section class="panel system-card">
        <div class="system-card-title"><h2>Operations</h2><span class="muted">Dashboard diagnostics</span></div>
        <div class="system-operation-grid">
          <button class="control" type="button" :disabled="operationStarting !== null" @click="runSystemOperation('doctor')">{{ operationStarting === "doctor" ? "Starting…" : "Doctor" }}</button>
          <button class="control" type="button" :disabled="operationStarting !== null" @click="runSystemOperation('security-audit')">{{ operationStarting === "security-audit" ? "Starting…" : "Security audit" }}</button>
          <button class="control" type="button" :disabled="operationStarting !== null" @click="runSystemOperation('update-skills')">{{ operationStarting === "update-skills" ? "Starting…" : "Update Skills Hub" }}</button>
          <button class="control" type="button" :disabled="operationStarting !== null" @click="runSystemOperation('prompt-size')">{{ operationStarting === "prompt-size" ? "Starting…" : "Prompt size" }}</button>
          <button class="control" type="button" :disabled="operationStarting !== null" @click="runSystemOperation('dump')">{{ operationStarting === "dump" ? "Starting…" : "Dump diagnostics" }}</button>
          <button class="control" type="button" :disabled="operationStarting !== null" @click="runSystemOperation('config-migrate')">{{ operationStarting === "config-migrate" ? "Starting…" : "Migrate config" }}</button>
        </div>
      </section>

      <section class="panel system-card system-credentials-card">
        <div class="system-card-title"><h2>Credential pool</h2><span class="muted">{{ credentials.reduce((sum,item) => sum + (item.entries?.length ?? 0), 0) }} keys</span></div>
        <form class="system-credential-form" @submit.prevent="addCredential">
          <label>Provider<input v-model="credentialProvider" class="field" autocomplete="off" placeholder="Provider name"></label>
          <label>API key<input v-model="credentialKey" class="field" type="password" autocomplete="new-password" spellcheck="false" placeholder="Enter credential value"></label>
          <label>Label (optional)<input v-model="credentialLabel" class="field" autocomplete="off" placeholder="Credential label"></label>
          <button class="primary-button" type="submit" :disabled="credentialBusy || !credentialKey.trim()">{{ credentialBusy ? "Saving…" : "Add credential" }}</button>
        </form>
        <div v-if="!credentials.length" class="system-state">No credentials were returned by the dashboard.</div>
        <div v-for="provider in credentials" :key="provider.provider ?? 'unknown'" class="system-credential-provider">
          <h3>{{ provider.provider ?? "Unknown provider" }}</h3>
          <div v-for="entry in provider.entries ?? []" :key="entry.index ?? entry.label ?? 'entry'" class="system-credential-row">
            <div><strong>{{ entry.label ?? `API key ${entry.index ?? 0}` }}</strong><p class="muted">{{ entry.token_preview ?? "Value hidden" }}<span v-if="entry.auth_type"> · {{ entry.auth_type }}</span></p></div>
            <span class="system-credential-status">{{ entry.last_status ?? "Status unknown" }}</span>
            <button v-if="entry.index != null && provider.provider" class="icon-control danger-control" type="button" :disabled="credentialBusy" :aria-label="`Remove ${entry.label ?? 'credential'}`" @click="requestCredentialRemoval(provider, entry)">Remove</button>
          </div>
        </div>
      </section>

      <section v-if="portal" class="panel system-card">
        <div class="system-card-title"><h2>Portal</h2><span class="system-status" :class="portal.logged_in === true ? 'is-running' : ''">{{ portal.logged_in === true ? "Logged in" : portal.logged_in === false ? "Not logged in" : "Unknown" }}</span></div>
        <dl class="system-details">
          <div v-if="portal.provider"><dt>Provider</dt><dd>{{ portal.provider }}</dd></div>
          <div v-if="portal.portal_url"><dt>Portal URL</dt><dd>{{ portal.portal_url }}</dd></div>
          <div v-if="portal.inference_url"><dt>Inference URL</dt><dd>{{ portal.inference_url }}</dd></div>
        </dl>
        <div v-if="portal.features?.length" class="system-platforms">
          <h3>Feature routing</h3>
          <div v-for="(feature, index) in portal.features" :key="index" class="system-platform"><span>{{ feature.label ?? "Feature" }}</span><span class="muted">{{ feature.state ?? "—" }}</span></div>
        </div>
        <a v-if="safeHttpUrl(portal.subscription_url)" class="system-link" :href="safeHttpUrl(portal.subscription_url) ?? ''" target="_blank" rel="noopener noreferrer">Manage subscription ↗</a>
      </section>

      <section v-if="curator" class="panel system-card">
        <div class="system-card-title"><h2>Curator</h2><span class="system-status" :class="curator.enabled !== true ? 'is-stopped' : curator.paused ? '' : 'is-running'">{{ curator.enabled !== true ? "Disabled" : curator.paused ? "Paused" : "Active" }}</span></div>
        <dl class="system-details">
          <div v-if="curator.interval_hours != null"><dt>Interval</dt><dd>{{ curator.interval_hours }} hours</dd></div>
          <div><dt>Last run</dt><dd>{{ curator.last_run_at ?? "Never run" }}</dd></div>
          <div v-if="curator.min_idle_hours != null"><dt>Minimum idle</dt><dd>{{ curator.min_idle_hours }} hours</dd></div>
          <div v-if="curator.stale_after_days != null"><dt>Stale after</dt><dd>{{ curator.stale_after_days }} days</dd></div>
          <div v-if="curator.archive_after_days != null"><dt>Archive after</dt><dd>{{ curator.archive_after_days }} days</dd></div>
        </dl>
        <div v-if="curator.enabled === true" class="system-curator-actions"><button class="control" type="button" :disabled="curatorBusy || curator.paused == null" @click="toggleCurator">{{ curatorBusy ? "Saving…" : curator.paused ? "Resume curator" : "Pause curator" }}</button><button class="control" type="button" :disabled="curatorRunStarting" @click="runCuratorNow">{{ curatorRunStarting ? "Starting…" : "Run now" }}</button></div>
      </section>
    </div>
    <section v-if="actionProgress" class="panel system-action-progress" aria-live="polite">
      <div class="system-card-title"><h2>Action: {{ actionProgress.name }}</h2><span class="system-status" :class="actionProgress.phase === 'succeeded' ? 'is-running' : actionProgress.phase === 'failed' ? 'is-stopped' : ''">{{ actionProgress.phase === "running" ? "Running" : actionProgress.phase === "succeeded" ? "Succeeded" : "Failed" }}</span></div>
      <p v-if="actionProgress.exitCode != null" class="muted">Exit code: {{ actionProgress.exitCode }}</p>
      <pre v-if="actionProgress.lines.length">{{ actionProgress.lines.join("\n") }}</pre>
      <p v-if="actionProgress.error" class="system-error">{{ actionProgress.error }}</p>
      <button class="control" type="button" @click="dismissActionProgress">Stop tracking</button>
    </section>
    <div v-if="updateConfirmOpen" class="system-modal-backdrop" role="presentation" @click.self="updateConfirmOpen = false">
      <section class="panel system-modal" role="alertdialog" aria-modal="true" aria-labelledby="update-confirm-title">
        <h2 id="update-confirm-title">Apply Hermes update?</h2>
        <p>This runs the backend's Hermes update command. The gateway may restart and the connection can be interrupted while the update completes.</p>
        <div class="system-modal-actions">
          <button class="control" type="button" :disabled="updateStarting" @click="updateConfirmOpen = false">Cancel</button>
          <button class="primary-button danger-button" type="button" :disabled="updateStarting" @click="applyUpdate">{{ updateStarting ? "Starting…" : "Confirm update" }}</button>
        </div>
      </section>
    </div>
    <div v-if="restoreConfirmOpen" class="system-modal-backdrop" role="presentation" @click.self="restoreConfirmOpen = false">
      <section class="panel system-modal" role="alertdialog" aria-modal="true" aria-labelledby="restore-confirm-title">
        <h2 id="restore-confirm-title">Restore this backup?</h2>
        <p>Restoring an archive can overwrite or replace data in the connected Hermes environment. Continue only if this is intentional.</p>
        <div class="system-modal-actions">
          <button class="control" type="button" :disabled="restoring" @click="restoreConfirmOpen = false">Cancel</button>
          <button class="primary-button danger-button" type="button" :disabled="restoring" @click="restoreBackup">{{ restoring ? "Uploading…" : "Confirm restore" }}</button>
        </div>
      </section>
    </div>
    <div v-if="pruneConfirmOpen" class="system-modal-backdrop" role="presentation" @click.self="pruneConfirmOpen = false">
      <section class="panel system-modal" role="alertdialog" aria-modal="true" aria-labelledby="checkpoint-prune-title">
        <h2 id="checkpoint-prune-title">Prune checkpoints?</h2>
        <p>This asks the Hermes dashboard to prune its checkpoint store. This operation may remove rollback data.</p>
        <div class="system-modal-actions">
          <button class="control" type="button" :disabled="pruneBusy" @click="pruneConfirmOpen = false">Cancel</button>
          <button class="primary-button danger-button" type="button" :disabled="pruneBusy" @click="pruneCheckpoints">{{ pruneBusy ? "Pruning…" : "Prune checkpoints" }}</button>
        </div>
      </section>
    </div>
    <div v-if="hookRemoveTarget" class="system-modal-backdrop" role="presentation" @click.self="hookRemoveTarget = null">
      <section class="panel system-modal" role="alertdialog" aria-modal="true" aria-labelledby="hook-remove-title">
        <h2 id="hook-remove-title">Remove shell hook?</h2>
        <p>Remove the <strong>{{ hookRemoveTarget.event }}</strong> hook with command <code>{{ hookRemoveTarget.command }}</code>?</p>
        <div class="system-modal-actions">
          <button class="control" type="button" :disabled="hookBusy" @click="hookRemoveTarget = null">Cancel</button>
          <button class="primary-button danger-button" type="button" :disabled="hookBusy" @click="removeHook">{{ hookBusy ? "Removing…" : "Remove hook" }}</button>
        </div>
      </section>
    </div>
    <div v-if="credentialRemoveTarget" class="system-modal-backdrop" role="presentation" @click.self="credentialRemoveTarget = null">
      <section class="panel system-modal" role="alertdialog" aria-modal="true" aria-labelledby="credential-remove-title">
        <h2 id="credential-remove-title">Remove credential?</h2>
        <p>Remove <strong>{{ credentialRemoveTarget.label }}</strong> from {{ credentialRemoveTarget.provider }}?</p>
        <div class="system-modal-actions">
          <button class="control" type="button" :disabled="credentialBusy" @click="credentialRemoveTarget = null">Cancel</button>
          <button class="primary-button danger-button" type="button" :disabled="credentialBusy" @click="removeCredential">{{ credentialBusy ? "Removing…" : "Remove credential" }}</button>
        </div>
      </section>
    </div>
    <div v-if="migrationConfirmOpen" class="system-modal-backdrop" role="presentation" @click.self="migrationConfirmOpen = false">
      <section class="panel system-modal" role="alertdialog" aria-modal="true" aria-labelledby="migration-confirm-title">
        <h2 id="migration-confirm-title">Start gateway migration?</h2>
        <p>This starts the backend migration action for the profiles listed in the preflight plan. Confirm only if you intend to change the gateway deployment.</p>
        <div class="system-modal-actions">
          <button class="control" type="button" :disabled="migrationStarting" @click="migrationConfirmOpen = false">Cancel</button>
          <button class="primary-button" type="button" :disabled="migrationStarting" @click="startMigration">{{ migrationStarting ? "Starting…" : "Confirm migration" }}</button>
        </div>
      </section>
    </div>
    <p class="system-footnote">Backup/restore, doctor/operations, debug share, checkpoints, shell hooks and action progress remain in the parity backlog.</p>
  </section>
</template>

<style scoped>
.system-page{display:grid;gap:14px}.system-heading,.system-card-title,.system-update{display:flex;align-items:flex-start;justify-content:space-between;gap:12px}.system-heading h1,.system-card h2,.system-card h3{margin:0}.system-heading p{margin:5px 0 0}.system-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:12px}.system-card{padding:16px;display:grid;align-content:start;gap:14px;min-width:0}.system-card-title{align-items:center}.system-card-title h2{font-size:var(--md-sys-typescale-title-large-font-size)}.system-details{margin:0;display:grid;gap:9px}.system-details div{display:flex;justify-content:space-between;gap:12px;border-bottom:1px solid var(--md-sys-color-outline-variant);padding-bottom:7px}.system-details dt{color:var(--md-sys-color-on-surface-variant)}.system-details dd{margin:0;text-align:end;overflow-wrap:anywhere}.system-metrics{display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:8px}.system-metrics article{display:grid;gap:4px;padding:12px;border-radius:var(--md-sys-shape-corner-medium);background:var(--md-sys-color-surface-container)}.system-metrics strong{font-size:1.35rem}.system-metrics small,.system-metrics span{color:var(--md-sys-color-on-surface-variant)}.system-status{padding:4px 9px;border-radius:999px;background:var(--md-sys-color-surface-container-high);font-size:var(--md-sys-typescale-label-medium-font-size)}.system-status.is-running{color:var(--hermes-status-success)}.system-status.is-stopped{color:var(--hermes-status-error)}.system-state,.system-footnote,.system-error{color:var(--md-sys-color-on-surface-variant)}.system-warning{margin:0;padding:10px;border-radius:var(--md-sys-shape-corner-medium);background:color-mix(in srgb,var(--hermes-status-warning) 12%,transparent)}.system-platforms,.system-pressure{display:grid;gap:8px}.system-gateway-actions{display:flex;flex-wrap:wrap;gap:8px}.danger-control{color:var(--hermes-status-error)}.system-platforms h3,.system-pressure h3,.system-update h3{font-size:var(--md-sys-typescale-title-medium-font-size)}.system-platform{display:flex;justify-content:space-between;gap:10px}.system-pressure p,.system-update p{margin:4px 0 0}.system-update{align-items:center;border-top:1px solid var(--md-sys-color-outline-variant);padding-top:12px}.system-update-message{margin:0;color:var(--md-sys-color-primary)}.system-link{color:var(--md-sys-color-primary);font-size:var(--md-sys-typescale-body-medium-font-size)}.system-operation-grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:8px}.system-file-picker{display:grid;gap:6px;color:var(--md-sys-color-on-surface-variant);font-size:var(--md-sys-typescale-label-medium-font-size)}.system-file-picker input{max-width:100%}.system-hook-form{display:grid;gap:9px}.system-hook-form label{display:grid;gap:5px;color:var(--md-sys-color-on-surface-variant);font-size:var(--md-sys-typescale-label-medium-font-size)}.system-hook-form .system-checkbox{display:flex;align-items:center;gap:8px}.system-hook-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:10px;padding:10px 0;border-top:1px solid var(--md-sys-color-outline-variant)}.system-hook-row p{margin:3px 0 0}.system-credential-form{display:grid;gap:9px}.system-curator-actions{display:flex;flex-wrap:wrap;gap:8px}.system-action-progress{padding:16px;display:grid;gap:10px}.system-action-progress pre{max-height:280px;overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;margin:0;padding:12px;border-radius:var(--md-sys-shape-corner-medium);background:var(--md-sys-color-surface-container);font-size:var(--md-sys-typescale-body-small-font-size)}.system-credential-form label{display:grid;gap:5px;color:var(--md-sys-color-on-surface-variant);font-size:var(--md-sys-typescale-label-medium-font-size)}.system-credential-provider{display:grid;gap:8px}.system-credential-provider h3{margin:0;font-size:var(--md-sys-typescale-title-medium-font-size)}.system-credential-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto;align-items:center;gap:10px;padding:9px 0;border-top:1px solid var(--md-sys-color-outline-variant)}.system-credential-row p{margin:3px 0 0}.system-credential-status{color:var(--md-sys-color-on-surface-variant);font-size:var(--md-sys-typescale-label-small-font-size)}.system-migration-list{display:grid;gap:5px}.system-migration-list ul{margin:0;padding-inline-start:20px}.system-migration-list.is-blocked{color:var(--hermes-status-error)}.system-modal-backdrop{position:fixed;inset:0;z-index:60;display:grid;place-items:center;padding:16px;background:rgb(0 0 0 / 42%)}.system-modal{width:min(100%,460px);padding:20px;display:grid;gap:12px}.system-modal h2,.system-modal p{margin:0}.system-modal-actions{display:flex;justify-content:flex-end;gap:8px}.system-footnote{margin:0;font-size:var(--md-sys-typescale-body-small-font-size)}.system-error{margin:0;color:var(--hermes-status-error)}@media(max-width:760px){.system-grid{grid-template-columns:1fr}}@media(max-width:480px){.system-credential-row{grid-template-columns:minmax(0,1fr) auto}.system-credential-status{grid-column:1}.system-heading,.system-update{align-items:stretch;flex-direction:column}.system-metrics{grid-template-columns:1fr}.system-details div{align-items:flex-start;flex-direction:column}.system-details dd{text-align:start}}
</style>
