import { describe, expect, it } from "vitest";
import {
  analyticsCalendarSeries,
  analyticsSummary,
  formatAnalyticsCost,
  formatAnalyticsTokens,
  normalizeAnalyticsResponse,
  normalizeModelsAnalyticsResponse,
  recordedActualCost,
  recordedEstimate,
  type AnalyticsResponse
} from "@hermes-web/shared/types";

function emptyUsage(overrides: Partial<AnalyticsResponse> = {}): AnalyticsResponse {
  return {
    daily: [],
    by_model: [],
    by_task: [],
    totals: { total_sessions: 0, total_api_calls: 0 },
    period_days: 0,
    skills: {
      summary: { total_skill_loads: 0, total_skill_edits: 0, total_skill_actions: 0, distinct_skills_used: 0 },
      top_skills: []
    },
    tools: [],
    ...overrides
  };
}

describe("AnalyticsSummary source parity", () => {
  it("counts distinct valid server dates with recorded API calls and fills calendar gaps", () => {
    const usage = emptyUsage({
      daily: [
        { day: "2026-12-01", api_calls: 3, sessions: 0 },
        { day: "2026-12-01", api_calls: 1, sessions: 0 },
        { day: "2026-12-03", api_calls: 0, sessions: 2 },
        { day: "", api_calls: 2, sessions: 0 }
      ],
      totals: { total_input: 12, total_output: 8, total_cache_read: 4, total_reasoning: 2, total_sessions: 2, total_api_calls: 4 }
    });
    expect(analyticsSummary(usage)).toEqual({
      inputTokens: 12, outputTokens: 8, activeDays: 1, estimatedCost: null, tokens: 20
    });
    expect(analyticsCalendarSeries(usage).map(entry => entry.day)).toEqual([
      "2026-12-01", "2026-12-02", "2026-12-03"
    ]);
  });

  it("does not present missing or non-finite actual cost as free", () => {
    for (const cost of [null, 0, -0.3, Number.NaN, Number.POSITIVE_INFINITY]) {
      expect(recordedActualCost(cost)).toBeNull();
    }
    expect(recordedActualCost(0.0004)).toBe(0.0004);
  });

  it("does not present unknown estimated cost as free", () => {
    for (const cost of [null, 0, -0.3, Number.NaN]) {
      expect(analyticsSummary(emptyUsage({ totals: { total_sessions: 0, total_api_calls: 0, total_estimated_cost: cost } })).estimatedCost).toBeNull();
    }
    expect(recordedEstimate(0.3)).toBe(0.3);
    expect(analyticsSummary(emptyUsage()).activeDays).toBe(0);
  });

  it("bounds calendar gaps to 365 days and formats tokens/costs without inventing values", () => {
    const series = analyticsCalendarSeries(emptyUsage({
      daily: [
        { day: "2020-01-01", api_calls: 1, sessions: 0 },
        { day: "2026-12-01", api_calls: 1, sessions: 0 }
      ]
    }));
    expect(series).toHaveLength(366);
    expect(series[0]?.day).toBe("2025-12-01");
    expect(formatAnalyticsTokens(1_250_000)).toBe("1.3M");
    expect(formatAnalyticsCost(0.0004)).toBe("<$0.01");
    expect(formatAnalyticsCost(12.345)).toBe("$12.35");
  });
});


describe("Kotlin default-value compatibility", () => {
  it("normalizes omitted usage collections and nested defaults", () => {
    const usage = normalizeAnalyticsResponse({
      by_model: [{ model: "m", aux_tasks: [{}] }],
      skills: {},
      totals: {}
    });
    expect(usage.daily).toEqual([]);
    expect(usage.totals.total_sessions).toBe(0);
    expect(usage.totals.total_api_calls).toBe(0);
    expect(usage.skills.summary.distinct_skills_used).toBe(0);
    expect(usage.by_model[0]?.aux_tasks[0]?.models).toEqual([]);
    expect(usage.tools).toEqual([]);
  });

  it("normalizes omitted per-model totals and provider fields", () => {
    const result = normalizeModelsAnalyticsResponse({ models: [{ model: "m" }], totals: {} });
    expect(result.models[0]).toMatchObject({ model: "m", provider: "", sessions: 0, api_calls: 0 });
    expect(result.totals.distinct_models).toBe(0);
    expect(result.totals.total_sessions).toBe(0);
  });
});
