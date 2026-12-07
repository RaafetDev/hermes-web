import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesSkillsService } from "./skillsService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesSkillsService", () => {
  it("normalizes omitted Kotlin defaults in installed skill rows", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json([{ name: "notes", enabled: true }]));
    const service = new HermesSkillsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await expect(service.getSkills()).resolves.toEqual([{
      name: "notes", description: null, category: null, enabled: true, content: null,
      source: null, pinned: null, linked_files: null, locked: null
    }]);
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/skills");
    expect(url.searchParams.get("profile")).toBe("work");
  });

  it("uses the source-defined skill content and toggle contracts", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ name: "notes", content: "# Notes" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesSkillsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.getSkillContent("notes & ideas");
    await service.saveSkillContent("notes", "# Updated");
    await service.toggleSkill("notes", false);
    const calls = fetcher.mock.calls;
    expect(new URL(String(calls[0]![0])).searchParams.get("name")).toBe("notes & ideas");
    expect(calls[1]![1]?.method).toBe("PUT");
    expect(JSON.parse(String(calls[1]![1]?.body))).toEqual({ name: "notes", content: "# Updated" });
    expect(calls[2]![1]?.method).toBe("PUT");
    expect(JSON.parse(String(calls[2]![1]?.body))).toEqual({ name: "notes", enabled: false });
  });

  it("includes the active profile in lock payload and profile-scopes uninstall", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ ok: true, name: "notes", locked: true }))
      .mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesSkillsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.lockSkill("notes", true);
    await service.uninstallSkill("notes");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ name: "notes", locked: true, profile: "work" });
    expect(new URL(String(fetcher.mock.calls[1]![0])).searchParams.get("profile")).toBe("work");
    expect(JSON.parse(String(fetcher.mock.calls[1]![1]?.body))).toEqual({ name: "notes" });
  });
});
