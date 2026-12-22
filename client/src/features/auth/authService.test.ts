import { describe, expect, it, vi } from "vitest";
import {
  connectWithPassword,
  connectWithToken,
  deriveAuthMode,
  parseAuthProviders,
  probeGatewayAuth,
  providersFromStatusNames
} from "./authService";
import { ServerEndpoint } from "../../services/network/serverEndpoint";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");

describe("Hermes dashboard authentication flow", () => {
  it("probes token-only mode and extracts the optional SPA session token", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/status")) {
        return new Response(JSON.stringify({ auth_required: false }), {
          status: 200, headers: { "content-type": "application/json" }
        });
      }
      return new Response('<script>window.__HERMES_SESSION_TOKEN__ = "session-token-value"</script>', { status: 200 });
    });

    const info = await probeGatewayAuth({ endpoint, fetcher });
    expect(info?.authRequired).toBe(false);
    expect(info?.extractedToken).toBe("session-token-value");
    expect(info && deriveAuthMode(info)).toBe("token");
  });

  it("does not extract a gateway token into the browser in server-managed proxy mode", async () => {
    vi.stubGlobal("window", { __HERMES_WEB_CONFIG__: { proxyManagedAuth: true } });
    try {
      const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ auth_required: false }), {
        status: 200, headers: { "content-type": "application/json" }
      }));
      const info = await probeGatewayAuth({ endpoint, fetcher });
      expect(info?.authRequired).toBe(false);
      expect(info?.extractedToken).toBeUndefined();
      expect(fetcher).toHaveBeenCalledOnce();
      expect(String(fetcher.mock.calls[0]![0])).toContain("/proxy/api/status");
    } finally {
      vi.unstubAllGlobals();
    }
  });

  it("derives password mode from the advertised provider capability", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      const url = String(input);
      if (url.endsWith("/api/status")) {
        return new Response(JSON.stringify({
          auth_required: true,
          auth_providers: ["basic", "session-token"],
          auth_flows: ["native_pkce"]
        }), { status: 200, headers: { "content-type": "application/json" } });
      }
      return new Response(JSON.stringify({
        providers: [{ name: "basic", display_name: "Password", supports_password: true }]
      }), { status: 200, headers: { "content-type": "application/json" } });
    });

    const info = await probeGatewayAuth({ endpoint, fetcher });
    expect(info?.browserSupported).toBe(true);
    expect(info?.sessionTokenSupported).toBe(true);
    expect(info && deriveAuthMode(info)).toBe("password");
  });

  it("falls back to provider names when the provider endpoint is unavailable", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      if (String(input).endsWith("/api/status")) {
        return new Response(JSON.stringify({ auth_required: true, auth_providers: ["basic", "oidc"] }), {
          status: 200, headers: { "content-type": "application/json" }
        });
      }
      return new Response("not found", { status: 404 });
    });
    const info = await probeGatewayAuth({ endpoint, fetcher });
    expect(info?.providers).toEqual([
      { name: "basic", displayName: "basic", supportsPassword: true },
      { name: "oidc", displayName: "oidc", supportsPassword: false }
    ]);
    expect(info && deriveAuthMode(info)).toBe("password");
  });

  it("uses provider discovery when the status endpoint is protected by a 401 proxy", async () => {
    const fetcher = vi.fn<typeof fetch>(async (input) => {
      if (String(input).endsWith("/api/status")) return new Response("unauthorized", { status: 401 });
      return new Response(JSON.stringify({
        providers: [{ name: "oidc", display_name: "OpenID", supports_password: false }]
      }), { status: 200, headers: { "content-type": "application/json" } });
    });
    const info = await probeGatewayAuth({ endpoint, fetcher });
    expect(info?.browserSupported).toBe(true);
    expect(info && deriveAuthMode(info)).toBe("browser");
  });

  it("filters non-interactive providers", () => {
    expect(parseAuthProviders({ providers: [
      { name: "basic", supports_password: true },
      { name: "session-token", supports_password: false },
      { name: "drain-secret", supports_password: false }
    ] })).toEqual([{ name: "basic", displayName: "basic", supportsPassword: true }]);
    expect(providersFromStatusNames(["session-token", "basic"])).toEqual([
      { name: "basic", displayName: "basic", supportsPassword: true }
    ]);
  });

  it("validates a manual token against api/sessions", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("[]", {
      status: 200, headers: { "content-type": "application/json" }
    }));
    const result = await connectWithToken(endpoint, "my-token", { fetcher });
    expect(result).toEqual({ authParameter: "token", credential: "my-token", mode: "token" });
    expect(new Headers(fetcher.mock.calls[0]![1]?.headers).get("authorization")).toBe("Bearer my-token");
    expect(String(fetcher.mock.calls[0]![0])).toContain("/proxy/api/sessions");
  });

  it("uses the same cookie-backed client for password login and ticket minting", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ ticket: "signed-ticket", ttl_seconds: 60 }), {
        status: 200, headers: { "content-type": "application/json" }
      }));
    const result = await connectWithPassword(endpoint, {
      username: "hermes",
      password: "not-stored",
      provider: "basic"
    }, { fetcher });

    expect(result).toEqual({
      authParameter: "ticket", credential: "signed-ticket", mode: "password", ticketTtlSeconds: 60
    });
    expect(fetcher).toHaveBeenCalledTimes(2);
    expect(String(fetcher.mock.calls[0]![0])).toContain("/proxy/auth/password-login");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({
      provider: "basic", username: "hermes", password: "not-stored", next: ""
    });
    expect(String(fetcher.mock.calls[1]![0])).toContain("/proxy/api/auth/ws-ticket");
    expect(fetcher.mock.calls.every((call) => call[1]?.credentials === "include")).toBe(true);
  });
});
