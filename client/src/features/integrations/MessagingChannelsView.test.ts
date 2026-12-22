/** @vitest-environment jsdom */
import { createApp, defineComponent, h, nextTick, ref, shallowRef } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HermesMessagingService } from "../../services/messaging/messagingService";
import MessagingChannelsView from "./MessagingChannelsView.vue";

const mounts: Array<{ unmount: () => void; host: HTMLElement }> = [];
const emptyResult = {
  platforms: [],
  available: [],
  env_path: "~/.hermes/.env",
  gateway_start_command: "hermes gateway start"
} as Awaited<ReturnType<HermesMessagingService["getPlatforms"]>>;

async function settle(): Promise<void> {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

function mountView(service: HermesMessagingService, refreshKey = ref(0)) {
  const host = document.createElement("div");
  document.body.append(host);
  const Root = defineComponent({
    setup: () => () => h(MessagingChannelsView, { service, refreshKey: refreshKey.value })
  });
  const app = createApp(Root);
  app.mount(host);
  mounts.push({ unmount: () => app.unmount(), host });
  return host;
}

afterEach(() => {
  for (const mount of mounts.splice(0)) {
    mount.unmount();
    mount.host.remove();
  }
});

describe("MessagingChannelsView gateway refresh", () => {
  it("reloads messaging platforms when platforms.changed increments refreshKey", async () => {
    const service = {
      getPlatforms: vi.fn().mockResolvedValue(emptyResult)
    } as unknown as HermesMessagingService;
    const refreshKey = ref(0);
    mountView(service, refreshKey);
    await settle();
    expect(service.getPlatforms).toHaveBeenCalledTimes(1);

    refreshKey.value += 1;
    await settle();
    expect(service.getPlatforms).toHaveBeenCalledTimes(2);
  });

  it("coalesces platform change events while a load is in flight", async () => {
    let resolveFirst!: (value: typeof emptyResult) => void;
    const first = new Promise<typeof emptyResult>(resolve => { resolveFirst = resolve; });
    const service = {
      getPlatforms: vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce(emptyResult)
    } as unknown as HermesMessagingService;
    const refreshKey = ref(0);
    mountView(service, refreshKey);
    await settle();
    expect(service.getPlatforms).toHaveBeenCalledTimes(1);

    refreshKey.value += 1;
    await nextTick();
    expect(service.getPlatforms).toHaveBeenCalledTimes(1);

    resolveFirst(emptyResult);
    await settle();
    expect(service.getPlatforms).toHaveBeenCalledTimes(2);
  });

  it("does not let an old profile response replace the new service snapshot", async () => {
    let resolveOld!: (value: typeof emptyResult) => void;
    const oldRequest = new Promise<typeof emptyResult>(resolve => { resolveOld = resolve; });
    const oldService = {
      getPlatforms: vi.fn().mockReturnValue(oldRequest)
    } as unknown as HermesMessagingService;
    const newService = {
      getPlatforms: vi.fn().mockResolvedValue(emptyResult)
    } as unknown as HermesMessagingService;
    const activeService = shallowRef<HermesMessagingService>(oldService);
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(MessagingChannelsView, { service: activeService.value, refreshKey: 0 })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await settle();

    activeService.value = newService;
    await nextTick();
    resolveOld(emptyResult);
    await settle();

    expect(oldService.getPlatforms).toHaveBeenCalledTimes(1);
    expect(newService.getPlatforms).toHaveBeenCalledTimes(1);
  });
  it("discards a previous profile response and loads through the new service", async () => {
    let resolveOld!: (value: typeof emptyResult) => void;
    const oldRequest = new Promise<typeof emptyResult>(resolve => { resolveOld = resolve; });
    const oldService = {
      getPlatforms: vi.fn().mockReturnValue(oldRequest)
    } as unknown as HermesMessagingService;
    const newService = {
      getPlatforms: vi.fn().mockResolvedValue(emptyResult)
    } as unknown as HermesMessagingService;
    const activeService = shallowRef<HermesMessagingService>(oldService);
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(MessagingChannelsView, { service: activeService.value, refreshKey: 0 })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await settle();

    activeService.value = newService;
    await nextTick();
    resolveOld(emptyResult);
    await settle();

    expect(oldService.getPlatforms).toHaveBeenCalledTimes(1);
    expect(newService.getPlatforms).toHaveBeenCalledTimes(1);
  });

});
