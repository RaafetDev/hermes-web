import { describe, expect, it } from "vitest";
import { CronJobsCache } from "./cronJobsCache";

describe("CronJobsCache", () => {
  it("expires entries after the source five-minute TTL", () => {
    let now = 10_000;
    const cache = new CronJobsCache<string[]>({ ttlMs: 300_000, now: () => now });
    cache.put("scope", ["job"]);
    expect(cache.get("scope")).toEqual(["job"]);
    now += 300_001;
    expect(cache.get("scope")).toBeNull();
    expect(cache.size).toBe(0);
  });

  it("uses access-ordered LRU eviction and supports invalidation", () => {
    const cache = new CronJobsCache<number>({ maxCapacity: 2, ttlMs: 0 });
    cache.put("a", 1);
    cache.put("b", 2);
    expect(cache.get("a")).toBe(1);
    cache.put("c", 3);
    expect(cache.get("b")).toBeNull();
    expect(cache.remove("a")).toBe(1);
    expect(cache.size).toBe(1);
    cache.clear();
    expect(cache.size).toBe(0);
  });
});
