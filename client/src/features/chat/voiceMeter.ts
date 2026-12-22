/** Normalize a time-domain Web Audio sample window to a stable 0..1 mic level. */
export function normalizeMicLevel(samples: ArrayLike<number>): number {
  if (samples.length === 0) return 0;
  let energy = 0;
  for (let index = 0; index < samples.length; index++) {
    const centered = (samples[index]! - 128) / 128;
    energy += centered * centered;
  }
  return Math.max(0, Math.min(1, Math.sqrt(energy / samples.length) * 3));
}

/** Keep the newest fixed-width set of samples for the live recording meter. */
export function appendMicLevel(history: readonly number[], level: number, width = 14): number[] {
  const safeWidth = Math.max(1, Math.floor(width));
  const normalized = Number.isFinite(level) ? Math.max(0, Math.min(1, level)) : 0;
  return [...history.slice(-(safeWidth - 1)), normalized].slice(-safeWidth);
}
