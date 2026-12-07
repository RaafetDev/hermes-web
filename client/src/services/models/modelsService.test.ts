import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesModelsService } from "./modelsService";
import { mobileGatewayMethods } from "../gateway/methods";
import type { HermesGatewaySocket } from "../gateway/gatewaySocket";

const endpoint = ServerEndpoint.parse("https://dashboard.test/base/");
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
const options = { providers: [{ slug: "openai", name: "OpenAI", models: ["gpt-4.1"] }] };
const moa = { default_preset: "balanced", active_preset: "balanced", presets: {}, reference_models: [], aggregator: { provider: "", model: "" }, max_tokens: 4096, enabled: true };

describe("HermesModelsService", () => {
  it("uses model.options RPC when the gateway socket is connected", async () => {
    const sendRpc = vi.fn().mockResolvedValue(options);
    const socket = { status: "open", sendRpc } as unknown as HermesGatewaySocket;
    const fetcher = vi.fn<typeof fetch>();
    const service = new HermesModelsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", getSocket: () => socket, fetcher });
    await expect(service.getModelOptions()).resolves.toMatchObject(options);
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.MODEL_OPTIONS, { refresh: false, include_unconfigured: false });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("falls back to the profile-scoped REST catalog and caches successful results", async () => {
    const socket = { status: "open", sendRpc: vi.fn().mockRejectedValue(new Error("RPC unavailable")) } as unknown as HermesGatewaySocket;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json(options));
    const service = new HermesModelsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", getSocket: () => socket, fetcher });
    await service.getModelOptions();
    await service.getModelOptions();
    expect(fetcher).toHaveBeenCalledTimes(1);
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/base/api/model/options");
    expect(url.searchParams.get("refresh")).toBe("false");
    expect(url.searchParams.get("include_unconfigured")).toBe("false");
    expect(url.searchParams.get("profile")).toBe("work");
  });

  it("preserves exact profile-scoped model assignment and MOA contracts", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ model: "gpt-4.1", provider: "openai", effective_context_length: 128000 }))
      .mockResolvedValueOnce(json({ main: { provider: "openai", model: "gpt-4.1" }, tasks: [] }))
      .mockResolvedValueOnce(json(moa))
      .mockResolvedValueOnce(json({ ok: true, scope: "main" }))
      .mockResolvedValueOnce(json(moa));
    const service = new HermesModelsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.getModelInfo();
    await service.getAuxiliaryModels();
    await service.getMoaConfig();
    await service.setModelAssignment({ scope: "main", provider: "openai", model: "gpt-4.1" });
    await service.saveMoaConfig({
      default_preset: "balanced", active_preset: "balanced", presets: {}, reference_models: [],
      aggregator: { provider: "", model: "", reasoning_effort: null, enabled: true },
      reference_temperature: null, aggregator_temperature: null, reference_timeout: null,
      degraded_reference_policy: "loud", fanout: null, max_tokens: 4096, enabled: true
    });
    expect(fetcher.mock.calls.map(([input, init]) => {
      const url = new URL(String(input));
      return [url.pathname, url.search, init?.method ?? "GET"];
    })).toEqual([
      ["/base/api/model/info", "?profile=work", "GET"],
      ["/base/api/model/auxiliary", "?profile=work", "GET"],
      ["/base/api/model/moa", "?profile=work", "GET"],
      ["/base/api/model/set", "?profile=work", "POST"],
      ["/base/api/model/moa", "?profile=work", "PUT"]
    ]);
    expect(JSON.parse(String(fetcher.mock.calls[3]![1]?.body))).toEqual({ scope: "main", provider: "openai", model: "gpt-4.1" });
    expect(JSON.parse(String(fetcher.mock.calls[4]![1]?.body))).toEqual({ default_preset: "balanced", active_preset: "balanced" });
  });
});
