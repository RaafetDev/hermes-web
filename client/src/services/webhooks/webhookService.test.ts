import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesWebhookService } from "./webhookService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesWebhookService", () => {
  it("loads webhook state from the exact endpoint", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ enabled: true, subscriptions: [] }));
    const service = new HermesWebhookService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.getWebhooks()).resolves.toMatchObject({ enabled: true, subscriptions: [] });
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/webhooks");
  });

  it("uses profile-aware messaging platform configuration for the global toggle", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ ok: true, platform: "webhook" }));
    const service = new HermesWebhookService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.configureWebhookPlatform(false, "work");
    const [url, init] = fetcher.mock.calls[0]!;
    expect(new URL(String(url)).pathname).toBe("/proxy/api/messaging/platforms/webhook");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ enabled: false, profile: "work" });
  });

  it("creates a subscription with the upstream request field names", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ name: "deploy", url: "https://example.test/hook" }));
    const service = new HermesWebhookService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.createWebhook({ name: "deploy", description: "Deploys", events: ["deploy.done"], deliver: "log", secret: "s" });
    const [url, init] = fetcher.mock.calls[0]!;
    expect(new URL(String(url)).pathname).toBe("/proxy/api/webhooks");
    expect(init?.method).toBe("POST");
    expect(JSON.parse(String(init?.body))).toEqual({
      name: "deploy", description: "Deploys", events: ["deploy.done"], deliver: "log", secret: "s"
    });
  });

  it("encodes subscription names and uses PUT for per-subscription enablement", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(null, { status: 204 }));
    const service = new HermesWebhookService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.setWebhookEnabled("deploy/hook", true);
    const [url, init] = fetcher.mock.calls[0]!;
    expect(new URL(String(url)).pathname).toBe("/proxy/api/webhooks/deploy%2Fhook/enabled");
    expect(init?.method).toBe("PUT");
    expect(JSON.parse(String(init?.body))).toEqual({ enabled: true });
  });

  it("deletes subscriptions using the source DELETE path", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ ok: true }));
    const service = new HermesWebhookService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.deleteWebhook("deploy hook")).resolves.toMatchObject({ ok: true });
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/webhooks/deploy%20hook");
    expect(fetcher.mock.calls[0]![1]?.method).toBe("DELETE");
  });
});
