import { describe, expect, it } from "vitest";
import { resolvePalette, upstreamPalettes } from "./palettes";

function luminance(hex: string): number {
  const rgb = hex.match(/[0-9a-f]{2}/gi)?.map((part) => Number.parseInt(part, 16) / 255);
  if (!rgb || rgb.length !== 3) throw new Error(`Expected opaque RGB color, got ${hex}`);
  const linear = rgb.map((channel) => channel <= 0.04045 ? channel / 12.92 : ((channel + 0.055) / 1.055) ** 2.4);
  return 0.2126 * linear[0]! + 0.7152 * linear[1]! + 0.0722 * linear[2]!;
}

function contrast(foreground: string, background: string): number {
  const a = luminance(foreground);
  const b = luminance(background);
  return (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
}

describe("upstream theme contract", () => {
  it("contains the seven original presets", () => {
    expect(Object.keys(upstreamPalettes)).toEqual([
      "default", "monochrome", "gruvbox", "catppuccin", "amoled", "nord", "garnet"
    ]);
  });

  it("contains all 43 Material slots and 13 status roles in every shipped palette", () => {
    for (const [name, modes] of Object.entries(upstreamPalettes)) {
      for (const [mode, palette] of Object.entries(modes)) {
        expect(Object.keys(palette).filter((key) => key !== "status"), `${name}/${mode}`).toHaveLength(43);
        expect(Object.keys(palette.status), `${name}/${mode} status`).toHaveLength(13);
      }
    }
  });

  it("preserves WCAG AA contrast for primary semantic text pairs", () => {
    const pairs = [
      ["onPrimary", "primary"],
      ["onSecondary", "secondary"],
      ["onTertiary", "tertiary"],
      ["onBackground", "background"],
      ["onSurface", "surface"],
      ["onSurfaceVariant", "surfaceVariant"],
      ["onPrimaryContainer", "primaryContainer"],
      ["onSecondaryContainer", "secondaryContainer"],
      ["onTertiaryContainer", "tertiaryContainer"]
    ] as const;

    for (const [name, modes] of Object.entries(upstreamPalettes)) {
      for (const [mode, palette] of Object.entries(modes)) {
        for (const [foreground, background] of pairs) {
          expect(contrast(palette[foreground], palette[background]), `${name}/${mode}: ${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
        }
        for (const [foreground, background] of [["onSuccess", "success"], ["onWarning", "warning"], ["onError", "error"], ["onInfo", "info"]] as const) {
          expect(contrast(palette.status[foreground], palette.status[background]), `${name}/${mode}: status ${foreground} on ${background}`).toBeGreaterThanOrEqual(4.5);
        }
      }
    }
  });

  it("uses Default light palette when AMOLED is selected in light mode", () => {
    expect(resolvePalette("amoled", "light")).toEqual(upstreamPalettes.default.light);
  });

  it("keeps AMOLED's dark palette true black", () => {
    expect(upstreamPalettes.amoled.dark.background).toBe("#000000");
    expect(upstreamPalettes.amoled.dark.surface).toBe("#000000");
  });
});
