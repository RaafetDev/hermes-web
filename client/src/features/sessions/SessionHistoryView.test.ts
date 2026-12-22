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
  it("shows live working and approval-waiting badges from gateway snapshots and events", async () => {
    let receiveEvent!: (event: import("../../services/gateway/eventParser").ParsedGatewayEvent) => void;
    const service = {
      getSessions: vi.fn().mockResolvedValue({
        sessions: [{
          id: "stored-1",
          title: "Live session",
          preview: "working",
          source: "chat",
          last_active: 1_800_000_000,
          message_count: 1,
          archived: false
        }],
        total: 1,
        offset: 0
      })
    } as unknown as HermesSessionService;
    const gateway = {
      status: "ready",
      addEventListener: vi.fn((listener: typeof receiveEvent) => {
        receiveEvent = listener;
        return () => undefined;
      }),
      addStatusListener: vi.fn((listener: (status: "ready") => void) => {
        listener("ready");
        return () => undefined;
      }),
      sendRpc: vi.fn().mockResolvedValue({
        sessions: [{ id: "runtime-1", session_key: "stored-1", status: "working" }]
      })
    } as unknown as import("../../services/gateway/gatewaySocket").HermesGatewaySocket;
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(SessionHistoryView, { service, gateway })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await settle();
    expect(host.textContent).toContain("Working");

    receiveEvent((await import("../../services/gateway/eventParser")).parseGatewayEvent({
      type: "approval.request",
      session_id: "runtime-1",
      payload: { kind: "command", command: "ls" }
    })!);
    await nextTick();
    expect(host.textContent).toContain("Approval needed");
  });

  it("filters and groups history rows using the deepest matching project folder", async () => {
    const service = {
      getSessions: vi.fn().mockResolvedValue({
        sessions: [
          {
            id: "alpha-session",
            title: "Alpha session",
            cwd: "/work/alpha/src",
            git_repo_root: "/work/alpha",
            source: "chat",
            last_active: 1_800_000_000,
            message_count: 2,
            archived: false
          },
          {
            id: "beta-session",
            title: "Beta session",
            cwd: "/work/beta/src",
            git_repo_root: "/work/beta",
            source: "chat",
            last_active: 1_800_000_001,
            message_count: 1,
            archived: false
          }
        ],
        total: 2,
        offset: 0
      })
    } as unknown as HermesSessionService;
    const projectsService = {
      list: vi.fn().mockResolvedValue([
        { id: "alpha", name: "Alpha", color: "#336699", archived: false, folders: [{ path: "/work/alpha" }] },
        { id: "beta", name: "Beta", color: "#993366", archived: false, folders: [{ path: "/work/beta" }] }
      ])
    } as unknown as import("../../services/projects/projectsService").HermesProjectsService;
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(SessionHistoryView, { service, projectsService })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await settle();

    const groupToggle = [...host.querySelectorAll<HTMLButtonElement>(".session-project-chip")]
      .find(button => button.textContent?.includes("Group by project"));
    expect(groupToggle).toBeDefined();
    groupToggle!.click();
    await nextTick();
    expect([...host.querySelectorAll(".session-project-header")].map(header => header.textContent))
      .toEqual(expect.arrayContaining([expect.stringContaining("Alpha"), expect.stringContaining("Beta")]));

    const alphaChip = [...host.querySelectorAll<HTMLButtonElement>(".session-project-chip")]
      .find(button => button.textContent?.includes("Alpha"));
    expect(alphaChip).toBeDefined();
    alphaChip!.click();
    await nextTick();
    expect(host.textContent).toContain("Alpha session");
    expect(host.textContent).not.toContain("Beta session");

    const alphaHeader = [...host.querySelectorAll<HTMLButtonElement>(".session-project-header")]
      .find(button => button.textContent?.includes("Alpha"));
    expect(alphaHeader).toBeDefined();
    alphaHeader!.click();
    await nextTick();
    expect(host.textContent).not.toContain("Alpha session");
  });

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
  it("refreshes session history when the gateway broadcasts sessions.changed", async () => {
    let receiveEvent!: (event: import("../../services/gateway/eventParser").ParsedGatewayEvent) => void;
    const session = (id: string, title: string) => ({
      id, title, preview: title, source: "chat", last_active: 1_800_000_000, message_count: 1, archived: false
    });
    const service = {
      getSessions: vi.fn()
        .mockResolvedValueOnce({ sessions: [session("before", "Before change")], total: 1, offset: 0 })
        .mockResolvedValueOnce({ sessions: [session("after", "After change")], total: 1, offset: 0 })
    } as unknown as HermesSessionService;
    const gateway = {
      status: "ready",
      addEventListener: vi.fn((listener: typeof receiveEvent) => {
        receiveEvent = listener;
        return () => undefined;
      }),
      addStatusListener: vi.fn((listener: (status: "ready") => void) => {
        listener("ready");
        return () => undefined;
      }),
      sendRpc: vi.fn().mockResolvedValue({ sessions: [] })
    } as unknown as import("../../services/gateway/gatewaySocket").HermesGatewaySocket;
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(SessionHistoryView, { service, gateway })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await settle();
    expect(host.textContent).toContain("Before change");
    expect(service.getSessions).toHaveBeenCalledTimes(1);

    receiveEvent((await import("../../services/gateway/eventParser")).parseGatewayEvent({
      type: "sessions.changed",
      payload: {}
    })!);
    await settle();

    expect(service.getSessions).toHaveBeenCalledTimes(2);
    expect(host.textContent).toContain("After change");
    expect(host.textContent).not.toContain("Before change");
  });

});
