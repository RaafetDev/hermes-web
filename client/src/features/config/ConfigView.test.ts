/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import type { HermesConfigService } from "../../services/config/configService";
import ConfigView from "./ConfigView.vue";

const mounts: Array<{ unmount: () => void; host: HTMLElement }> = [];

function createService() {
  return {
    getSnapshot: vi.fn().mockResolvedValue({
      values: { "gateway.enabled": true, "gateway.port": 9119, "models.default": "provider/model", "timezone": "UTC" },
      schema: {
        fields: {
          "gateway.enabled": { type: "boolean", category: "gateway", description: "Enable gateway" },
          "gateway.port": { type: "number", category: "gateway", description: "Gateway port" },
          "models.default": { type: "string", category: "models", description: "Default model" },
          "timezone": { type: "select", category: "general", description: "Timezone", searchable: true, options: ["UTC", "Asia/Amman", "America/New_York"] }
        },
        category_order: ["gateway", "models"]
      },
      defaults: { "gateway.enabled": false, "gateway.port": 9000, "models.default": "default/model", "timezone": "UTC" },
      path: null
    }),
    getRawConfig: vi.fn().mockResolvedValue({
      path: "/home/hermes/config.yaml",
      yaml: "gateway:\n  enabled: true\n  port: 9119\n"
    }),
    updateConfig: vi.fn().mockResolvedValue(undefined),
    updateRawConfig: vi.fn().mockResolvedValue(undefined)
  };
}

async function settle(): Promise<void> {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

function mountView(service: ReturnType<typeof createService>) {
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp(ConfigView, { service: service as unknown as HermesConfigService });
  app.mount(host);
  mounts.push({ unmount: () => app.unmount(), host });
  return host;
}

function button(host: HTMLElement, label: string): HTMLButtonElement {
  const found = [...host.querySelectorAll("button")].find(item => item.textContent?.trim() === label);
  if (!(found instanceof HTMLButtonElement)) throw new Error(`Button not found: ${label}`);
  return found;
}

afterEach(() => {
  for (const mount of mounts.splice(0)) {
    mount.unmount();
    mount.host.remove();
  }
});

describe("ConfigView", () => {
  it("loads schema categories, edits a boolean and saves the nested config contract", async () => {
    const service = createService();
    const host = mountView(service);
    await settle();

    expect(host.textContent).toContain("Configuration");
    expect(host.textContent).toContain("Gateway port");
    const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();
    expect(host.textContent).toContain("Unsaved change");

    const footer = host.querySelector(".config-save-footer button") as HTMLButtonElement;
    footer.click();
    await settle();
    expect(service.updateConfig).toHaveBeenCalledWith({ "gateway.enabled": false });
    expect(service.getSnapshot).toHaveBeenCalledTimes(2);
  });

  it("loads and saves raw YAML through the dedicated API route", async () => {
    const service = createService();
    const host = mountView(service);
    await settle();

    button(host, "Raw YAML").click();
    await settle();
    const editor = host.querySelector<HTMLTextAreaElement>("#config-yaml-editor")!;
    expect(editor.value).toContain("gateway:");
    editor.value = "gateway:\n  port: 9120\n";
    editor.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    button(host, "Save YAML").click();
    await settle();
    expect(service.updateRawConfig).toHaveBeenCalledWith("gateway:\n  port: 9120\n");
  });

  it("preserves pending form edits when raw YAML is saved", async () => {
    const service = createService();
    const host = mountView(service);
    await settle();

    const checkbox = host.querySelector<HTMLInputElement>('input[type="checkbox"]')!;
    checkbox.checked = false;
    checkbox.dispatchEvent(new Event("change", { bubbles: true }));
    await nextTick();

    button(host, "Raw YAML").click();
    await settle();
    button(host, "Save YAML").click();
    await settle();
    button(host, "Form editor").click();
    await settle();

    expect(host.textContent).toContain("Unsaved change");
    expect(service.updateRawConfig).toHaveBeenCalledTimes(1);
    expect(service.updateConfig).not.toHaveBeenCalled();
  });

  it("filters searchable select options and commits only a selected schema value", async () => {
    const service = createService();
    const host = mountView(service);
    await settle();

    const generalCategory = [...host.querySelectorAll<HTMLButtonElement>(".config-categories button")]
      .find(item => item.textContent?.toLowerCase().includes("general"));
    if (!generalCategory) throw new Error("General category not found");
    generalCategory.click();
    await nextTick();

    const input = host.querySelector<HTMLInputElement>('#config-select-timezone')!;
    input.focus();
    input.value = "Asia";
    input.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();

    const options = [...host.querySelectorAll('[role="option"]')];
    expect(options).toHaveLength(1);
    expect(options[0]?.textContent).toBe("Asia/Amman");
    (options[0] as HTMLButtonElement).click();
    await nextTick();
    expect(host.textContent).toContain("Unsaved change");

    button(host, "Save 1 changes").click();
    await settle();
    expect(service.updateConfig).toHaveBeenCalledWith({ timezone: "Asia/Amman" });
  });

  it("resets a field to its source-provided default before saving", async () => {
    const service = createService();
    const host = mountView(service);
    await settle();

    const enabledRow = [...host.querySelectorAll<HTMLElement>(".config-row")]
      .find(row => row.querySelector(".config-key")?.textContent === "gateway.enabled");
    if (!enabledRow) throw new Error("Gateway enabled row not found");
    button(enabledRow, "Reset").click();
    await nextTick();
    expect(enabledRow.querySelector<HTMLInputElement>('input[type="checkbox"]')?.checked).toBe(false);

    button(host, "Save 1 changes").click();
    await settle();
    expect(service.updateConfig).toHaveBeenCalledWith({ "gateway.enabled": false });
  });

  it("resets all fields in the active category to defaults", async () => {
    const service = createService();
    const host = mountView(service);
    await settle();

    button(host, "Reset gateway to defaults").click();
    await nextTick();
    expect(host.textContent).toContain("2 change(s) pending");
    button(host, "Save 2 changes").click();
    await settle();
    expect(service.updateConfig).toHaveBeenCalledWith({
      "gateway.enabled": false,
      "gateway.port": 9000
    });
  });

  it("preserves valid decimal input while editing number fields", async () => {
    const service = createService();
    const host = mountView(service);
    await settle();

    const number = host.querySelector<HTMLInputElement>('input[inputmode="decimal"]')!;
    number.value = "9120.5";
    number.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(host.textContent).toContain("Unsaved change");

    button(host, "Save 1 changes").click();
    await settle();
    expect(service.updateConfig).toHaveBeenCalledWith({ "gateway.port": 9120.5 });
  });

  it("filters settings by path and current value", async () => {
    const service = createService();
    const host = mountView(service);
    await settle();
    const search = host.querySelector<HTMLInputElement>('input[type="search"]')!;
    search.value = "9119";
    search.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    expect(host.textContent).toContain("Gateway port");
    expect(host.textContent).not.toContain("Default model");
  });
});
