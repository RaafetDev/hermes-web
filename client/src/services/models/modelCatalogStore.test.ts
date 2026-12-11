import { describe, expect, it, vi } from "vitest";
import type { ModelOptionsResponse } from "@hermes-web/shared/types";
import { ModelCatalogStore } from "./modelCatalogStore";

const response = (slug: string): ModelOptionsResponse => ({
  providers: [{
    slug, name: slug, is_current: null, is_user_defined: null,
    models: ["model"], total_models: 1, source: null, authenticated: null,
    auth_type: null, warning: null, capabilities: null, usage: null, limit: null
  }]
});

describe("ModelCatalogStore", () => {
  it("deduplicates concurrent callers and shares the parsed catalog", async () => {
    let release!: (value: ModelOptionsResponse) => void;
    const load = vi.fn(() => new Promise<ModelOptionsResponse>(resolve => { release = resolve; }));
    const store = new ModelCatalogStore(load);
    const first = store.ensureLoaded();
    const second = store.ensureLoaded();
    expect(load).toHaveBeenCalledTimes(1);
    release(response("openai"));
    const [a, b] = await Promise.all([first, second]);
    expect(a.providers[0]?.slug).toBe("openai");
    expect(b).toBe(a);
  });

  it("returns fresh cached data for 60 seconds and force refresh bypasses the TTL", async () => {
    let now = 1_000;
    const load = vi.fn()
      .mockResolvedValueOnce(response("first"))
      .mockResolvedValueOnce(response("second"));
    const store = new ModelCatalogStore(load, () => now, 60_000);
    const first = await store.ensureLoaded();
    now += 59_999;
    expect(await store.ensureLoaded()).toBe(first);
    expect(load).toHaveBeenCalledTimes(1);
    const refreshed = await store.ensureLoaded(true);
    expect(refreshed.providers[0]?.slug).toBe("second");
    expect(load).toHaveBeenCalledTimes(2);
  });

  it("a forced refresh supersedes an in-flight normal fetch without cancelling its callers", async () => {
    let finishNormal!: (value: ModelOptionsResponse) => void;
    let finishForced!: (value: ModelOptionsResponse) => void;
    const calls: boolean[] = [];
    const store = new ModelCatalogStore(refresh => {
      calls.push(refresh);
      return new Promise(resolve => {
        if (refresh) finishForced = resolve;
        else finishNormal = resolve;
      });
    });
    const normalCaller = store.ensureLoaded(false);
    const forcedCaller = store.ensureLoaded(true);
    expect(calls).toEqual([false, true]);
    finishNormal(response("stale"));
    await Promise.resolve();
    let settled = false;
    void normalCaller.then(() => { settled = true; });
    await Promise.resolve();
    expect(settled).toBe(false);
    finishForced(response("fresh"));
    const [normalResult, forcedResult] = await Promise.all([normalCaller, forcedCaller]);
    expect(normalResult.providers[0]?.slug).toBe("fresh");
    expect(forcedResult).toBe(normalResult);
  });

  it("rejects the shared gate on load failure and permits a later retry", async () => {
    const load = vi.fn()
      .mockRejectedValueOnce(new Error("catalog unavailable"))
      .mockResolvedValueOnce(response("recovered"));
    const store = new ModelCatalogStore(load);
    await expect(store.ensureLoaded()).rejects.toThrow("catalog unavailable");
    await expect(store.ensureLoaded()).resolves.toMatchObject({ providers: [{ slug: "recovered" }] });
  });

  it("invalidates cached and in-flight work when the owning profile scope changes", async () => {
    const finishers: Array<(value: ModelOptionsResponse) => void> = [];
    const store = new ModelCatalogStore(() => new Promise(resolve => { finishers.push(resolve); }));
    const pending = store.ensureLoaded();
    await Promise.resolve();
    store.invalidate();
    await expect(pending).rejects.toThrow("scope was invalidated");
    finishers[0]?.(response("old-profile"));
    await Promise.resolve();
    const fresh = store.ensureLoaded();
    await Promise.resolve();
    finishers[1]?.(response("new-profile"));
    await expect(fresh).resolves.toMatchObject({ providers: [{ slug: "new-profile" }] });
  });
});
