import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { buildConfigChangeset, collectUncoveredConfigPaths, flattenConfig, HermesConfigService } from "./configService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("configuration mapping", () => {
  it("flattens nested objects while keeping arrays and null values intact", () => {
    expect(flattenConfig({
      gateway: { port: 9119, enabled: true },
      tools: ["a", "b"],
      optional: null
    })).toEqual({
      "gateway.port": 9119,
      "gateway.enabled": true,
      tools: ["a", "b"],
      optional: null
    });
  });

  it("builds a nested changeset from edited dot paths", () => {
    expect(buildConfigChangeset({
      "gateway.port": 9119,
      "gateway.auth.enabled": false,
      "models.default": "provider/model"
    })).toEqual({
      gateway: { port: 9119, auth: { enabled: false } },
      models: { default: "provider/model" }
    });
  });

  it("rejects malformed paths and identifies only schema-uncovered values", () => {
    expect(() => buildConfigChangeset({ "gateway..port": 1 })).toThrow(/Invalid configuration path/);
    expect(collectUncoveredConfigPaths(
      { "gateway.port": 1, "gateway.extra": true, "unknown.value": "x" },
      new Set(["gateway.port"])
    )).toEqual(["gateway.extra", "unknown.value"]);
  });
});

describe("HermesConfigService", () => {
  it("uses source-defined config, schema, defaults and raw YAML routes with profile scope", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ gateway: { port: 9119 }, models: { default: "x" } }))
      .mockResolvedValueOnce(json({ fields: { "gateway.port": { type: "number", category: "gateway" } }, category_order: ["gateway"] }))
      .mockResolvedValueOnce(json({ gateway: { port: 9000 } }))
      .mockResolvedValueOnce(json({ path: "/home/hermes/config.yaml", yaml: "gateway:\n  port: 9119\n" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesConfigService({
      endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher
    });
    await expect(service.getSnapshot()).resolves.toEqual({
      values: { "gateway.port": 9119, "models.default": "x" },
      schema: { fields: { "gateway.port": { type: "number", category: "gateway" } }, category_order: ["gateway"] },
      defaults: { "gateway.port": 9000 },
      path: null
    });
    await expect(service.getRawConfig()).resolves.toEqual({ path: "/home/hermes/config.yaml", yaml: "gateway:\n  port: 9119\n" });
    await service.updateConfig({ "gateway.port": 9120, "models.default": "y" });
    await service.updateRawConfig("gateway:\n  port: 9120\n");

    const calls = fetcher.mock.calls.map(([url, init]) => ({
      path: new URL(String(url)).pathname,
      method: init?.method ?? "GET",
      profile: new URL(String(url)).searchParams.get("profile"),
      body: init?.body ? JSON.parse(String(init.body)) : null
    }));
    expect(calls).toEqual([
      { path: "/proxy/api/config", method: "GET", profile: "work", body: null },
      { path: "/proxy/api/config/schema", method: "GET", profile: "work", body: null },
      { path: "/proxy/api/config/defaults", method: "GET", profile: "work", body: null },
      { path: "/proxy/api/config/raw", method: "GET", profile: "work", body: null },
      { path: "/proxy/api/config", method: "PUT", profile: "work", body: { config: { gateway: { port: 9120 }, models: { default: "y" } } } },
      { path: "/proxy/api/config/raw", method: "PUT", profile: "work", body: { yaml_text: "gateway:\n  port: 9120\n" } }
    ]);
  });

  it("keeps configuration usable when optional schema/default metadata is unavailable", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ gateway: { enabled: true } }))
      .mockRejectedValueOnce(new Error("schema unavailable"))
      .mockRejectedValueOnce(new Error("defaults unavailable"));
    const service = new HermesConfigService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.getSnapshot()).resolves.toMatchObject({
      values: { "gateway.enabled": true }, schema: null, defaults: null
    });
  });
});
