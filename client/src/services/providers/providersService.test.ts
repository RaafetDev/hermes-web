import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesProvidersService } from "./providersService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/root/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesProvidersService", () => {
  it("uses the upstream OAuth provider endpoints and payloads with profile scope", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ providers: [{ id: "openai", name: "OpenAI", flow: "pkce" }] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ session_id: "s1", flow: "pkce", auth_url: "https://auth.test/" }))
      .mockResolvedValueOnce(json({ ok: true, status: "approved" }))
      .mockResolvedValueOnce(json({ session_id: "s1", status: "pending" }))
      .mockResolvedValueOnce(json({ ok: true, session_id: "s1" }));
    const service = new HermesProvidersService({
      endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher
    });
    await service.getProviders();
    await service.disconnectProvider("openai");
    await service.startOAuthFlow("openai");
    await service.submitOAuthCode("openai", "s1", "code");
    await service.pollOAuthSession("openai", "s1");
    await service.cancelOAuthSession("s1");

    expect(fetcher.mock.calls.map(([url, init]) => ({
      path: new URL(String(url)).pathname,
      method: init?.method ?? "GET",
      profile: new URL(String(url)).searchParams.get("profile"),
      body: init?.body ? JSON.parse(String(init.body)) : null,
      contentType: new Headers(init?.headers).get("content-type")
    }))).toEqual([
      { path: "/root/api/providers/oauth", method: "GET", profile: "work", body: null, contentType: null },
      { path: "/root/api/providers/oauth/openai", method: "DELETE", profile: "work", body: null, contentType: null },
      { path: "/root/api/providers/oauth/openai/start", method: "POST", profile: "work", body: null, contentType: null },
      { path: "/root/api/providers/oauth/openai/submit", method: "POST", profile: "work", body: { session_id: "s1", code: "code" }, contentType: "application/json" },
      { path: "/root/api/providers/oauth/openai/poll/s1", method: "GET", profile: "work", body: null, contentType: null },
      { path: "/root/api/providers/oauth/sessions/s1", method: "DELETE", profile: "work", body: null, contentType: null }
    ]);
  });

  it("accepts numeric timestamps in provider status as the Android lenient string serializer does", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({
      providers: [{
        id: "x", name: "X", flow: "device_code",
        status: { logged_in: true, expires_at: 1730000000, last_refresh: 1730000001 }
      }]
    }));
    const service = new HermesProvidersService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const result = await service.getProviders();
    expect(result.providers[0]?.status.expires_at).toBe("1730000000");
    expect(result.providers[0]?.status.last_refresh).toBe("1730000001");
  });
});
