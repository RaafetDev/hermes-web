import { describe, expect, it, vi } from "vitest";
import { HermesApiError, HermesHttpClient } from "./httpClient";
import { ServerEndpoint } from "../network/serverEndpoint";

describe("HermesHttpClient", () => {
  it("sends bearer auth in token mode and preserves proxy prefixes", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ ok: true }), {
      status: 200, headers: { "content-type": "application/json" }
    }));
    const client = new HermesHttpClient({
      endpoint: ServerEndpoint.parse("https://dashboard.test/reverse-proxy/"),
      authentication: { mode: "token", accessToken: "secret" },
      fetcher
    });

    await client.request("api/status");

    const [url, init] = fetcher.mock.calls[0]!;
    expect(String(url)).toBe("https://dashboard.test/reverse-proxy/api/status");
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer secret");
    expect(init?.credentials).toBe("include");
  });

  it("does not send Authorization in cookie-gated mode", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response("{}", {
      status: 200, headers: { "content-type": "application/json" }
    }));
    const client = new HermesHttpClient({
      endpoint: ServerEndpoint.parse("https://dashboard.test/"),
      authentication: { mode: "cookie" },
      fetcher
    });

    await client.request("api/status", { headers: { Authorization: "Bearer stale" } });
    expect(new Headers(fetcher.mock.calls[0]![1]?.headers).has("authorization")).toBe(false);
  });

  it("rejects reserved custom headers instead of overriding authentication", () => {
    expect(() => new HermesHttpClient({
      endpoint: ServerEndpoint.parse("https://dashboard.test/"),
      authentication: { mode: "token", accessToken: "secret" },
      customHeaders: { Authorization: "Bearer override" }
    })).toThrow("Header is managed by the app");
  });

  it("rejects WebSocket protocol headers from custom HTTP headers", () => {
    expect(() => new HermesHttpClient({
      endpoint: ServerEndpoint.parse("https://dashboard.test/"),
      authentication: { mode: "cookie" },
      customHeaders: { "Sec-WebSocket-Protocol": "custom" }
    })).toThrow("Header is managed by the app");
  });

  it("surfaces non-success responses without inventing their payload shape", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(new Response(JSON.stringify({ detail: "denied" }), {
      status: 403, statusText: "Forbidden", headers: { "content-type": "application/json" }
    }));
    const client = new HermesHttpClient({
      endpoint: ServerEndpoint.parse("https://dashboard.test/"),
      authentication: { mode: "cookie" },
      fetcher
    });

    await expect(client.request("api/status")).rejects.toMatchObject({
      name: "HermesApiError",
      status: 403,
      responseBody: { detail: "denied" }
    });
  });
});
