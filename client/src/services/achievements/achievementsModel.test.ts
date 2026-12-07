import { describe, expect, it } from "vitest";
import {
  achievementIconEmoji,
  isAchievementScanRunning,
  normalizeAchievementsResponse,
  normalizeRecentUnlocks
} from "@hermes-web/shared/types";

describe("achievement response defaults and icon parity", () => {
  it("applies Android model defaults to an omitted response", () => {
    expect(normalizeAchievementsResponse({})).toMatchObject({
      achievements: [],
      unlocked_count: 0,
      discovered_count: 0,
      secret_count: 0,
      total_count: 0,
      is_stale: false,
      scan_meta: null
    });
  });

  it("preserves nullable scan status and detects only the running state", () => {
    const noStatus = normalizeAchievementsResponse({ scan_meta: { status: null } });
    expect(noStatus.scan_meta?.status).toBeNull();
    const running = normalizeAchievementsResponse({ scan_meta: { status: { state: "running", run_count: 3 } } });
    expect(isAchievementScanRunning(running)).toBe(true);
    expect(running.scan_meta?.status?.run_count).toBe(3);
  });

  it("normalizes achievement and recent unlock records", () => {
    const response = normalizeAchievementsResponse({
      achievements: [{ id: "a", name: "First", unlocked: true, discovered: true }]
    });
    expect(response.achievements[0]).toMatchObject({ id: "a", name: "First", unlocked: true });
    expect(normalizeRecentUnlocks([{ id: "b", name: "Recent", unlocked: true, discovered: true }])).toHaveLength(1);
  });

  it("ports the exact mobile emoji mapping for achievement icon names", () => {
    expect(achievementIconEmoji("flame")).toBe("🔥");
    expect(achievementIconEmoji("avalanche")).toBe("⛰️");
    expect(achievementIconEmoji("package_skull")).toBe("💀");
    expect(achievementIconEmoji("secret")).toBe("❓");
    expect(achievementIconEmoji("unknown")).toBe("🏆");
  });
});
