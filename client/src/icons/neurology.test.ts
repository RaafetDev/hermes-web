import { describe, expect, it } from "vitest";
import { neurologyIconPath, neurologyIconTransform, neurologyIconViewBox } from "./neurology";

describe("upstream Neurology icon", () => {
  it("preserves the Android custom vector coordinate system", () => {
    expect(neurologyIconViewBox).toBe("0 0 960 960");
    expect(neurologyIconTransform).toBe("translate(0 960)");
  });

  it("keeps the exact upstream path data instead of a lookalike glyph", () => {
    expect(neurologyIconPath).toMatch(/^M390-120q-51 0-88-35\.5T260-241/);
    expect(neurologyIconPath).toContain("Zm-80 460v-460");
    expect(neurologyIconPath.endsWith("q21 0 35.5-14.5T440-250Zm40-230Z")).toBe(true);
  });
});
