export interface EnvVarConfig {
  is_set: boolean;
  redacted_value?: string | null;
  description?: string | null;
  url?: string | null;
  category?: string | null;
  is_password: boolean;
}

export type EnvVarMap = Record<string, EnvVarConfig>;

export interface EnvVarRevealRequest { key: string }
export interface EnvVarRevealResponse { key: string; value: string }
export interface EnvVarUpdate { key: string; value: string }
export interface EnvVarDeleteRequest { key: string }

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function optionalString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

export function normalizeEnvVarConfig(value: unknown): EnvVarConfig {
  const raw = record(value);
  return {
    is_set: raw.is_set === true,
    redacted_value: optionalString(raw.redacted_value),
    description: optionalString(raw.description),
    url: optionalString(raw.url),
    category: optionalString(raw.category),
    is_password: raw.is_password === true
  };
}

/** Preserve upstream category ordering; unknown categories are alphabetical. */
export function groupEnvVars(envVars: EnvVarMap): Array<{ name: string; vars: Array<[string, EnvVarConfig]> }> {
  const order = ["LLM Providers", "Tool API Keys", "Messaging Platforms", "Agent Settings"];
  const grouped = new Map<string, Array<[string, EnvVarConfig]>>();
  for (const [key, config] of Object.entries(envVars)) {
    const category = config.category?.trim() || "Other";
    const entries = grouped.get(category) ?? [];
    entries.push([key, config]);
    grouped.set(category, entries);
  }
  const names = [...order.filter(name => grouped.has(name)), ...[...grouped.keys()].filter(name => !order.includes(name)).sort((a, b) => a.localeCompare(b))];
  return names.map(name => ({ name, vars: (grouped.get(name) ?? []).sort(([a], [b]) => a.localeCompare(b)) }));
}

export function filterEnvVars(
  groups: ReturnType<typeof groupEnvVars>,
  query: string,
  category: string | null
): ReturnType<typeof groupEnvVars> {
  const needle = query.trim().toLocaleLowerCase();
  return groups
    .filter(group => category === null || group.name === category)
    .map(group => ({
      ...group,
      vars: group.vars.filter(([key, config]) =>
        !needle || key.toLocaleLowerCase().includes(needle) || (config.description ?? "").toLocaleLowerCase().includes(needle)
      )
    }))
    .filter(group => group.vars.length > 0);
}
