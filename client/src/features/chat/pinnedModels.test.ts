import { describe, expect, it } from "vitest";
import { isModelPinned, loadPinnedModels, PINNED_MODELS_STORAGE_KEY, savePinnedModels, togglePinnedModel } from "./pinnedModels";

function memoryStorage() {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); }
  };
}

describe("pinned model preferences", () => {
  it("toggles provider/model pairs without duplicating them", () => {
    const first = togglePinnedModel([], "openai", "gpt-5");
    expect(first).toEqual([{ providerSlug: "openai", modelName: "gpt-5" }]);
    expect(isModelPinned(first, "openai", "gpt-5")).toBe(true);
    expect(togglePinnedModel(first, "openai", "gpt-5")).toEqual([]);
  });

  it("keeps identical model names from different providers distinct", () => {
    const pins = togglePinnedModel(
      [{ providerSlug: "openai", modelName: "model-x" }],
      "anthropic",
      "model-x"
    );
    expect(pins).toHaveLength(2);
    expect(isModelPinned(pins, "anthropic", "model-x")).toBe(true);
  });

  it("persists per supplied scope key and tolerates malformed storage", () => {
    const storage = memoryStorage();
    const pins = [
      { providerSlug: "openai", modelName: "gpt-5" },
      { providerSlug: "anthropic", modelName: "claude-sonnet" }
    ];
    expect(savePinnedModels(storage, "profile-a", pins)).toBe(true);
    expect(loadPinnedModels(storage, "profile-a")).toEqual(pins);
    expect(loadPinnedModels(storage, "profile-b")).toEqual([]);
    storage.setItem("broken", "{");
    expect(loadPinnedModels(storage, "broken")).toEqual([]);
  });

  it("uses one application-wide preference key independent of active server or profile", () => {
    expect(PINNED_MODELS_STORAGE_KEY).toBe("hermes-web:pinned-models:v1");
  });

  it("normalizes duplicates and invalid rows when loading", () => {
    const storage = memoryStorage();
    storage.setItem("pins", JSON.stringify([
      { providerSlug: "openai", modelName: "gpt-5" },
      { providerSlug: "openai", modelName: "gpt-5" },
      { providerSlug: "", modelName: "ignored" },
      null
    ]));
    expect(loadPinnedModels(storage, "pins")).toEqual([{ providerSlug: "openai", modelName: "gpt-5" }]);
  });
});
