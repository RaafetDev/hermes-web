<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import { HermesLogsService, getCachedLogs, setCachedLogs, type LogsFilters } from "../../services/logs/logsService";

const props = defineProps<{ service: HermesLogsService }>();
const filters = ref<LogsFilters>({ file: "agent", level: "ALL", component: "all", lines: 100 });
const logs = ref<string[]>([]);
const query = ref("");
const loading = ref(true);
const error = ref("");
const toast = ref("");
const pauseScroll = ref(false);
const scrollContainer = ref<HTMLDivElement | null>(null);
let generation = 0;
let alive = true;
let autoRefreshTimer: ReturnType<typeof setInterval> | null = null;

const fileOptions = [
  { value: "agent", label: "Agent" },
  { value: "errors", label: "Errors" },
  { value: "gateway", label: "Gateway" }
];
const levelOptions = [
  { value: "ALL", label: "All" },
  { value: "DEBUG", label: "Debug" },
  { value: "INFO", label: "Info" },
  { value: "WARNING", label: "Warning" },
  { value: "ERROR", label: "Error" }
];
const componentOptions = [
  { value: "all", label: "All" },
  { value: "gateway", label: "Gateway" },
  { value: "agent", label: "Agent" },
  { value: "tools", label: "Tools" },
  { value: "cli", label: "CLI" },
  { value: "cron", label: "Cron" }
];
const lineOptions = [50, 100, 200, 500];

const filteredLogs = computed(() => {
  const search = query.value.trim();
  return search ? logs.value.filter(line => line.toLocaleLowerCase().includes(search.toLocaleLowerCase())) : logs.value;
});
const exportText = computed(() => filteredLogs.value.join("\n"));

async function loadLogs(forceRefresh = false): Promise<void> {
  const current = ++generation;
  const selected = { ...filters.value };
  const cached = forceRefresh ? null : getCachedLogs(props.service, selected);
  if (cached !== null) {
    logs.value = cached;
    loading.value = false;
  } else if (logs.value.length === 0) {
    loading.value = true;
  }
  error.value = "";
  try {
    const result = await props.service.getLogs(selected);
    if (!alive || current !== generation) return;
    logs.value = result;
    setCachedLogs(props.service, selected, result);
    loading.value = false;
  } catch (cause) {
    if (!alive || current !== generation) return;
    loading.value = false;
    error.value = "Failed to load logs: " + (cause instanceof Error ? cause.message : "Unknown error");
  }
}

function setFilter<K extends keyof LogsFilters>(key: K, value: LogsFilters[K]): void {
  filters.value = { ...filters.value, [key]: value };
  void loadLogs();
}

function scrollToBottom(): void {
  const element = scrollContainer.value;
  if (element) element.scrollTop = element.scrollHeight;
}

function startAutoRefresh(): void {
  if (autoRefreshTimer !== null) return;
  autoRefreshTimer = setInterval(() => void loadLogs(), 5000);
}

function stopAutoRefresh(): void {
  if (autoRefreshTimer !== null) {
    clearInterval(autoRefreshTimer);
    autoRefreshTimer = null;
  }
}

function onVisibilityChange(): void {
  if (document.visibilityState === "visible") startAutoRefresh();
  else stopAutoRefresh();
}

async function shareLogs(): Promise<void> {
  let copied = false;
  try {
    await navigator.clipboard.writeText(exportText.value);
    copied = true;
  } catch {
    // The native share sheet may still be available when clipboard access is denied.
  }
  if (typeof navigator.share === "function") {
    try {
      await navigator.share({ text: exportText.value });
      toast.value = copied ? "Logs copied and shared" : "Logs shared";
      return;
    } catch (cause) {
      if (cause instanceof DOMException && cause.name === "AbortError") {
        toast.value = copied ? "Logs copied to clipboard" : "";
        return;
      }
    }
  }
  toast.value = copied ? "Logs copied to clipboard" : "Clipboard and share are unavailable";
}

async function refresh(): Promise<void> {
  await loadLogs(true);
}

watch(() => filteredLogs.value.length, async () => {
  await nextTick();
  if (!pauseScroll.value) scrollToBottom();
});
watch(pauseScroll, async paused => {
  if (!paused) {
    await nextTick();
    scrollToBottom();
  }
});

onMounted(() => {
  void loadLogs();
  document.addEventListener("visibilitychange", onVisibilityChange);
  onVisibilityChange();
});
onUnmounted(() => {
  alive = false;
  generation++;
  stopAutoRefresh();
  document.removeEventListener("visibilitychange", onVisibilityChange);
});
</script>

<template>
  <section class="logs-page">
    <header class="logs-heading">
      <div>
        <h1>Logs</h1>
        <p class="muted">Live server logs with server-side filters and local text search.</p>
      </div>
      <div class="logs-actions">
        <button class="control" type="button" :disabled="loading" @click="refresh">Refresh</button>
        <button class="control" type="button" :disabled="!filteredLogs.length" @click="shareLogs">Export / Share</button>
        <button class="control" type="button" :aria-pressed="pauseScroll" @click="pauseScroll = !pauseScroll">
          {{ pauseScroll ? "Resume auto-scroll" : "Pause auto-scroll" }}
        </button>
      </div>
    </header>

    <p v-if="toast" class="logs-toast" role="status">{{ toast }}</p>

    <div class="logs-filters">
      <label class="logs-search">
        <span>Search log lines</span>
        <input v-model="query" class="field-input" type="search" placeholder="Search…" />
      </label>

      <div class="logs-filter-group">
        <span>File</span>
        <div class="logs-filter-options">
          <button v-for="option in fileOptions" :key="option.value" class="logs-filter" type="button" :aria-pressed="filters.file === option.value" @click="setFilter('file', option.value)">{{ option.label }}</button>
        </div>
      </div>
      <div class="logs-filter-group">
        <span>Level</span>
        <div class="logs-filter-options">
          <button v-for="option in levelOptions" :key="option.value" class="logs-filter" type="button" :aria-pressed="filters.level === option.value" @click="setFilter('level', option.value)">{{ option.label }}</button>
        </div>
      </div>
      <div class="logs-filter-group">
        <span>Component</span>
        <div class="logs-filter-options">
          <button v-for="option in componentOptions" :key="option.value" class="logs-filter" type="button" :aria-pressed="filters.component === option.value" @click="setFilter('component', option.value)">{{ option.label }}</button>
        </div>
      </div>
      <div class="logs-filter-group">
        <span>Lines</span>
        <div class="logs-filter-options">
          <button v-for="option in lineOptions" :key="option" class="logs-filter" type="button" :aria-pressed="filters.lines === option" @click="setFilter('lines', option)">{{ option }}</button>
        </div>
      </div>
    </div>

    <div v-if="loading && !logs.length" class="panel logs-state">Loading logs…</div>
    <div v-else-if="error" class="panel logs-state" role="alert">
      <p>{{ error }}</p>
      <button class="control" type="button" @click="loadLogs()">Retry</button>
    </div>
    <div v-else-if="!filteredLogs.length" class="panel logs-state">
      <h2>{{ logs.length ? "No matching log lines" : "No logs found" }}</h2>
      <p class="muted">{{ logs.length ? "Try changing the search text." : "The server returned no lines for the selected filters." }}</p>
    </div>
    <div v-else-if="filteredLogs.length" ref="scrollContainer" class="panel logs-output" aria-label="Server log output" aria-live="polite">
      <pre v-for="(line, index) in filteredLogs" :key="index">{{ line }}</pre>
    </div>

    <button v-if="pauseScroll && filteredLogs.length" class="logs-jump control" type="button" @click="scrollToBottom">Jump to bottom</button>
    <p class="muted logs-footnote">Auto-refresh runs every 5 seconds while this screen is visible. Pausing auto-scroll does not stop refresh.</p>
  </section>
</template>

<style scoped>
.logs-page { display: grid; gap: 14px; }
.logs-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.logs-heading h1 { margin: 0 0 6px; }
.logs-heading p { margin: 0; }
.logs-actions { display: flex; flex-wrap: wrap; gap: 7px; }
.logs-filters { display: grid; gap: 12px; padding: 14px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container); }
.logs-search { display: grid; gap: 6px; }
.logs-search span, .logs-filter-group > span { color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-medium-font-size); }
.logs-filter-group { display: grid; gap: 7px; }
.logs-filter-options { display: flex; gap: 6px; overflow-x: auto; }
.logs-filter { flex: 0 0 auto; padding: 7px 11px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); cursor: pointer; white-space: nowrap; }
.logs-filter[aria-pressed="true"] { background: var(--md-sys-color-secondary-container); border-color: transparent; color: var(--md-sys-color-on-secondary-container); }
.logs-output { max-height: min(68vh, 780px); overflow: auto; padding: 12px; background: var(--md-sys-color-surface-container-lowest); }
.logs-output pre { margin: 0; padding: 2px 0; white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--hermes-font-mono); font-size: 12px; line-height: 1.55; color: var(--md-sys-color-on-surface); }
.logs-state { display: grid; justify-items: center; gap: 8px; padding: 28px; text-align: center; }
.logs-state h2, .logs-state p { margin: 0; }
.logs-error { margin: 0; color: var(--hermes-status-error); }
.logs-error button { border: 0; padding: 0; background: transparent; color: inherit; text-decoration: underline; cursor: pointer; }
.logs-toast { margin: 0; color: var(--hermes-status-success); }
.logs-jump { justify-self: end; }
.logs-footnote { margin: 0; font-size: var(--md-sys-typescale-body-small-font-size); }
@media (max-width: 680px) {
  .logs-heading { flex-direction: column; }
  .logs-actions { width: 100%; }
  .logs-actions button { flex: 1 1 auto; }
}
</style>
