/** @vitest-environment jsdom */
import { createApp, defineComponent, h, nextTick, ref } from "vue";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { HermesProjectsService } from "../../services/projects/projectsService";
import ProjectsView from "./ProjectsView.vue";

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

describe("ProjectsView gateway refresh", () => {
  it("reloads projects and discovered repositories when projects.changed increments refreshKey", async () => {
    const service = {
      list: vi.fn().mockResolvedValue([]),
      discoveredRepos: vi.fn().mockResolvedValue([])
    } as unknown as HermesProjectsService;
    const refreshKey = ref(0);
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(ProjectsView, { service, refreshKey: refreshKey.value })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await settle();
    expect(service.list).toHaveBeenCalledTimes(1);
    expect(service.discoveredRepos).toHaveBeenCalledTimes(1);

    refreshKey.value += 1;
    await settle();

    expect(service.list).toHaveBeenCalledTimes(2);
    expect(service.discoveredRepos).toHaveBeenCalledTimes(2);
  });
  it("coalesces project change events while the current load is pending", async () => {
    let resolveFirst!: (projects: never[]) => void;
    const first = new Promise<never[]>(resolve => { resolveFirst = resolve; });
    const service = {
      list: vi.fn().mockReturnValueOnce(first).mockResolvedValueOnce([]),
      discoveredRepos: vi.fn().mockResolvedValue([])
    } as unknown as HermesProjectsService;
    const refreshKey = ref(0);
    const host = document.createElement("div");
    document.body.append(host);
    const Root = defineComponent({
      setup: () => () => h(ProjectsView, { service, refreshKey: refreshKey.value })
    });
    const app = createApp(Root);
    app.mount(host);
    mounts.push({ unmount: () => app.unmount(), host });
    await settle();
    expect(service.list).toHaveBeenCalledTimes(1);

    refreshKey.value += 1;
    await nextTick();
    expect(service.list).toHaveBeenCalledTimes(1);

    resolveFirst([]);
    await settle();
    expect(service.list).toHaveBeenCalledTimes(2);
    expect(service.discoveredRepos).toHaveBeenCalledTimes(2);
  });

});
