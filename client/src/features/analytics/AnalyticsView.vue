<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref } from "vue";
import {
  analyticsCalendarSeries,
  analyticsDailyTokens,
  analyticsSummary,
  formatAnalyticsCost,
  formatAnalyticsTokens,
  recordedActualCost,
  recordedEstimate,
  type AnalyticsDailyEntry,
  type AnalyticsResponse,
  type ModelsAnalyticsModelEntry,
  type ModelsAnalyticsResponse
} from "@hermes-web/shared/types";
import { HermesAnalyticsService } from "../../services/analytics/analyticsService";

const props = defineProps<{ service: HermesAnalyticsService }>();
type AnalyticsTab = "overview" | "models" | "skills" | "tools";
interface CachedWindow { usage?: AnalyticsResponse; models?: ModelsAnalyticsResponse; }
const windows = new Map<number, CachedWindow>();
const days = ref(30);
const tab = ref<AnalyticsTab>("overview");
const tabs: AnalyticsTab[] = ["overview", "models", "skills", "tools"];
const usage = ref<AnalyticsResponse | null>(null);
const models = ref<ModelsAnalyticsResponse | null>(null);
const usageLoading = ref(true);
const modelsLoading = ref(true);
const usageError = ref("");
const modelsError = ref("");
const showDaily = ref(false);
const showAuxiliary = ref(false);
let generation = 0;

const summary = computed(() => usage.value ? analyticsSummary(usage.value) : null);
const calendar = computed(() => usage.value ? analyticsCalendarSeries(usage.value) : []);
const dailyTokenBars = computed(() => buildBars(calendar.value, analyticsDailyTokens));
const dailyCostBars = computed(() => buildBars(calendar.value, entry => recordedEstimate(entry.estimated_cost) ?? 0));
const auxiliaryModels = computed(() => usage.value?.by_model.filter(entry => entry.aux_tasks.length > 0) ?? []);
const modelRows = computed(() => {
  if (models.value?.models.length) return models.value.models.map(model => ({ kind: "detailed" as const, model }));
  return (usage.value?.by_model ?? []).map(model => ({ kind: "fallback" as const, model }));
});
const isOverviewEmpty = computed(() => {
  if (!usage.value || !summary.value) return false;
  const totals = usage.value.totals;
  return totals.total_sessions === 0
    && totals.total_api_calls === 0
    && summary.value.tokens === 0
    && usage.value.daily.length === 0
    && usage.value.by_task.length === 0;
});

function buildBars(entries: AnalyticsDailyEntry[], value: (entry: AnalyticsDailyEntry) => number) {
  const max = Math.max(0, ...entries.map(value));
  return entries.map(entry => ({
    day: entry.day,
    value: value(entry),
    height: max > 0 ? Math.max(0, value(entry) / max * 100) : 0
  }));
}

function formatDate(day: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(day);
  if (!match) return day;
  return new Intl.DateTimeFormat(undefined, { month: "short", day: "numeric", timeZone: "UTC" })
    .format(new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, Number(match[3]))));
}

function formatLastUsed(timestamp?: number | null): string | null {
  if (timestamp == null || !Number.isFinite(timestamp)) return null;
  const date = new Date(timestamp * 1000);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString();
}

function formatTokens(value?: number | null): string {
  return value == null ? "Unavailable" : formatAnalyticsTokens(value);
}

function formatCost(value?: number | null): string {
  const recorded = recordedEstimate(value);
  return recorded == null ? "Unavailable" : formatAnalyticsCost(recorded);
}

function actualCost(value?: number | null): string {
  const recorded = recordedActualCost(value);
  return recorded == null ? "Unavailable" : formatAnalyticsCost(recorded);
}

async function load(nextDays = days.value): Promise<void> {
  const current = ++generation;
  const cached = windows.get(nextDays);
  usage.value = cached?.usage ?? null;
  models.value = cached?.models ?? null;
  usageLoading.value = !cached?.usage;
  modelsLoading.value = !cached?.models;
  usageError.value = "";
  modelsError.value = "";
  showDaily.value = false;
  showAuxiliary.value = false;

  const updated: CachedWindow = { ...cached };
  const loadUsage = async (): Promise<void> => {
    try {
      const result = await props.service.getUsage(nextDays);
      if (current !== generation) return;
      usage.value = result;
      updated.usage = result;
      windows.set(nextDays, { ...updated });
    } catch (cause) {
      if (current === generation) usageError.value = cause instanceof Error ? cause.message : "Usage analytics unavailable.";
    } finally {
      if (current === generation) usageLoading.value = false;
    }
  };
  const loadModels = async (): Promise<void> => {
    try {
      const result = await props.service.getModels(nextDays);
      if (current !== generation) return;
      models.value = result;
      updated.models = result;
      windows.set(nextDays, { ...updated });
    } catch (cause) {
      if (current === generation) modelsError.value = cause instanceof Error ? cause.message : "Model analytics unavailable.";
    } finally {
      if (current === generation) modelsLoading.value = false;
    }
  };
  await Promise.all([loadUsage(), loadModels()]);
}

function selectDays(value: number): void {
  if (![7, 30, 90].includes(value) || value === days.value) return;
  days.value = value;
  void load(value);
}

function retry(): void {
  void load(days.value);
}

onMounted(() => void load());
onUnmounted(() => { generation++; });
</script>

<template>
  <section class="analytics-page">
    <header class="analytics-heading">
      <div>
        <h1>Analytics</h1>
        <p class="muted">Recorded local usage for the selected profile, not provider billing.</p>
      </div>
      <button class="control" type="button" @click="retry">Refresh</button>
    </header>

    <div class="analytics-days" aria-label="Analytics time range">
      <button v-for="range in [7, 30, 90]" :key="range" type="button" class="analytics-chip" :aria-pressed="days === range" @click="selectDays(range)">
        {{ range }} days
      </button>
    </div>

    <nav class="analytics-tabs" aria-label="Analytics sections">
      <button v-for="item in tabs" :key="item" type="button" :aria-current="tab === item ? 'page' : undefined" @click="tab = item">
        {{ item }}
      </button>
    </nav>

    <p v-if="usageError && usage" class="analytics-warning" role="status">Usage data may be stale: {{ usageError }}</p>
    <p v-if="modelsError && models" class="analytics-warning" role="status">Model data may be stale: {{ modelsError }}</p>

    <div v-if="(tab === 'overview' || tab === 'skills' || tab === 'tools') && usageLoading && !usage" class="panel analytics-state">Loading usage analytics…</div>
    <div v-else-if="(tab === 'overview' || tab === 'skills' || tab === 'tools') && usageError && !usage" class="panel analytics-state">
      <p>Usage analytics are unavailable.</p>
      <p class="muted">{{ usageError }}</p>
      <button class="control" type="button" @click="retry">Retry</button>
    </div>

    <template v-else-if="tab === 'overview' && usage">
      <div v-if="isOverviewEmpty" class="panel analytics-state">
        <h2>No usage recorded</h2>
        <p class="muted">There is no recorded session or API usage in this period.</p>
      </div>
      <template v-else>
        <section class="panel analytics-totals">
          <div class="analytics-hero-metrics">
            <div><strong>{{ formatTokens(summary?.tokens) }}</strong><span>Recorded tokens</span></div>
            <div><strong>{{ summary?.activeDays ?? 0 }}</strong><span>Active days</span></div>
          </div>
          <div class="analytics-metric-grid">
            <div><span>Sessions</span><strong>{{ usage.totals.total_sessions }}</strong></div>
            <div><span>API calls</span><strong>{{ usage.totals.total_api_calls }}</strong></div>
            <div><span>Input tokens</span><strong>{{ formatTokens(summary?.inputTokens) }}</strong></div>
            <div><span>Output tokens</span><strong>{{ formatTokens(summary?.outputTokens) }}</strong></div>
            <div><span>Cache read</span><strong>{{ formatTokens(usage.totals.total_cache_read) }}</strong></div>
            <div><span>Reasoning</span><strong>{{ formatTokens(usage.totals.total_reasoning) }}</strong></div>
          </div>
          <div class="analytics-cost-lines">
            <div><span>Estimated cost</span><strong>{{ formatCost(usage.totals.total_estimated_cost) }}</strong></div>
            <div><span>Actual recorded cost</span><strong>{{ actualCost(usage.totals.total_actual_cost) }}</strong></div>
          </div>
          <p class="muted analytics-footnote">Cache and reasoning tokens are shown separately and are not added again to the input/output total. Cost values are local recorded estimates, not reconciled provider billing.</p>
        </section>

        <section v-if="dailyTokenBars.some(bar => bar.value > 0)" class="panel analytics-chart-card">
          <h2>Daily tokens</h2>
          <div class="analytics-bars" role="img" :aria-label="'Daily token usage, peak ' + formatTokens(Math.max(...dailyTokenBars.map(bar => bar.value)))">
            <div v-for="bar in dailyTokenBars" :key="bar.day" class="analytics-bar-slot" :title="formatDate(bar.day) + ': ' + formatTokens(bar.value)">
              <span class="analytics-bar" :style="{ height: bar.height + '%' }"></span>
            </div>
          </div>
          <div class="analytics-chart-labels"><span>{{ calendar[0] ? formatDate(calendar[0].day) : "" }}</span><span>{{ calendar.length ? formatDate(calendar[calendar.length - 1]?.day ?? "") : "" }}</span></div>
          <p class="muted">Peak: {{ formatTokens(Math.max(...dailyTokenBars.map(bar => bar.value))) }}</p>
        </section>

        <section v-if="dailyCostBars.some(bar => bar.value > 0)" class="panel analytics-chart-card">
          <h2>Daily estimated cost</h2>
          <div class="analytics-bars" role="img" :aria-label="'Daily estimated cost, peak ' + formatCost(Math.max(...dailyCostBars.map(bar => bar.value)))">
            <div v-for="bar in dailyCostBars" :key="bar.day" class="analytics-bar-slot" :title="formatDate(bar.day) + ': ' + formatCost(bar.value)">
              <span class="analytics-bar" :style="{ height: bar.height + '%' }"></span>
            </div>
          </div>
          <div class="analytics-chart-labels"><span>{{ calendar[0] ? formatDate(calendar[0].day) : "" }}</span><span>{{ calendar.length ? formatDate(calendar[calendar.length - 1]?.day ?? "") : "" }}</span></div>
          <p class="muted">Peak: {{ formatCost(Math.max(...dailyCostBars.map(bar => bar.value))) }}</p>
        </section>

        <section v-if="calendar.length" class="panel analytics-disclosure">
          <button type="button" class="analytics-disclosure-trigger" :aria-expanded="showDaily" @click="showDaily = !showDaily">
            <span><strong>Daily details</strong><small>{{ calendar.length }} recorded calendar dates</small></span>
            <span>{{ showDaily ? "−" : "+" }}</span>
          </button>
          <div v-if="showDaily" class="analytics-list">
            <article v-for="entry in [...calendar].reverse()" :key="entry.day" class="analytics-row">
              <strong>{{ formatDate(entry.day) }}</strong>
              <span>{{ formatTokens(analyticsDailyTokens(entry)) }} tokens</span>
              <span>{{ entry.sessions }} sessions · {{ entry.api_calls }} API calls</span>
              <span>Estimate: {{ formatCost(entry.estimated_cost) }}</span>
            </article>
          </div>
        </section>

        <section v-if="usage.by_task.length || auxiliaryModels.length" class="panel analytics-disclosure">
          <button type="button" class="analytics-disclosure-trigger" :aria-expanded="showAuxiliary" @click="showAuxiliary = !showAuxiliary">
            <span><strong>Auxiliary usage</strong><small>Separate from main-session token totals</small></span>
            <span>{{ showAuxiliary ? "−" : "+" }}</span>
          </button>
          <div v-if="showAuxiliary" class="analytics-list">
            <article v-for="task in usage.by_task" :key="task.task" class="analytics-row">
              <strong>{{ task.task }}</strong>
              <span>{{ formatTokens((task.input_tokens ?? 0) + (task.output_tokens ?? 0)) }} tokens</span>
              <span>{{ task.api_calls }} API calls</span>
              <span>{{ task.models.join(", ") || "—" }}</span>
            </article>
            <h3 v-if="auxiliaryModels.length">Auxiliary by model</h3>
            <article v-for="model in auxiliaryModels" :key="model.model" class="analytics-row">
              <strong>{{ model.model }}</strong>
              <span>{{ model.aux_tasks.length }} auxiliary tasks</span>
              <span>{{ model.aux_tasks.map(task => task.task).join(", ") }}</span>
            </article>
          </div>
        </section>
      </template>
    </template>

    <template v-else-if="tab === 'models'">
      <div v-if="modelsLoading && !models && !usage?.by_model.length" class="panel analytics-state">Loading model analytics…</div>
      <p v-if="modelsError" class="analytics-warning" role="status">{{ models ? "Model data may be stale: " : "Model analytics unavailable: " }}{{ modelsError }}</p>
      <div v-if="modelRows.length" class="analytics-list">
        <article v-for="(row, index) in modelRows" :key="row.model.model + '-' + index" class="panel analytics-model-card">
          <h2>{{ row.model.model }}</h2>
          <p v-if="row.kind === 'detailed' && row.model.provider" class="muted">{{ row.model.provider }}</p>
          <div class="analytics-metric-grid">
            <div><span>Input</span><strong>{{ formatTokens(row.model.input_tokens) }}</strong></div>
            <div><span>Output</span><strong>{{ formatTokens(row.model.output_tokens) }}</strong></div>
            <div><span>Sessions</span><strong>{{ row.model.sessions }}</strong></div>
            <div><span>API calls</span><strong>{{ row.model.api_calls }}</strong></div>
          </div>
          <div class="analytics-cost-lines">
            <div><span>Estimated</span><strong>{{ formatCost(row.model.estimated_cost) }}</strong></div>
            <div v-if="row.kind === 'detailed'"><span>Actual recorded</span><strong>{{ actualCost(row.model.actual_cost) }}</strong></div>
          </div>
          <template v-if="row.kind === 'detailed'">
            <p v-if="row.model.cache_read_tokens != null || row.model.reasoning_tokens != null" class="muted">
              Cache: {{ formatTokens(row.model.cache_read_tokens) }} · Reasoning: {{ formatTokens(row.model.reasoning_tokens) }}
            </p>
            <p v-if="row.model.tool_calls != null || row.model.avg_tokens_per_session != null" class="muted">
              <span v-if="row.model.tool_calls != null">{{ row.model.tool_calls }} tool calls</span>
              <span v-if="row.model.tool_calls != null && row.model.avg_tokens_per_session != null"> · </span>
              <span v-if="row.model.avg_tokens_per_session != null && Number.isFinite(row.model.avg_tokens_per_session)">{{ row.model.avg_tokens_per_session.toFixed(1) }} average tokens/session</span>
            </p>
            <p v-if="formatLastUsed(row.model.last_used_at)" class="muted">Last used: {{ formatLastUsed(row.model.last_used_at) }}</p>
            <div v-if="row.model.capabilities && Object.values(row.model.capabilities).some(value => value != null)" class="analytics-capabilities">
              <span v-if="row.model.capabilities.supports_tools != null">Tools: {{ row.model.capabilities.supports_tools ? "Yes" : "No" }}</span>
              <span v-if="row.model.capabilities.supports_vision != null">Vision: {{ row.model.capabilities.supports_vision ? "Yes" : "No" }}</span>
              <span v-if="row.model.capabilities.supports_reasoning != null">Reasoning: {{ row.model.capabilities.supports_reasoning ? "Yes" : "No" }}</span>
              <span v-if="row.model.capabilities.context_window != null">Context: {{ formatTokens(row.model.capabilities.context_window) }}</span>
              <span v-if="row.model.capabilities.max_output_tokens != null">Max output: {{ formatTokens(row.model.capabilities.max_output_tokens) }}</span>
              <span v-if="row.model.capabilities.model_family">{{ row.model.capabilities.model_family }}</span>
            </div>
          </template>
        </article>
      </div>
      <div v-else-if="!modelsLoading" class="panel analytics-state">
        {{ modelsError ? "Model analytics are unavailable." : "No model data recorded for this period." }}
      </div>
    </template>

    <template v-else-if="tab === 'skills' && usage">
      <div v-if="!usage.skills.top_skills.length" class="panel analytics-state">No skill data recorded for this period.</div>
      <template v-else>
        <section class="panel analytics-totals">
          <h2>Skill totals</h2>
          <div class="analytics-metric-grid">
            <div><span>Distinct skills used</span><strong>{{ usage.skills.summary.distinct_skills_used }}</strong></div>
            <div><span>Total skill actions</span><strong>{{ usage.skills.summary.total_skill_actions }}</strong></div>
            <div><span>Loads / views</span><strong>{{ usage.skills.summary.total_skill_loads }}</strong></div>
            <div><span>Edits / manage</span><strong>{{ usage.skills.summary.total_skill_edits }}</strong></div>
          </div>
        </section>
        <article v-for="skill in usage.skills.top_skills" :key="skill.skill" class="panel analytics-row">
          <div><strong>{{ skill.skill }}</strong><small>{{ skill.total_count }} uses · {{ Math.trunc(skill.percentage) }}%</small></div>
          <span>{{ skill.view_count }} views · {{ skill.manage_count }} edits</span>
          <span v-if="formatLastUsed(skill.last_used_at)" class="muted">Last used: {{ formatLastUsed(skill.last_used_at) }}</span>
        </article>
      </template>
    </template>

    <template v-else-if="tab === 'tools' && usage">
      <div v-if="!usage.tools.length" class="panel analytics-state">No tool data recorded for this period.</div>
      <template v-else>
        <p class="muted">{{ usage.tools.length }} tools · {{ usage.tools.reduce((sum, item) => sum + item.count, 0) }} total calls</p>
        <article v-for="tool in usage.tools" :key="tool.tool" class="panel analytics-row">
          <div><strong>{{ tool.tool }}</strong><small>{{ tool.count }} uses · {{ Math.trunc(tool.percentage) }}%</small></div>
          <div class="analytics-progress"><span :style="{ width: Math.max(0, Math.min(100, tool.percentage)) + '%' }"></span></div>
        </article>
      </template>
    </template>
  </section>
</template>

<style scoped>
.analytics-page { display: grid; gap: 14px; }
.analytics-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.analytics-heading h1 { margin: 0 0 6px; }
.analytics-heading p { margin: 0; }
.analytics-days, .analytics-tabs { display: flex; gap: 6px; overflow-x: auto; }
.analytics-chip, .analytics-tabs button { border: 1px solid var(--md-sys-color-outline-variant); border-radius: 999px; padding: 8px 14px; background: var(--md-sys-color-surface-container); color: var(--md-sys-color-on-surface-variant); cursor: pointer; white-space: nowrap; }
.analytics-chip[aria-pressed="true"], .analytics-tabs button[aria-current="page"] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); border-color: transparent; }
.analytics-tabs { border-bottom: 1px solid var(--md-sys-color-outline-variant); padding-bottom: 8px; }
.analytics-tabs button { border-radius: 10px; border: 0; background: transparent; }
.analytics-totals { display: grid; gap: 16px; }
.analytics-hero-metrics { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.analytics-hero-metrics div, .analytics-metric-grid div, .analytics-cost-lines div { display: grid; gap: 4px; }
.analytics-hero-metrics strong { color: var(--md-sys-color-primary); font-size: 26px; font-weight: 700; }
.analytics-hero-metrics span, .analytics-metric-grid span, .analytics-cost-lines span { color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-body-small-font-size); }
.analytics-metric-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 14px; }
.analytics-metric-grid strong, .analytics-cost-lines strong { font-size: var(--md-sys-typescale-title-medium-font-size); overflow-wrap: anywhere; }
.analytics-cost-lines { display: flex; flex-wrap: wrap; gap: 18px 32px; border-top: 1px solid var(--md-sys-color-outline-variant); padding-top: 14px; }
.analytics-footnote { margin: -4px 0 0; font-size: var(--md-sys-typescale-body-small-font-size); }
.analytics-chart-card { display: grid; gap: 10px; }
.analytics-chart-card h2, .analytics-totals h2 { margin: 0; font-size: var(--md-sys-typescale-title-medium-font-size); }
.analytics-bars { height: 112px; display: flex; align-items: flex-end; gap: 2px; border-bottom: 1px solid var(--md-sys-color-outline-variant); }
.analytics-bar-slot { height: 100%; flex: 1 1 0; min-width: 2px; display: flex; align-items: flex-end; justify-content: center; }
.analytics-bar { width: min(72%, 16px); min-height: 0; border-radius: 3px 3px 0 0; background: var(--md-sys-color-primary); }
.analytics-chart-labels { display: flex; justify-content: space-between; color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-small-font-size); }
.analytics-chart-card p { margin: 0; }
.analytics-disclosure { display: grid; gap: 12px; }
.analytics-disclosure-trigger { display: flex; align-items: center; justify-content: space-between; width: 100%; padding: 0; border: 0; background: transparent; color: var(--md-sys-color-on-surface); text-align: start; cursor: pointer; }
.analytics-disclosure-trigger span:first-child { display: grid; gap: 4px; }
.analytics-disclosure-trigger small { color: var(--md-sys-color-on-surface-variant); }
.analytics-list { display: grid; gap: 10px; }
.analytics-list h3 { margin: 8px 0 0; }
.analytics-row { display: flex; align-items: center; justify-content: space-between; flex-wrap: wrap; gap: 8px 16px; }
.analytics-row strong { overflow-wrap: anywhere; }
.analytics-row > div:first-child { display: grid; gap: 4px; }
.analytics-row small { color: var(--md-sys-color-on-surface-variant); }
.analytics-model-card { display: grid; gap: 10px; }
.analytics-model-card h2 { margin: 0; overflow-wrap: anywhere; }
.analytics-model-card p { margin: 0; }
.analytics-capabilities { display: flex; flex-wrap: wrap; gap: 6px; }
.analytics-capabilities span { padding: 4px 8px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-small-font-size); }
.analytics-progress { width: min(160px, 35%); height: 7px; border-radius: 999px; overflow: hidden; background: var(--md-sys-color-surface-container-high); }
.analytics-progress span { display: block; height: 100%; border-radius: inherit; background: var(--md-sys-color-primary); }
.analytics-state { display: grid; justify-items: center; gap: 8px; padding: 28px; text-align: center; }
.analytics-state h2, .analytics-state p { margin: 0; }
.analytics-warning { margin: 0; color: var(--hermes-status-warning); font-size: var(--md-sys-typescale-body-small-font-size); }
@media (max-width: 560px) {
  .analytics-heading { align-items: stretch; flex-direction: column; }
  .analytics-heading button { align-self: flex-start; }
  .analytics-metric-grid { gap: 12px; }
  .analytics-row { align-items: flex-start; flex-direction: column; }
  .analytics-progress { width: 100%; }
}
</style>
