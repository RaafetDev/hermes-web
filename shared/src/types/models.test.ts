import { describe, expect, it } from "vitest";
import {
  mergeModelInfoCapabilities, normalizeAuxiliaryModels, normalizeModelAssignment,
  normalizeModelOptions, normalizeModelInfo, normalizeMoaConfig, serializeMoaConfig
} from "./models.js";

describe("model catalog normalization", () => {
  it("normalizes provider usage and capability maps", () => {
    const result = normalizeModelOptions({
      providers: [{
        slug: "openai", name: "OpenAI", models: ["gpt-4.1"], total_models: 1,
        capabilities: { "gpt-4.1": { supports_vision: true, context_window: 128000 } },
        usage: { windows: [{ label: "Weekly", used_percent: 34.7, resets_at: "2026-12-10T00:00:00Z" }] }
      }]
    });
    expect(result.providers[0]!).toMatchObject({
      slug: "openai", models: ["gpt-4.1"],
      capabilities: { "gpt-4.1": { supports_vision: true, context_window: 128000 } },
      usage: { windows: [{ label: "Weekly", used_percent: 34.7 }] }
    });
  });

  it("enriches catalog capabilities with canonical model info without overwriting provider flags", () => {
    const catalog = normalizeModelOptions({
      providers: [{ slug: "openai", name: "OpenAI", models: ["gpt-4.1"], capabilities: { "gpt-4.1": { fast: true, supports_tools: false } } }]
    }).providers;
    const info = normalizeModelInfo({ model: "gpt-4.1", provider: "OPENAI", auto_context_length: 128000, config_context_length: 0, effective_context_length: 128000,
      capabilities: { supports_tools: true, supports_vision: true, supports_reasoning: true, context_window: 128000, max_output_tokens: 16000, model_family: "gpt" } });
    expect(mergeModelInfoCapabilities(catalog, info)[0]!.capabilities?.["gpt-4.1"]).toMatchObject({
      fast: true, supports_tools: true, supports_vision: true, context_window: 128000, max_output_tokens: 16000
    });
  });

  it("normalizes auxiliary assignments and expensive-model confirmation", () => {
    expect(normalizeAuxiliaryModels({ main: { provider: "openai", model: "gpt-4.1" }, tasks: [{ task: "vision", provider: "auto", model: "" }] })).toMatchObject({
      main: { provider: "openai", model: "gpt-4.1" }, tasks: [{ task: "vision", provider: "auto" }]
    });
    expect(normalizeModelAssignment({ ok: false, confirm_required: true, confirm_message: "Expensive" })).toMatchObject({
      ok: false, confirm_required: true, confirm_message: "Expensive"
    });
  });

  it("normalizes MOA presets while preserving nullable provider defaults", () => {
    const result = normalizeMoaConfig({
      default_preset: "balanced", active_preset: "balanced",
      presets: { balanced: { reference_models: [{ provider: "openai", model: "gpt-4.1" }], aggregator: { provider: "openai", model: "gpt-4.1" }, reference_temperature: null } },
      reference_models: [], aggregator: { provider: "", model: "" }, reference_temperature: null
    });
    expect(result.active_preset).toBe("balanced");
    expect(result.presets["balanced"]!.reference_models[0]!.provider).toBe("openai");
    expect(result.reference_temperature).toBeNull();
    expect(serializeMoaConfig(normalizeMoaConfig({}))).toEqual({});
    expect(serializeMoaConfig(result)).toMatchObject({ default_preset: "balanced", active_preset: "balanced", presets: { balanced: { reference_models: [{ provider: "openai", model: "gpt-4.1" }], aggregator: { provider: "openai", model: "gpt-4.1" } } } });
  });
});
