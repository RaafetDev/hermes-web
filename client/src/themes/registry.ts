import { resolvePalette, type ThemeName, type ThemeMode } from "./palettes";

export { resolvePalette };
export type { ThemeName, ThemeMode };

export const themeOptions: ReadonlyArray<{ id: ThemeName; label: string }> = [
  { id: "default", label: "Default / Slate" },
  { id: "monochrome", label: "Monochrome" },
  { id: "gruvbox", label: "Gruvbox" },
  { id: "catppuccin", label: "Catppuccin" },
  { id: "amoled", label: "AMOLED" },
  { id: "nord", label: "Nord" },
  { id: "garnet", label: "Garnet" }
];

export function resolveMode(preference: ThemeMode, systemDark: boolean): "light" | "dark" {
  if (preference === "system") return systemDark ? "dark" : "light";
  return preference;
}
