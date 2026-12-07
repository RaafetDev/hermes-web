import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesKeysService } from "./keysService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesKeysService", () => {
  it("uses the upstream environment-variable routes and active profile scope", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ API_KEY: { is_set: true, is_password: true } }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ key: "API_KEY", value: "secret" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesKeysService({
      endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher
    });
    await service.getEnvVars();
    await service.updateEnvVar("API_KEY", "next");
    await service.revealEnvVar("API_KEY");
    await service.deleteEnvVar("API_KEY");
    await service.restartGateway();

    expect(fetcher.mock.calls.map(([url, init]) => ({
      path: new URL(String(url)).pathname,
      method: init?.method ?? "GET",
      profile: new URL(String(url)).searchParams.get("profile"),
      body: init?.body ? JSON.parse(String(init.body)) : null,
      contentType: new Headers(init?.headers).get("content-type")
    }))).toEqual([
      { path: "/proxy/api/env", method: "GET", profile: "work", body: null, contentType: null },
      { path: "/proxy/api/env", method: "PUT", profile: "work", body: { key: "API_KEY", value: "next" }, contentType: "application/json" },
      { path: "/proxy/api/env/reveal", method: "POST", profile: "work", body: { key: "API_KEY" }, contentType: "application/json" },
      { path: "/proxy/api/env", method: "DELETE", profile: "work", body: { key: "API_KEY" }, contentType: "application/json" },
      { path: "/proxy/api/gateway/restart", method: "POST", profile: "work", body: null, contentType: null }
    ]);
  });

  it("does not invent secret values while normalizing configuration", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({
      TOKEN: { is_set: true, is_password: true, category: "LLM Providers", description: "Provider token" },
      EMPTY: { is_set: false, is_password: false }
    }));
    const service = new HermesKeysService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.getEnvVars()).resolves.toEqual({
      TOKEN: { is_set: true, redacted_value: null, description: "Provider token", url: null, category: "LLM Providers", is_password: true },
      EMPTY: { is_set: false, redacted_value: null, description: null, url: null, category: null, is_password: false }
    });
  });
});
