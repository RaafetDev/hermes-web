import { describe, expect, it } from "vitest";
import { resolvePalette, upstreamPalettes } from "./palettes";

describe("upstream theme contract", () => {
  it("contains the seven original presets", () => {
    expect(Object.keys(upstreamPalettes)).toEqual([
      "default", "monochrome", "gruvbox", "catppuccin", "amoled", "nord", "garnet"
    ]);
  });

  it("contains the Material and status roles for every shipped palette", () => {
    for (const [name, modes] of Object.entries(upstreamPalettes)) {
      for (const [mode, palette] of Object.entries(modes)) {
        expect(Object.keys(palette).filter((key) => key !== "status"), `${name}/${mode}`).toHaveLength(43);
        expect(Object.keys(palette.status), `${name}/${mode} status`).toHaveLength(13);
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
