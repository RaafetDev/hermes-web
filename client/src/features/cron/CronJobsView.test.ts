/** @vitest-environment jsdom */
import { createApp, defineComponent, h, nextTick, ref, shallowRef } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HermesCronService } from "../../services/cron/cronService";
import CronJobsView from "./CronJobsView.vue";

const mounts: Array<{ unmount: () => void; host: HTMLElement }> = [];

async function settle(): Promise<void> {
  await Promise.resolve();
  await nextTick();
  await Promise.resolve();
  await nextTick();
}

function mountView(service: HermesCronService, refreshKey = ref(0)) {
  const host = document.createElement("div");
  document.body.append(host);
  const Root = defineComponent({
    setup: () => () => h(CronJobsView, { service, refreshKey: refreshKey.value })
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

describe("CronJobsView event refresh", () => {
  it("renders cached jobs immediately while the background refresh is pending", async () => {
    const cachedJobs = [{ id: "cached-job", name: "Cached cron job", state: "active" }];
    let resolveRefresh!: (jobs: never[]) => void;
    const pendingRefresh = new Promise<never[]>(resolve => { resolveRefresh = resolve; });
    const service = {
      getCachedCronJobs: vi.fn().mockReturnValue(cachedJobs),
      getCronJobs: vi.fn().mockReturnValue(pendingRefresh)
    } as unknown as HermesCronService;
    const host = mountView(service);
    await settle();
    expect(host.textContent).toContain("Cached cron job");
    expect(service.getCronJobs).toHaveBeenCalledTimes(1);
    resolveRefresh([]);
    await settle();
  });

  it("coalesces cron.changed refreshes received while a load is in flight", async () => {
    let resolveFirst!: (jobs: never[]) => void;
    const first = new Promise<never[]>(resolve => { resolveFirst = resolve; });
    const service = {
      getCachedCronJobs: vi.fn().mockReturnValue(null),
      getCronJobs: vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce([])
    } as unknown as HermesCronService;
    const refreshKey = ref(0);
    mountView(service, refreshKey);
    await settle();
    expect(service.getCronJobs).toHaveBeenCalledTimes(1);

    refreshKey.value += 1;
    await nextTick();
    expect(service.getCronJobs).toHaveBeenCalledTimes(1);

    resolveFirst([]);
    await settle();
    expect(service.getCronJobs).toHaveBeenCalledTimes(2);
  });

  it("discards an old profile response and reloads through the new service", async () => {
    let resolveOld!: (jobs: never[]) => void;
    const oldRequest = new Promise<never[]>(resolve => { resolveOld = resolve; });
    const oldService = { getCachedCronJobs: vi.fn().mockReturnValue(null), getCronJobs: vi.fn().mockReturnValue(oldRequest) } as unknown as HermesCronService;
    const newService = { getCachedCronJobs: vi.fn().mockReturnValue(null), getCronJobs: vi.fn().mockResolvedValue([]) } as unknown as HermesCronService;
    const activeService = shallowRef<HermesCronService>(oldService);
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(CronJobsView, { service: activeService.value, refreshKey: 0 })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await settle();

    activeService.value = newService;
    await nextTick();
    resolveOld([]);
    await settle();

    expect(oldService.getCronJobs).toHaveBeenCalledTimes(1);
    expect(newService.getCronJobs).toHaveBeenCalledTimes(1);
    expect(host.textContent).toContain("No cron jobs");
  });
});
