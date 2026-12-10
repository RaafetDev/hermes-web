/** Normalize config.set model results without treating the reset command echo as a model name. */
export function normalizeModelSwitchResponseValue(value: unknown, isReset: boolean): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  if (!normalized || (isReset && normalized.toLowerCase() === "reset")) return null;
  return normalized;
}
