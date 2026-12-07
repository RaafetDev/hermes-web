import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesSkillsService } from "./skillsService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/base/");
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
const empty = () => new Response(null, { status: 204 });

describe("HermesSkillsService", () => {
  it("uses exact profile-scoped skills and hub routes, methods and payloads", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json([{ name: "weather", enabled: true, source: "hub" }]))
      .mockResolvedValueOnce(json({ results: [{ name: "calendar", identifier: "repo/calendar", trust_level: "verified" }] }))
      .mockResolvedValueOnce(json({ sources: [{ id: "official", label: "Official", available: true }], featured: [] }))
      .mockResolvedValueOnce(json({ name: "calendar", skill_md: "# Calendar" }))
      .mockResolvedValueOnce(json({ identifier: "repo/calendar", verdict: "safe", findings: [], severity_counts: {} }))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce(json({ ok: true, name: "weather", locked: true }))
      .mockResolvedValueOnce(json({ name: "weather", content: "# Weather" }))
      .mockResolvedValueOnce(empty())
      .mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesSkillsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.fetchSkills();
    await service.searchHub("calendar");
    await service.getHubSources();
    await service.previewHubSkill("repo/calendar");
    await service.scanHubSkill("repo/calendar");
    await service.installSkill("repo/calendar");
    await service.uninstallSkill("weather");
    await service.toggleSkill("weather", false);
    await service.lockSkill("weather", true);
    await service.getSkillContent("weather");
    await service.saveSkillContent("weather", "# updated");
    await service.updateSkillsFromHub();

    const calls = fetcher.mock.calls.map(([input, init]) => {
      const url = new URL(String(input));
      return [url.pathname, url.searchParams.get("profile"), init?.method ?? "GET", init?.body ? JSON.parse(String(init.body)) : null];
    });
    const urls = fetcher.mock.calls.map(([input]) => new URL(String(input)));
    expect(urls[1]!.searchParams.get("q")).toBe("calendar");
    expect(urls[3]!.searchParams.get("identifier")).toBe("repo/calendar");
    expect(urls[4]!.searchParams.get("identifier")).toBe("repo/calendar");
    expect(urls[9]!.searchParams.get("name")).toBe("weather");
    expect(calls).toEqual([
      ["/base/api/skills", "work", "GET", null],
      ["/base/api/skills/hub/search", "work", "GET", null],
      ["/base/api/skills/hub/sources", "work", "GET", null],
      ["/base/api/skills/hub/preview", "work", "GET", null],
      ["/base/api/skills/hub/scan", "work", "GET", null],
      ["/base/api/skills/hub/install", "work", "POST", { identifier: "repo/calendar" }],
      ["/base/api/skills/hub/uninstall", "work", "POST", { name: "weather" }],
      ["/base/api/skills/toggle", "work", "PUT", { name: "weather", enabled: false }],
      ["/base/api/skills/lock", "work", "PUT", { name: "weather", locked: true, profile: "work" }],
      ["/base/api/skills/content", "work", "GET", null],
      ["/base/api/skills/content", "work", "PUT", { name: "weather", content: "# updated" }],
      ["/base/api/skills/hub/update", "work", "POST", {}]
    ]);
  });

  it("keeps a five-minute profile-local stale cache", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json([{ name: "weather", enabled: true }]));
    const service = new HermesSkillsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    expect(service.getCachedSkills()).toBeNull();
    const skills = await service.fetchSkills();
    expect(service.getCachedSkills()).toEqual(skills);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("rejects blank identifiers before network calls", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const service = new HermesSkillsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await expect(service.previewHubSkill(" ")).rejects.toThrow("identifier is required");
    await expect(service.scanHubSkill("")).rejects.toThrow("identifier is required");
    await expect(service.installSkill(" ")).rejects.toThrow("identifier is required");
    expect(fetcher).not.toHaveBeenCalled();
  });
});
