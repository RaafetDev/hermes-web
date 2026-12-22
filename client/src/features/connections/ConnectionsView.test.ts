/** @vitest-environment jsdom */
import { afterEach, describe, expect, it, vi } from "vitest";
import { createApp, nextTick } from "vue";
import type { SavedConnectionProfile } from "@hermes-web/shared/types";
import ConnectionsView from "./ConnectionsView.vue";

const mounts: Array<{ unmount: () => void; host: HTMLElement }> = [];

function mountView(options: {
  profiles?: SavedConnectionProfile[];
  activeUrl?: string;
  locked?: boolean;
  locale?: "en" | "ar";
} = {}) {
  const host = document.createElement("div");
  document.body.append(host);
  const events = {
    select: vi.fn<(profile: SavedConnectionProfile) => void>(),
    save: vi.fn<(profile: SavedConnectionProfile) => void>(),
    remove: vi.fn<(id: string) => void>()
  };
  const app = createApp(ConnectionsView, {
    profiles: options.profiles ?? [],
    activeUrl: options.activeUrl ?? "https://dashboard.test/",
    locked: options.locked ?? false,
    locale: options.locale,
    onSelect: events.select,
    onSave: events.save,
    onRemove: events.remove
  });
  app.mount(host);
  mounts.push({ unmount: () => app.unmount(), host });
  return { host, events };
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

describe("ConnectionsView", () => {
  it("opens the add form and emits a normalized endpoint profile without credentials", async () => {
    const { host, events } = mountView();
    button(host, "Add first connection").click();
    await nextTick();

    const name = host.querySelector<HTMLInputElement>('input[type="text"]')!;
    const url = host.querySelector<HTMLInputElement>('input[type="url"]')!;
    name.value = "Home";
    name.dispatchEvent(new Event("input", { bubbles: true }));
    url.value = "https://home.example.test";
    url.dispatchEvent(new Event("input", { bubbles: true }));
    await nextTick();
    host.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    await nextTick();

    expect(events.save).toHaveBeenCalledWith(expect.objectContaining({
      id: expect.any(String),
      name: "Home",
      baseUrl: "https://home.example.test/"
    }));
    expect(JSON.stringify(events.save.mock.calls)).not.toContain("password");
    expect(JSON.stringify(events.save.mock.calls)).not.toContain("token");
  });

  it("shows the current endpoint and emits switch and delete actions", async () => {
    const profile = { id: "home", name: "Home", baseUrl: "https://home.example.test/" };
    const { host, events } = mountView({
      profiles: [profile, { id: "remote", name: "Remote", baseUrl: "https://remote.example.test/" }],
      activeUrl: "https://home.example.test"
    });
    expect(host.textContent).toContain("Current");
    button(host, "Switch").click();
    expect(events.select).toHaveBeenCalledWith(expect.objectContaining({ id: "remote" }));

    button(host, "Delete").click();
    await nextTick();
    button(host, "Delete connection").click();
    expect(events.remove).toHaveBeenCalledWith("home");
  });


  it("renders the saved-connection workflow in Arabic when selected", async () => {
    const { host } = mountView({ locale: "ar" });
    expect(host.textContent).toContain("الاتصالات");
    expect(button(host, "＋ إضافة اتصال")).toBeInstanceOf(HTMLButtonElement);
    button(host, "＋ إضافة اتصال").click();
    await nextTick();
    expect(host.textContent).toContain("اسم الاتصال");
    expect(host.textContent).toContain("عنوان URL الأساسي للوحة التحكم");
    expect(button(host, "حفظ الاتصال")).toBeInstanceOf(HTMLButtonElement);
    expect(button(host, "إلغاء")).toBeInstanceOf(HTMLButtonElement);
  });

  it("disables profile editing and switching while the profile lock is active", async () => {
    const { host } = mountView({
      profiles: [{ id: "remote", name: "Remote", baseUrl: "https://remote.example.test/" }],
      locked: true
    });
    expect(button(host, "＋ Add connection").disabled).toBe(true);
    expect(button(host, "Switch").disabled).toBe(true);
    expect(button(host, "Edit").disabled).toBe(true);
    expect(button(host, "Delete").disabled).toBe(true);
    expect(host.textContent).toContain("disabled while the profile lock is active");
  });
});
