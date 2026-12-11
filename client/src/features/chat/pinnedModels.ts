export const PINNED_MODELS_STORAGE_KEY = "hermes-web:pinned-models:v1";

export interface PinnedModel {
  providerSlug: string;
  modelName: string;
}

type PinnedModelStorage = Pick<Storage, "getItem" | "setItem">;

function normalizePinnedModels(value: unknown): PinnedModel[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set<string>();
  const result: PinnedModel[] = [];
  for (const item of value) {
    if (typeof item !== "object" || item === null) continue;
    const row = item as Record<string, unknown>;
    const providerSlug = typeof row.providerSlug === "string" ? row.providerSlug.trim() : "";
    const modelName = typeof row.modelName === "string" ? row.modelName.trim() : "";
    if (!providerSlug || !modelName) continue;
    const key = providerSlug + "\u0000" + modelName;
    if (seen.has(key)) continue;
    seen.add(key);
    result.push({ providerSlug, modelName });
  }
  return result;
}

export function loadPinnedModels(storage: Pick<PinnedModelStorage, "getItem"> | null, key: string): PinnedModel[] {
  if (!storage) return [];
  try {
    const raw = storage.getItem(key);
    return raw ? normalizePinnedModels(JSON.parse(raw) as unknown) : [];
  } catch {
    return [];
  }
}

export function savePinnedModels(
  storage: Pick<PinnedModelStorage, "setItem"> | null,
  key: string,
  models: PinnedModel[]
): boolean {
  if (!storage) return false;
  try {
    storage.setItem(key, JSON.stringify(normalizePinnedModels(models)));
    return true;
  } catch {
    return false;
  }
}

export function togglePinnedModel(
  models: PinnedModel[],
  providerSlug: string,
  modelName: string
): PinnedModel[] {
  const exists = models.some(item => item.providerSlug === providerSlug && item.modelName === modelName);
  return exists
    ? models.filter(item => item.providerSlug !== providerSlug || item.modelName !== modelName)
    : [...models, { providerSlug, modelName }];
}

export function isModelPinned(models: PinnedModel[], providerSlug: string, modelName: string): boolean {
  return models.some(item => item.providerSlug === providerSlug && item.modelName === modelName);
}
