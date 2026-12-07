import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesAchievementsService } from "./achievementsService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesAchievementsService", () => {
  it("uses the exact achievement plugin endpoints and active profile scope", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(json({ state: "running" }))
      .mockResolvedValueOnce(json({}))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json([]));
    const service = new HermesAchievementsService({
      endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher
    });
    await service.getAchievements();
    await service.getScanStatus();
    await service.rescanAchievements();
    await service.resetAchievementState();
    await service.getRecentUnlocks();
    expect(fetcher.mock.calls.map(([url, init]) => ({
      path: new URL(String(url)).pathname,
      method: init?.method ?? "GET",
      profile: new URL(String(url)).searchParams.get("profile")
    }))).toEqual([
      { path: "/proxy/api/plugins/hermes-achievements/achievements", method: "GET", profile: "work" },
      { path: "/proxy/api/plugins/hermes-achievements/scan-status", method: "GET", profile: "work" },
      { path: "/proxy/api/plugins/hermes-achievements/rescan", method: "POST", profile: "work" },
      { path: "/proxy/api/plugins/hermes-achievements/reset-state", method: "POST", profile: "work" },
      { path: "/proxy/api/plugins/hermes-achievements/recent-unlocks", method: "GET", profile: "work" }
    ]);
  });
});
