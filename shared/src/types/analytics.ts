export interface AnalyticsToolUsage {
  tool: string;
  count: number;
  percentage: number;
}

export interface AnalyticsDailyEntry {
  day: string;
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_tokens?: number | null;
  reasoning_tokens?: number | null;
  estimated_cost?: number | null;
  actual_cost?: number | null;
  sessions: number;
  api_calls: number;
}

export interface AnalyticsAuxiliaryTask {
  task: string;
  input_tokens?: number | null;
  output_tokens?: number | null;
  estimated_cost?: number | null;
  api_calls: number;
  models: string[];
}

export interface AnalyticsModelEntry {
  model: string;
  input_tokens?: number | null;
  output_tokens?: number | null;
  estimated_cost?: number | null;
  sessions: number;
  api_calls: number;
  aux_tasks: AnalyticsAuxiliaryTask[];
}

export interface AnalyticsTotals {
  total_input?: number | null;
  total_output?: number | null;
  total_cache_read?: number | null;
  total_reasoning?: number | null;
  total_estimated_cost?: number | null;
  total_actual_cost?: number | null;
  total_sessions: number;
  total_api_calls: number;
}

export interface AnalyticsSkillEntry {
  skill: string;
  view_count: number;
  manage_count: number;
  total_count: number;
  percentage: number;
  last_used_at?: number | null;
}

export interface AnalyticsSkillsSummary {
  total_skill_loads: number;
  total_skill_edits: number;
  total_skill_actions: number;
  distinct_skills_used: number;
}

export interface AnalyticsSkills {
  summary: AnalyticsSkillsSummary;
  top_skills: AnalyticsSkillEntry[];
}

export interface AnalyticsResponse {
  daily: AnalyticsDailyEntry[];
  by_model: AnalyticsModelEntry[];
  by_task: AnalyticsAuxiliaryTask[];
  totals: AnalyticsTotals;
  period_days: number;
  skills: AnalyticsSkills;
  tools: AnalyticsToolUsage[];
}

export interface AnalyticsModelCapabilities {
  supports_tools?: boolean | null;
  supports_vision?: boolean | null;
  supports_reasoning?: boolean | null;
  context_window?: number | null;
  max_output_tokens?: number | null;
  model_family?: string | null;
}

export interface ModelsAnalyticsModelEntry {
  model: string;
  provider: string;
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_tokens?: number | null;
  reasoning_tokens?: number | null;
  estimated_cost?: number | null;
  actual_cost?: number | null;
  sessions: number;
  api_calls: number;
  tool_calls?: number | null;
  last_used_at?: number | null;
  avg_tokens_per_session?: number | null;
  capabilities?: AnalyticsModelCapabilities | null;
}

export interface ModelsAnalyticsTotals {
  distinct_models: number;
  total_input?: number | null;
  total_output?: number | null;
  total_cache_read?: number | null;
  total_reasoning?: number | null;
  total_estimated_cost?: number | null;
  total_actual_cost?: number | null;
  total_sessions: number;
  total_api_calls: number;
}

export interface ModelsAnalyticsResponse {
  models: ModelsAnalyticsModelEntry[];
  totals: ModelsAnalyticsTotals;
  period_days: number;
}

export interface AnalyticsSummary {
  inputTokens: number;
  outputTokens: number;
  activeDays: number;
  estimatedCost: number | null;
  tokens: number;
}

export function recordedEstimate(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

export function recordedActualCost(value: number | null | undefined): number | null {
  return typeof value === "number" && Number.isFinite(value) && value > 0 ? value : null;
}

function analyticsDate(value: string): string | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isFinite(date.getTime()) && date.toISOString().slice(0, 10) === value ? value : null;
}

export function analyticsSummary(usage: AnalyticsResponse): AnalyticsSummary {
  const activeDates = new Set(
    usage.daily.filter(entry => entry.api_calls > 0).map(entry => analyticsDate(entry.day)).filter((day): day is string => day !== null)
  );
  const inputTokens = usage.totals.total_input ?? 0;
  const outputTokens = usage.totals.total_output ?? 0;
  return {
    inputTokens,
    outputTokens,
    activeDays: activeDates.size,
    estimatedCost: recordedEstimate(usage.totals.total_estimated_cost),
    tokens: inputTokens + outputTokens
  };
}

export function analyticsCalendarSeries(usage: AnalyticsResponse): AnalyticsDailyEntry[] {
  const dated = new Map<string, AnalyticsDailyEntry>();
  for (const entry of usage.daily) {
    const day = analyticsDate(entry.day);
    if (day) dated.set(day, entry);
  }
  const dates = [...dated.keys()].sort();
  const end = dates.at(-1);
  if (!end) return [];
  const start = dates[0]!;
  const endMs = Date.parse(`${end}T00:00:00.000Z`);
  const startMs = Math.max(Date.parse(`${start}T00:00:00.000Z`), endMs - 365 * 86_400_000);
  const result: AnalyticsDailyEntry[] = [];
  for (let time = startMs; time <= endMs; time += 86_400_000) {
    const day = new Date(time).toISOString().slice(0, 10);
    result.push(dated.get(day) ?? {
      day, sessions: 0, api_calls: 0
    });
  }
  return result;
}

export function analyticsDailyTokens(entry: AnalyticsDailyEntry): number {
  return (entry.input_tokens ?? 0) + (entry.output_tokens ?? 0);
}

export function formatAnalyticsTokens(value: number): string {
  if (value >= 1_000_000_000_000) return `${(value / 1_000_000_000_000).toFixed(1)}T`;
  if (value >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(1)}B`;
  if (value >= 1_000_000) return `${(value / 1_000_000).toFixed(1)}M`;
  if (value >= 1_000) return `${(value / 1_000).toFixed(1)}K`;
  return String(value);
}

export function formatAnalyticsCost(value: number): string {
  if (value < 0.01) return "<$0.01";
  if (value >= 100) return `$${Math.round(value).toLocaleString("en-US")}`;
  return `$${value.toFixed(2)}`;
}


type AnalyticsRecord = Record<string, unknown>;

function analyticsRecord(value: unknown): AnalyticsRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as AnalyticsRecord
    : {};
}

function analyticsArray(value: unknown): unknown[] {
  return Array.isArray(value) ? value : [];
}

/** Applies Kotlin serialization defaults to partially populated usage responses. */
export function normalizeAnalyticsResponse(value: unknown): AnalyticsResponse {
  const raw = analyticsRecord(value);
  const totals = analyticsRecord(raw.totals);
  const skills = analyticsRecord(raw.skills);
  const skillSummary = analyticsRecord(skills.summary);
  return {
    daily: analyticsArray(raw.daily).map(entry => ({
      day: "",
      sessions: 0,
      api_calls: 0,
      ...analyticsRecord(entry)
    }) as AnalyticsDailyEntry),
    by_model: analyticsArray(raw.by_model).map(entry => ({
      model: "",
      sessions: 0,
      api_calls: 0,
      aux_tasks: [],
      ...analyticsRecord(entry),
      aux_tasks: analyticsArray(analyticsRecord(entry).aux_tasks).map(task => ({
        task: "", api_calls: 0, models: [], ...analyticsRecord(task),
        models: analyticsArray(analyticsRecord(task).models)
      }))
    }) as AnalyticsModelEntry),
    by_task: analyticsArray(raw.by_task).map(task => ({
      task: "", api_calls: 0, models: [], ...analyticsRecord(task),
      models: analyticsArray(analyticsRecord(task).models)
    }) as AnalyticsAuxiliaryTask),
    totals: {
      total_sessions: 0,
      total_api_calls: 0,
      ...totals
    } as AnalyticsTotals,
    period_days: typeof raw.period_days === "number" ? raw.period_days : 0,
    skills: {
      summary: {
        total_skill_loads: 0,
        total_skill_edits: 0,
        total_skill_actions: 0,
        distinct_skills_used: 0,
        ...skillSummary
      } as AnalyticsSkillsSummary,
      top_skills: analyticsArray(skills.top_skills).map(skill => ({
        skill: "", view_count: 0, manage_count: 0, total_count: 0, percentage: 0,
        ...analyticsRecord(skill)
      }) as AnalyticsSkillEntry)
    },
    tools: analyticsArray(raw.tools).map(tool => ({
      tool: "", count: 0, percentage: 0, ...analyticsRecord(tool)
    }) as AnalyticsToolUsage)
  };
}

/** Applies Kotlin serialization defaults to per-model analytics responses. */
export function normalizeModelsAnalyticsResponse(value: unknown): ModelsAnalyticsResponse {
  const raw = analyticsRecord(value);
  const totals = analyticsRecord(raw.totals);
  return {
    models: analyticsArray(raw.models).map(model => ({
      model: "", provider: "", sessions: 0, api_calls: 0, ...analyticsRecord(model)
    }) as ModelsAnalyticsModelEntry),
    totals: {
      distinct_models: 0,
      total_sessions: 0,
      total_api_calls: 0,
      ...totals
    } as ModelsAnalyticsTotals,
    period_days: typeof raw.period_days === "number" ? raw.period_days : 0
  };
}
