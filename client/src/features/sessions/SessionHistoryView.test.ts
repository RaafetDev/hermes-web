/** @vitest-environment jsdom */
import { createApp, defineComponent, h, nextTick, shallowRef } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HermesSessionService } from "../../services/sessions/sessionService";
import SessionHistoryView from "./SessionHistoryView.vue";

vi.mock("../chat/chatProjectionStore", () => ({
  createBrowserChatLocalProjectionStore: () => ({
    removeSession: async () => undefined,
    close: async () => undefined
  })
}));

const mounts: Array<{ unmount: () => void; host: HTMLElement }> = [];

async function settle(): Promise<void> {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

afterEach(() => {
  for (const mount of mounts.splice(0)) {
    mount.unmount();
    mount.host.remove();
  }
});

describe("SessionHistoryView profile scope", () => {
  it("discards an old profile's session page when the active service changes", async () => {
    let resolveOld!: (page: unknown) => void;
    const oldPage = new Promise<unknown>(resolve => { resolveOld = resolve; });
    const oldService = {
      getSessions: vi.fn().mockReturnValue(oldPage)
    } as unknown as HermesSessionService;
    const newService = {
      getSessions: vi.fn().mockResolvedValue({
        sessions: [{
          id: "new-profile-session",
          title: "New profile session",
          preview: "new preview",
          source: "chat",
          last_active: 1_800_000_000,
          message_count: 1,
          archived: false
        }],
        total: 1,
        offset: 0
      })
    } as unknown as HermesSessionService;
    const activeService = shallowRef<HermesSessionService>(oldService);
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(SessionHistoryView, { service: activeService.value })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await settle();

    activeService.value = newService;
    await settle();
    expect(host.textContent).toContain("New profile session");

    resolveOld({
      sessions: [{
        id: "old-profile-session",
        title: "Old profile session",
        preview: "old preview",
        source: "chat",
        last_active: 1_800_000_000,
        message_count: 1,
        archived: false
      }],
      total: 1,
      offset: 0
    });
    await settle();

    expect(host.textContent).toContain("New profile session");
    expect(host.textContent).not.toContain("Old profile session");
    expect(newService.getSessions).toHaveBeenCalledTimes(1);
  });
});
