/** @vitest-environment jsdom */
import { createApp, defineComponent, h } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HermesProfileService } from "../../services/profiles/profileService";
import ProfilesView from "./ProfilesView.vue";

const mounts: Array<{ unmount: () => void; host: HTMLElement }> = [];

afterEach(() => {
  for (const mount of mounts.splice(0)) {
    mount.unmount();
    mount.host.remove();
  }
});

describe("ProfilesView localization", () => {
  it("renders the profile management screen in Arabic", async () => {
    const service = { getProfiles: vi.fn().mockResolvedValue({ profiles: [] }) } as unknown as HermesProfileService;
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(ProfilesView, { service, activeProfile: "default", locale: "ar" })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });

    await vi.waitFor(() => expect(host.textContent).toContain("لم يتم العثور على ملفات شخصية"));
    expect(host.textContent).toContain("الملفات الشخصية");
    expect(host.textContent).toContain("إدارة ملفات Hermes الشخصية");
    expect(host.textContent).toContain("تحديث");
    expect(host.textContent).toContain("إنشاء ملف شخصي");
    expect(host.textContent).toContain("أنشئ ملفًا شخصيًا للبدء.");
  });
});
