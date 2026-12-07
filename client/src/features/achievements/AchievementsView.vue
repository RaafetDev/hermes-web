<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import {
  achievementIconEmoji,
  formatAchievementTimestamp,
  isAchievementScanRunning,
  type Achievement,
  type AchievementsResponse,
  type RecentUnlock
} from "@hermes-web/shared/types";
import { HermesAchievementsService } from "../../services/achievements/achievementsService";

const props = defineProps<{ service: HermesAchievementsService }>();
const data = ref<AchievementsResponse | null>(null);
const recentUnlocks = ref<RecentUnlock[]>([]);
const loading = ref(true);
const isRescanning = ref(false);
const isResetting = ref(false);
const error = ref("");
const toast = ref("");
const query = ref("");
const activeCategory = ref<string | null>(null);
const activeState = ref<string | null>(null);
const showMenu = ref(false);
const showResetDialog = ref(false);
const expandedCriteria = ref<Set<string>>(new Set());
let cachedResponse: AchievementsResponse | null = null;
let alive = true;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let pollToken = 0;

const achievements = computed(() => data.value?.achievements ?? []);
const categories = computed(() => [...new Set(achievements.value.map(item => item.category).filter((value): value is string => !!value))].sort());
const filteredAchievements = computed(() => {
  const search = query.value.trim().toLocaleLowerCase();
  return achievements.value.filter(item => {
    const matchesSearch = !search
      || item.name.toLocaleLowerCase().includes(search)
      || (item.description ?? "").toLocaleLowerCase().includes(search)
      || (item.category ?? "").toLocaleLowerCase().includes(search);
    const matchesCategory = activeCategory.value == null || item.category === activeCategory.value;
    const matchesState = activeState.value == null || item.state === activeState.value;
    return matchesSearch && matchesCategory && matchesState;
  });
});
const scanStatus = computed(() => data.value?.scan_meta?.status);
const scanState = computed(() => scanStatus.value?.state ?? "idle");
const scanLabel = computed(() => {
  if (isRescanning.value) return "Scanning…";
  if (scanState.value === "running") return "Scan running";
  if (scanStatus.value?.last_error) return "Scan error";
  return "Scan idle";
});
const scanKind = computed(() => {
  if (isRescanning.value) return "info";
  if (scanState.value === "running") return "warning";
  if (scanStatus.value?.last_error) return "error";
  return "success";
});

function stopPolling(): void {
  pollToken++;
  if (pollTimer !== null) {
    clearTimeout(pollTimer);
    pollTimer = null;
  }
}

function pollWhileScanning(response: AchievementsResponse): void {
  stopPolling();
  if (!isAchievementScanRunning(response)) return;
  const token = pollToken;
  let attempts = 0;
  const poll = async (): Promise<void> => {
    if (!alive || token !== pollToken) return;
    attempts++;
    try {
      const fresh = await props.service.getAchievements();
      if (!alive || token !== pollToken) return;
      data.value = fresh;
      cachedResponse = fresh;
      if (isAchievementScanRunning(fresh) && attempts < 20) {
        pollTimer = setTimeout(() => void poll(), 3000);
      }
    } catch {
      if (alive && token === pollToken && attempts < 20) {
        pollTimer = setTimeout(() => void poll(), 3000);
      }
    }
  };
  pollTimer = setTimeout(() => void poll(), 3000);
}

async function loadAchievements(forceRefresh = false): Promise<void> {
  if (!forceRefresh && cachedResponse) data.value = cachedResponse;
  if (!data.value) loading.value = true;
  error.value = "";
  try {
    const response = await props.service.getAchievements();
    if (!alive) return;
    data.value = response;
    cachedResponse = response;
    loading.value = false;
    pollWhileScanning(response);
  } catch (cause) {
    if (!alive) return;
    loading.value = false;
    error.value = "Failed to load achievements: " + (cause instanceof Error ? cause.message : "Unknown error");
  }
}

async function loadRecentUnlocks(): Promise<void> {
  try {
    const result = await props.service.getRecentUnlocks();
    if (alive) recentUnlocks.value = result;
  } catch {
    // Recent unlocks are non-critical, matching the Android silent refresh.
  }
}

async function refresh(): Promise<void> {
  await Promise.all([loadAchievements(true), loadRecentUnlocks()]);
}

async function rescan(): Promise<void> {
  if (isRescanning.value) return;
  isRescanning.value = true;
  toast.value = "";
  try {
    const response = await props.service.rescanAchievements();
    if (!alive) return;
    data.value = response;
    cachedResponse = response;
    isRescanning.value = false;
    toast.value = "Rescan complete";
    pollWhileScanning(response);
  } catch (cause) {
    if (!alive) return;
    isRescanning.value = false;
    toast.value = "Rescan failed: " + (cause instanceof Error ? cause.message : "Unknown error");
  }
}

async function resetState(): Promise<void> {
  if (isResetting.value) return;
  isResetting.value = true;
  showResetDialog.value = false;
  stopPolling();
  try {
    await props.service.resetAchievementState();
    if (!alive) return;
    isResetting.value = false;
    cachedResponse = null;
    data.value = null;
    toast.value = "Achievement state reset";
    await loadAchievements(true);
  } catch (cause) {
    if (!alive) return;
    isResetting.value = false;
    toast.value = "Reset failed: " + (cause instanceof Error ? cause.message : "Unknown error");
  }
}

function toggleCriteria(id: string): void {
  const next = new Set(expandedCriteria.value);
  if (next.has(id)) next.delete(id); else next.add(id);
  expandedCriteria.value = next;
}

function formatTime(value?: number | null): string {
  return value == null ? "" : formatAchievementTimestamp(value);
}

function progressPercent(item: Achievement): number {
  return Math.max(0, Math.min(100, item.progress_pct ?? 0));
}

function statusText(item: Achievement): string {
  if (item.unlocked) return item.tier || "🏆";
  if (item.state === "secret") return "❓";
  if (item.discovered) return "🔓";
  return "❓";
}

onMounted(() => {
  void loadAchievements();
  void loadRecentUnlocks();
});
onUnmounted(() => {
  alive = false;
  stopPolling();
});
</script>

<template>
  <section class="achievements-page">
    <header class="achievements-heading">
      <div>
        <h1>Achievements</h1>
        <p class="muted">Discover progress and unlock milestones recorded by Hermes.</p>
      </div>
      <div class="achievements-heading-actions">
        <button class="control" type="button" :disabled="loading || isRescanning" @click="refresh">Refresh</button>
        <details class="achievement-menu">
          <summary class="control" aria-label="Achievement actions">More</summary>
          <div class="achievement-menu-items">
            <button type="button" :disabled="isRescanning" @click="showMenu = false; void rescan()">Rescan achievements</button>
            <button type="button" class="achievement-danger" :disabled="isResetting" @click="showResetDialog = true">Reset state</button>
          </div>
        </details>
      </div>
    </header>

    <p v-if="toast" class="achievement-toast" role="status">{{ toast }}</p>
    <p v-if="error && data" class="achievement-warning" role="status">{{ error }}. Showing the last available snapshot.</p>

    <div v-if="loading && !data" class="panel achievement-state">Loading achievements…</div>
    <div v-else-if="error && !data" class="panel achievement-state">
      <p>{{ error }}</p>
      <button class="control" type="button" @click="loadAchievements()">Retry</button>
    </div>
    <div v-else-if="data" class="achievements-content">
      <div class="achievement-search">
        <input v-model="query" class="field-input" type="search" placeholder="Search achievements…" aria-label="Search achievements" />
      </div>

      <section class="achievement-stats">
        <div class="achievement-stat" data-kind="unlocked"><strong>{{ data.unlocked_count }}</strong><span>Unlocked</span></div>
        <div class="achievement-stat" data-kind="discovered"><strong>{{ data.discovered_count }}</strong><span>Discovered</span></div>
        <div class="achievement-stat" data-kind="secret"><strong>{{ data.secret_count }}</strong><span>Secret</span></div>
        <div class="achievement-stat"><strong>{{ data.total_count }}</strong><span>Total</span></div>
      </section>

      <div class="achievement-scan-row">
        <span class="achievement-badge" :data-kind="scanKind">{{ scanLabel }}</span>
        <span v-if="data.is_stale" class="achievement-badge" data-kind="warning">Cached / stale</span>
        <span v-if="scanStatus?.run_count" class="muted">Scan #{{ scanStatus.run_count }}</span>
        <span v-if="scanStatus?.last_error" class="achievement-warning">{{ scanStatus.last_error }}</span>
      </div>

      <div v-if="categories.length" class="achievement-filter-row" aria-label="Filter by category">
        <button type="button" class="achievement-filter" :aria-pressed="activeCategory === null" @click="activeCategory = null">All categories</button>
        <button v-for="category in categories" :key="category" type="button" class="achievement-filter" :aria-pressed="activeCategory === category" @click="activeCategory = activeCategory === category ? null : category">{{ category }}</button>
      </div>
      <div class="achievement-filter-row" aria-label="Filter by state">
        <button type="button" class="achievement-filter" :aria-pressed="activeState === null" @click="activeState = null">All states</button>
        <button type="button" class="achievement-filter" :aria-pressed="activeState === 'unlocked'" @click="activeState = activeState === 'unlocked' ? null : 'unlocked'">Unlocked</button>
        <button type="button" class="achievement-filter" :aria-pressed="activeState === 'discovered'" @click="activeState = activeState === 'discovered' ? null : 'discovered'">Discovered</button>
        <button type="button" class="achievement-filter" :aria-pressed="activeState === 'secret'" @click="activeState = activeState === 'secret' ? null : 'secret'">Secret</button>
      </div>

      <section v-if="recentUnlocks.length" class="achievement-recent">
        <h2>Recent unlocks</h2>
        <article v-for="unlock in recentUnlocks.slice(0, 3)" :key="unlock.id" class="panel achievement-recent-card">
          <span class="achievement-emoji">{{ achievementIconEmoji(unlock.icon) }}</span>
          <div class="achievement-recent-main">
            <strong>{{ unlock.name }}</strong>
            <small v-if="unlock.tier">{{ unlock.tier }}</small>
          </div>
          <time v-if="unlock.unlocked_at" class="muted">{{ formatTime(unlock.unlocked_at) }}</time>
        </article>
      </section>

      <p class="muted achievement-count">Showing {{ filteredAchievements.length }} of {{ data.total_count }} achievements</p>

      <div v-if="!filteredAchievements.length" class="panel achievement-state">
        <h2>{{ data.achievements.length ? "No matching achievements" : "No achievements found" }}</h2>
        <p class="muted">{{ data.achievements.length ? "Try changing your search or filters." : "The achievements plugin has not returned any records." }}</p>
      </div>

      <article v-for="item in filteredAchievements" :key="item.id" class="panel achievement-card" :data-state="item.unlocked ? 'unlocked' : item.discovered ? 'discovered' : 'locked'">
        <header class="achievement-card-header">
          <span class="achievement-emoji">{{ achievementIconEmoji(item.icon) }}</span>
          <div class="achievement-card-title">
            <h2>{{ item.name }}</h2>
            <small v-if="item.category">{{ item.category }}</small>
          </div>
          <span class="achievement-tier" :data-kind="item.unlocked ? 'unlocked' : item.state === 'secret' ? 'secret' : 'locked'">{{ statusText(item) }}</span>
        </header>
        <p v-if="item.description" class="achievement-description">{{ item.description }}</p>

        <div v-if="item.discovered && !item.unlocked" class="achievement-progress-block">
          <div class="achievement-progress-labels">
            <span>Progress: {{ Math.trunc(item.progress ?? 0) }} / {{ Math.trunc(item.next_threshold ?? 0) }}</span>
            <span>{{ Math.trunc(progressPercent(item)) }}%</span>
          </div>
          <div class="achievement-progress-track"><span :style="{ width: progressPercent(item) + '%' }"></span></div>
        </div>
        <p v-if="item.unlocked_at && item.unlocked" class="achievement-unlocked-at">Unlocked {{ formatTime(item.unlocked_at) }}</p>

        <div v-if="item.criteria" class="achievement-criteria">
          <button type="button" :aria-expanded="expandedCriteria.has(item.id)" @click="toggleCriteria(item.id)">
            {{ expandedCriteria.has(item.id) ? "Hide criteria" : "Show criteria" }}
          </button>
          <p v-if="expandedCriteria.has(item.id)">{{ item.criteria }}</p>
        </div>
      </article>
    </div>

    <div v-if="showResetDialog" class="achievement-scrim" role="presentation" @click.self="showResetDialog = false">
      <section class="achievement-dialog" role="dialog" aria-modal="true" aria-labelledby="achievement-reset-title">
        <h2 id="achievement-reset-title">Reset achievement state?</h2>
        <p>This clears the recorded achievement state. This action cannot be undone.</p>
        <footer>
          <button class="control" type="button" :disabled="isResetting" @click="showResetDialog = false">Cancel</button>
          <button class="primary-button achievement-danger" type="button" :disabled="isResetting" @click="void resetState()">{{ isResetting ? "Resetting…" : "Reset state" }}</button>
        </footer>
      </section>
    </div>
  </section>
</template>

<style scoped>
.achievements-page { display: grid; gap: 14px; }
.achievements-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 14px; }
.achievements-heading h1 { margin: 0 0 6px; }
.achievements-heading p { margin: 0; }
.achievements-heading-actions { display: flex; align-items: center; gap: 8px; }
.achievement-menu { position: relative; }
.achievement-menu summary { list-style: none; cursor: pointer; }
.achievement-menu summary::-webkit-details-marker { display: none; }
.achievement-menu-items { position: absolute; z-index: 5; inset-inline-end: 0; top: calc(100% + 4px); display: grid; min-width: 190px; padding: 6px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); box-shadow: 0 10px 28px #0003; }
.achievement-menu-items button { border: 0; border-radius: 8px; padding: 9px 10px; background: transparent; color: var(--md-sys-color-on-surface); text-align: start; cursor: pointer; }
.achievement-menu-items button:hover { background: var(--md-sys-color-surface-container-highest); }
.achievement-danger { color: var(--hermes-status-error); }
.achievement-toast { color: var(--hermes-status-success); margin: 0; }
.achievement-warning { color: var(--hermes-status-warning); font-size: var(--md-sys-typescale-body-small-font-size); }
.achievements-content { display: grid; gap: 14px; }
.achievement-search input { width: 100%; }
.achievement-stats { display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; }
.achievement-stat { display: grid; justify-items: center; gap: 4px; padding: 12px 8px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container); color: var(--md-sys-color-on-surface-variant); }
.achievement-stat strong { font-size: var(--md-sys-typescale-title-large-font-size); color: var(--md-sys-color-on-surface); }
.achievement-stat span { font-size: var(--md-sys-typescale-label-small-font-size); }
.achievement-stat[data-kind="unlocked"] strong { color: var(--md-sys-color-primary); }
.achievement-stat[data-kind="discovered"] strong { color: var(--md-sys-color-tertiary); }
.achievement-stat[data-kind="secret"] strong { color: var(--hermes-status-error); }
.achievement-scan-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.achievement-badge { padding: 4px 9px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-small-font-size); }
.achievement-badge[data-kind="success"] { color: var(--hermes-status-success); }
.achievement-badge[data-kind="info"] { color: var(--md-sys-color-primary); }
.achievement-badge[data-kind="warning"] { color: var(--hermes-status-warning); }
.achievement-badge[data-kind="error"] { color: var(--hermes-status-error); }
.achievement-filter-row { display: flex; gap: 7px; overflow-x: auto; padding-bottom: 2px; }
.achievement-filter { flex: 0 0 auto; padding: 8px 12px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: 999px; background: var(--md-sys-color-surface-container); color: var(--md-sys-color-on-surface-variant); cursor: pointer; white-space: nowrap; }
.achievement-filter[aria-pressed="true"] { background: var(--md-sys-color-secondary-container); border-color: transparent; color: var(--md-sys-color-on-secondary-container); }
.achievement-recent { display: grid; gap: 8px; }
.achievement-recent h2 { margin: 0; font-size: var(--md-sys-typescale-title-medium-font-size); }
.achievement-recent-card { display: flex; align-items: center; gap: 12px; padding: 12px; }
.achievement-emoji { font-size: 28px; line-height: 1; flex: 0 0 auto; }
.achievement-recent-main { display: grid; gap: 3px; flex: 1; min-width: 0; }
.achievement-recent-main small { color: var(--md-sys-color-primary); }
.achievement-recent-card time { font-size: var(--md-sys-typescale-label-small-font-size); }
.achievement-count { margin: 0; font-size: var(--md-sys-typescale-label-medium-font-size); }
.achievement-card { display: grid; gap: 10px; padding: 16px; }
.achievement-card[data-state="unlocked"] { border-color: var(--md-sys-color-primary); background: color-mix(in srgb, var(--md-sys-color-primary-container) 35%, var(--md-sys-color-surface-container)); }
.achievement-card[data-state="discovered"] { background: var(--md-sys-color-surface-container-high); }
.achievement-card-header { display: flex; align-items: center; gap: 10px; }
.achievement-card-title { min-width: 0; flex: 1; display: grid; gap: 3px; }
.achievement-card-title h2 { margin: 0; font-size: var(--md-sys-typescale-title-medium-font-size); overflow-wrap: anywhere; }
.achievement-card-title small { color: var(--md-sys-color-on-surface-variant); }
.achievement-tier { font-size: var(--md-sys-typescale-label-large-font-size); font-weight: 600; }
.achievement-tier[data-kind="unlocked"] { color: var(--md-sys-color-primary); }
.achievement-tier[data-kind="secret"] { color: var(--hermes-status-error); }
.achievement-description { margin: 0; color: var(--md-sys-color-on-surface-variant); }
.achievement-progress-block { display: grid; gap: 7px; }
.achievement-progress-labels { display: flex; justify-content: space-between; gap: 8px; font-size: var(--md-sys-typescale-body-small-font-size); }
.achievement-progress-track { height: 8px; overflow: hidden; border-radius: 999px; background: var(--md-sys-color-surface-container-highest); }
.achievement-progress-track span { display: block; height: 100%; border-radius: inherit; background: var(--md-sys-color-tertiary); }
.achievement-unlocked-at { margin: 0; color: var(--md-sys-color-primary); font-size: var(--md-sys-typescale-label-small-font-size); }
.achievement-criteria { display: grid; gap: 8px; }
.achievement-criteria button { justify-self: start; border: 0; padding: 0; background: transparent; color: var(--md-sys-color-primary); cursor: pointer; font: inherit; font-size: var(--md-sys-typescale-label-medium-font-size); }
.achievement-criteria p { margin: 0; padding: 10px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); white-space: pre-wrap; }
.achievement-state { display: grid; justify-items: center; gap: 10px; padding: 28px; text-align: center; }
.achievement-state p { margin: 0; }
.achievement-scrim { position: fixed; inset: 0; z-index: 30; display: grid; place-items: center; padding: 16px; background: #0008; }
.achievement-dialog { width: min(480px, 100%); display: grid; gap: 14px; padding: 22px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container); }
.achievement-dialog h2, .achievement-dialog p { margin: 0; }
.achievement-dialog footer { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
@media (max-width: 600px) {
  .achievements-heading { flex-direction: column; }
  .achievement-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .achievement-recent-card { align-items: flex-start; flex-wrap: wrap; }
  .achievement-recent-card time { width: 100%; margin-inline-start: 40px; }
}
</style>
