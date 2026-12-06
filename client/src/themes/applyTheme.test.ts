import { afterEach, describe, expect, it, vi } from "vitest";
import { applyTheme } from "./applyTheme";

function installDocumentStub() {
  const values = new Map<string, string>();
  const root = {
    style: {
      colorScheme: "",
      setProperty(name: string, value: string) {
        values.set(name, value);
      }
    },
    dataset: {} as Record<string, string>
  };
  vi.stubGlobal("document", { documentElement: root });
  return { root, values };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("applyTheme Material semantic aliases", () => {
  it("maps Material error roles to the selected upstream Hermes status palette", () => {
    const { values } = installDocumentStub();

    applyTheme("default", "light");

    expect(values.get("--md-sys-color-error")).toBe("#BA1A1A");
    expect(values.get("--md-sys-color-on-error")).toBe("#F5FAFC");
    expect(values.get("--md-sys-color-error-container")).toBe("#E3E8EA");
    expect(values.get("--md-sys-color-on-error-container")).toBe("#BA1A1A");
  });

  it("uses the selected preset's error colors rather than fixed defaults", () => {
    const { values } = installDocumentStub();

    applyTheme("gruvbox", "dark");

    expect(values.get("--md-sys-color-error")).toBe("#FF5F4F");
    expect(values.get("--md-sys-color-error-container")).toBe("#665C54");
    expect(values.get("--hermes-status-error")).toBe("#FF5F4F");
  });

  it("preserves the requested theme and color scheme metadata", () => {
    const { root } = installDocumentStub();

    applyTheme("nord", "dark");

    expect(root.dataset.theme).toBe("nord");
    expect(root.dataset.mode).toBe("dark");
    expect(root.style.colorScheme).toBe("dark");
  });
});
