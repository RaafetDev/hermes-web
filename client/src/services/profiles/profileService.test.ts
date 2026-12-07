import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesProfileService } from "./profileService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesProfileService", () => {
  it("loads profile list from the source endpoint", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ profiles: [] }));
    const service = new HermesProfileService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.getProfiles()).resolves.toMatchObject({ profiles: [] });
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/profiles");
  });

  it("creates and clones profiles using the same POST request contract", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const service = new HermesProfileService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.createProfile({ name: "work", description: "Work profile" });
    await service.createProfile({ name: "copy", clone_from: "work" });
    expect(fetcher.mock.calls.map(([url, init]) => [new URL(String(url)).pathname, init?.method, JSON.parse(String(init?.body))])).toEqual([
      ["/proxy/api/profiles", "POST", { name: "work", description: "Work profile" }],
      ["/proxy/api/profiles", "POST", { name: "copy", clone_from: "work" }]
    ]);
  });

  it("uses exact PUT/PATCH/DELETE paths and field names", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const service = new HermesProfileService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.updateProfileSoul("work", { content: "Soul" });
    await service.updateProfileModel("work", { provider: "openai", model: "gpt" });
    await service.updateProfileDescription("work", { description: "A work profile" });
    await service.renameProfile("work", { new_name: "work-v2" });
    await service.deleteProfile("work");
    const calls = fetcher.mock.calls.map(([url, init]) => ({
      path: new URL(String(url)).pathname,
      method: init?.method,
      body: init?.body ? JSON.parse(String(init.body)) : undefined
    }));
    expect(calls).toEqual([
      { path: "/proxy/api/profiles/work/soul", method: "PUT", body: { content: "Soul" } },
      { path: "/proxy/api/profiles/work/model", method: "PUT", body: { provider: "openai", model: "gpt" } },
      { path: "/proxy/api/profiles/work/description", method: "PUT", body: { description: "A work profile" } },
      { path: "/proxy/api/profiles/work", method: "PATCH", body: { new_name: "work-v2" } },
      { path: "/proxy/api/profiles/work", method: "DELETE", body: undefined }
    ]);
  });

  it("maps auto-description and setup-command endpoints", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ ok: false, reason: "No description source" }))
      .mockResolvedValueOnce(json({ command: "hermes --profile work" }));
    const service = new HermesProfileService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.describeProfileAuto("work", { overwrite: true })).resolves.toMatchObject({ ok: false });
    await expect(service.getProfileSetupCommand("work")).resolves.toEqual({ command: "hermes --profile work" });
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/profiles/work/describe-auto");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ overwrite: true });
    expect(new URL(String(fetcher.mock.calls[1]![0])).pathname).toBe("/proxy/api/profiles/work/setup-command");
  });

  it("encodes profile path names and rejects blank names", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ content: "" }));
    const service = new HermesProfileService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.getProfileSoul("work profile");
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/profiles/work%20profile/soul");
    expect(() => service.getProfileSoul(" ")).toThrow("Profile name is required");
  });
});
