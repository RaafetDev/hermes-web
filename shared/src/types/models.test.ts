import test from "node:test";
import assert from "node:assert/strict";
import {
  mergeModelInfoCapabilities, normalizeAuxiliaryModels, normalizeModelAssignment,
  normalizeModelOptions, normalizeModelInfo, normalizeMoaConfig, serializeMoaConfig
} from "./models.ts";

test("normalizes provider usage and capability maps", () => {
  const result = normalizeModelOptions({
    providers: [{
      slug: "openai", name: "OpenAI", models: ["gpt-4.1"], total_models: 1,
      capabilities: { "gpt-4.1": { supports_vision: true, context_window: 128000 } },
      usage: { windows: [{ label: "Weekly", used_percent: 34.7, resets_at: "2026-12-10T00:00:00Z" }] }
    }]
  });
  assert.equal(result.providers[0]?.slug, "openai");
  assert.deepEqual(result.providers[0]?.capabilities?.["gpt-4.1"], {
    fast: null, reasoning: null, daybreak: null, can_disable_reasoning: null, supports_tools: null,
    supports_vision: true, supports_reasoning: null, context_window: 128000, max_output_tokens: null, model_family: null
  });
  assert.equal(result.providers[0]?.usage?.windows?.[0]?.used_percent, 34.7);
});

test("enriches catalog capabilities with canonical model info without overwriting provider flags", () => {
  const catalog = normalizeModelOptions({
    providers: [{ slug: "openai", name: "OpenAI", models: ["gpt-4.1"], capabilities: { "gpt-4.1": { fast: true, supports_tools: false } } }]
  }).providers;
  const info = normalizeModelInfo({
    model: "gpt-4.1", provider: "OPENAI", auto_context_length: 128000, config_context_length: 0, effective_context_length: 128000,
    capabilities: { supports_tools: true, supports_vision: true, supports_reasoning: true, context_window: 128000, max_output_tokens: 16000, model_family: "gpt" }
  });
  const merged = mergeModelInfoCapabilities(catalog, info)[0]?.capabilities?.["gpt-4.1"];
  assert.equal(merged?.fast, true);
  assert.equal(merged?.supports_tools, true);
  assert.equal(merged?.supports_vision, true);
  assert.equal(merged?.context_window, 128000);
  assert.equal(merged?.max_output_tokens, 16000);
});

test("normalizes auxiliary assignments and expensive-model confirmation", () => {
  const auxiliary = normalizeAuxiliaryModels({ main: { provider: "openai", model: "gpt-4.1" }, tasks: [{ task: "vision", provider: "auto", model: "" }] });
  assert.deepEqual(auxiliary.main, { provider: "openai", model: "gpt-4.1" });
  assert.equal(auxiliary.tasks[0]?.task, "vision");
  assert.equal(normalizeModelAssignment({ ok: false, confirm_required: true, confirm_message: "Expensive" }).confirm_required, true);
});

test("normalizes MOA presets and omits Kotlin default/null fields on writes", () => {
  const result = normalizeMoaConfig({
    default_preset: "balanced", active_preset: "balanced",
    presets: { balanced: { reference_models: [{ provider: "openai", model: "gpt-4.1" }], aggregator: { provider: "openai", model: "gpt-4.1" }, reference_temperature: null } },
    reference_models: [], aggregator: { provider: "", model: "" }, reference_temperature: null
  });
  assert.equal(result.active_preset, "balanced");
  assert.equal(result.presets["balanced"]?.reference_models[0]?.provider, "openai");
  assert.equal(result.reference_temperature, null);
  assert.deepEqual(serializeMoaConfig(normalizeMoaConfig({})), {});
  assert.deepEqual(serializeMoaConfig(result), {
    default_preset: "balanced", active_preset: "balanced",
    presets: { balanced: { reference_models: [{ provider: "openai", model: "gpt-4.1" }], aggregator: { provider: "openai", model: "gpt-4.1" } } }
  });
});
