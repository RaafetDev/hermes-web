import { describe, expect, it } from "vitest";
import type { ModelProvider } from "@hermes-web/shared/types";
import {
  filterModelProviders,
  formatProviderUsageStatus,
  modelCapabilityLabels,
  providerUsageStatus
} from "./modelPickerPresentation";

function provider(overrides: Partial<ModelProvider> = {}): ModelProvider {
  return {
    slug: "openai", name: "OpenAI", is_current: true, is_user_defined: false,
    models: ["gpt-test"], total_models: 1, source: null, authenticated: true,
    auth_type: "oauth", warning: null, capabilities: null, usage: null, limit: null,
    ...overrides
  };
}

describe("model picker presentation", () => {
  it("uses source-compatible capability fallback and label ordering", () => {
    expect(modelCapabilityLabels({
      supports_tools: true,
      supports_vision: false,
      reasoning: true,
      supports_reasoning: null,
      can_disable_reasoning: false,
      context_window: 128_000,
      max_output_tokens: 16_384,
      model_family: "gpt"
    })).toEqual([
      "Tools", "No vision", "Reasoning", "reasoning always on", "128K ctx", "16K output", "gpt"
    ]);
  });

  it("prefers supports_reasoning over the legacy reasoning alias", () => {
    expect(modelCapabilityLabels({ reasoning: true, supports_reasoning: false })).toEqual(["no reasoning"]);
  });

  it("filters provider groups by model or provider name while retaining all models for a provider match", () => {
    const providers = [
      provider({ slug: "openai", name: "OpenAI", models: ["gpt-a", "gpt-b"] }),
      provider({ slug: "anthropic", name: "Anthropic", models: ["claude-a", "claude-b"] })
    ];
    expect(filterModelProviders(providers, "claude")).toEqual([
      { provider: providers[1], models: ["claude-a", "claude-b"] }
    ]);
    expect(filterModelProviders(providers, "openai")).toEqual([
      { provider: providers[0], models: ["gpt-a", "gpt-b"] }
    ]);
    expect(filterModelProviders(providers, "gpt-a")).toEqual([
      { provider: providers[0], models: ["gpt-a"] }
    ]);
  });

  it("marks active provider-wide cooldowns as limited", () => {
    expect(providerUsageStatus(provider({
      limit: { resets_at: "2026-12-12T00:00:00Z", scope: "provider", models: null }
    }), Date.parse("2026-12-11T00:00:00Z"))).toEqual({
      kind: "limited", resetsAt: Date.parse("2026-12-12T00:00:00Z")
    });
  });

  it("ignores model-scoped limits and windows when computing provider health", () => {
    expect(providerUsageStatus(provider({
      limit: { resets_at: "2026-12-12T00:00:00Z", scope: "models", models: { "gpt-test": "limited" } },
      usage: { windows: [{ label: "model", used_percent: 99, resets_at: "2026-12-12T00:00:00Z", scope: "model" }] }
    }), Date.parse("2026-12-11T00:00:00Z"))).toBeNull();
  });

  it("uses the tightest active provider-wide window and rounds remaining quota", () => {
    expect(providerUsageStatus(provider({
      usage: { windows: [
        { label: "day", used_percent: 72, resets_at: "2026-12-12T00:00:00Z", scope: "provider" },
        { label: "week", used_percent: 91, resets_at: "2026-12-13T00:00:00Z", scope: "provider" },
        { label: "expired", used_percent: 100, resets_at: "2026-12-10T00:00:00Z", scope: "provider" }
      ] }
    }), Date.parse("2026-12-11T00:00:00Z"))).toEqual({
      kind: "low-quota", percentLeft: 9, resetsAt: Date.parse("2026-12-13T00:00:00Z"), critical: true
    });
  });

  it("does not surface a quota chip above the 20 percent threshold", () => {
    expect(providerUsageStatus(provider({
      usage: { windows: [{ label: "month", used_percent: 79, resets_at: null, scope: "provider" }] }
    }), Date.parse("2026-12-11T00:00:00Z"))).toBeNull();
  });

  it("formats limited and low-quota statuses without changing their classification", () => {
    expect(formatProviderUsageStatus({ kind: "limited", resetsAt: null })).toBe("Limited");
    expect(formatProviderUsageStatus({ kind: "low-quota", percentLeft: 10, resetsAt: null, critical: true }))
      .toBe("10% quota left");
  });
});
