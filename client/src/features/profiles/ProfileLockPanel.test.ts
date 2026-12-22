/** @vitest-environment jsdom */
import { afterEach, describe, expect, it } from "vitest";
import { createApp, nextTick } from "vue";
import ProfileLockPanel from "./ProfileLockPanel.vue";
import { refreshProfileLockPolicy } from "../../services/profiles/profileLockRuntime";

const mounts: Array<{ app: ReturnType<typeof createApp>; host: HTMLElement }> = [];

function mount(locale: "en" | "ar") {
  localStorage.clear();
  refreshProfileLockPolicy();
  const host = document.createElement("div");
  document.body.append(host);
  const app = createApp(ProfileLockPanel, {
    activeProfile: "work",
    serverUrl: "https://dashboard.test/",
    locale
  });
  app.mount(host);
  mounts.push({ app, host });
  return host;
}

afterEach(() => {
  for (const item of mounts.splice(0)) {
    item.app.unmount();
    item.host.remove();
  }
  localStorage.clear();
  refreshProfileLockPolicy();
});

describe("ProfileLockPanel localization", () => {
  it("renders the English lock setup controls", () => {
    const host = mount("en");
    expect(host.textContent).toContain("Profile lock");
    expect(host.textContent).toContain("Restrict this browser to the currently active Hermes profile.");
    expect(host.textContent).toContain("Confirm PIN");
    expect(host.textContent).toContain("Device-local restriction only");
  });

  it("renders the Arabic lock setup controls", async () => {
    const host = mount("ar");
    await nextTick();
    expect(host.textContent).toContain("قفل الملف الشخصي");
    expect(host.textContent).toContain("تقييد هذا المتصفح على ملف Hermes الشخصي النشط حاليًا.");
    expect(host.textContent).toContain("تأكيد رمز PIN");
    expect(host.textContent).toContain("هذا تقييد محلي على الجهاز فقط");
  });
});
