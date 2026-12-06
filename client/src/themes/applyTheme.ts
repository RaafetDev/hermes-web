import { resolvePalette, type ThemeName } from "./registry";

const toKebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

export function applyTheme(theme: ThemeName, mode: "light" | "dark"): void {
  const palette = resolvePalette(theme, mode) as Record<string, unknown>;
  const root = document.documentElement;

  for (const [key, value] of Object.entries(palette)) {
    if (key === "status" || typeof value !== "string") continue;
    root.style.setProperty(`--md-sys-color-${toKebab(key)}`, value);
  }

  const status = palette.status as Record<string, string>;
  for (const [key, value] of Object.entries(status)) {
    root.style.setProperty(`--hermes-status-${toKebab(key)}`, value);
  }

  root.dataset.theme = theme;
  root.dataset.mode = mode;
  root.style.colorScheme = mode;
}
