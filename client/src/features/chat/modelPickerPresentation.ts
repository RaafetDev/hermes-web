import type { ModelCapabilities, ModelProvider } from "@hermes-web/shared/types";

export type ProviderUsageStatus =
  | { kind: "limited"; resetsAt: number | null }
  | { kind: "low-quota"; percentLeft: number; resetsAt: number | null; critical: boolean };

function parseResetTimestamp(value: string | null | undefined): number | null {
  if (!value?.trim()) return null;
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? parsed : null;
}

/** Port of ModelCapabilities.reasoningSupport and ModelCapabilitySummary.kt. */
export function modelCapabilityLabels(capabilities: ModelCapabilities | null | undefined): string[] {
  if (!capabilities) return [];
  const labels: string[] = [];
  if (capabilities.supports_tools != null) labels.push(capabilities.supports_tools ? "Tools" : "No tools");
  if (capabilities.supports_vision != null) labels.push(capabilities.supports_vision ? "Vision" : "No vision");
  const reasoning = capabilities.supports_reasoning ?? capabilities.reasoning;
  if (reasoning != null) labels.push(reasoning ? "Reasoning" : "no reasoning");
  if (reasoning === true && capabilities.can_disable_reasoning === false) labels.push("reasoning always on");
  if (capabilities.context_window != null) labels.push(Math.trunc(capabilities.context_window / 1000) + "K ctx");
  if (capabilities.max_output_tokens != null) labels.push(Math.trunc(capabilities.max_output_tokens / 1000) + "K output");
  if (capabilities.model_family?.trim()) labels.push(capabilities.model_family);
  return labels;
}

/** Port of ProviderUsageStatus.usageStatus; model-scoped quota is not provider-wide. */
export function providerUsageStatus(provider: ModelProvider, now = Date.now()): ProviderUsageStatus | null {
  const limit = provider.limit;
  const providerWideLimit = !!limit && (limit.scope !== "models" || !limit.models || Object.keys(limit.models).length === 0);
  if (providerWideLimit) {
    const resetsAt = parseResetTimestamp(limit.resets_at);
    if (resetsAt === null || resetsAt > now) return { kind: "limited", resetsAt };
  }

  const candidates = (provider.usage?.windows ?? [])
    .filter(window => window.used_percent != null && window.scope !== "model")
    .map(window => ({ window, resetsAt: parseResetTimestamp(window.resets_at) }))
    .filter(item => item.resetsAt === null || item.resetsAt > now);
  candidates.sort((a, b) => (100 - (a.window.used_percent ?? 0)) - (100 - (b.window.used_percent ?? 0)));
  const tightest = candidates[0];
  if (!tightest) return null;
  const percentLeft = Math.round(Math.min(100, Math.max(0, 100 - (tightest.window.used_percent ?? 0))));
  if (percentLeft > 20) return null;
  return {
    kind: "low-quota",
    percentLeft,
    resetsAt: tightest.resetsAt,
    critical: percentLeft <= 10
  };
}

export function formatProviderUsageStatus(status: ProviderUsageStatus | null, locale?: string): string {
  if (!status) return "";
  const reset = status.resetsAt === null ? "" : new Date(status.resetsAt).toLocaleString(locale);
  if (status.kind === "limited") return reset ? "Limited until " + reset : "Limited";
  return reset
    ? status.percentLeft + "% quota left · resets " + reset
    : status.percentLeft + "% quota left";
}

export interface FilteredModelProvider {
  provider: ModelProvider;
  models: string[];
}

/** Mirrors ModelPickerDialog's provider/model search: provider matches retain all its models. */
export function filterModelProviders(providers: readonly ModelProvider[], query: string): FilteredModelProvider[] {
  const normalized = query.trim().toLowerCase();
  return providers.map(provider => {
    const providerMatches = !normalized ||
      provider.name.toLowerCase().includes(normalized) ||
      provider.slug.toLowerCase().includes(normalized);
    const models = provider.models.filter(model =>
      providerMatches || model.toLowerCase().includes(normalized)
    );
    return { provider, models };
  }).filter(entry => entry.models.length > 0);
}
