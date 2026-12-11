import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesModelService } from "./modelService";
import { mobileGatewayMethods } from "../gateway/methods";
import type { HermesGatewaySocket } from "../gateway/gatewaySocket";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesModelService", () => {
  it("loads catalog and profile model data from the Android REST fallback routes", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ providers: [{ slug: "openai", name: "OpenAI", models: ["gpt-x"] }] }))
      .mockResolvedValueOnce(json({ model: "gpt-x", provider: "openai", effective_context_length: 128000 }))
      .mockResolvedValueOnce(json({ main: { provider: "openai", model: "gpt-x" }, tasks: [] }))
      .mockResolvedValueOnce(json({ default_preset: "", presets: {} }));
    const service = new HermesModelService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await expect(service.getModelOptions()).resolves.toMatchObject({ providers: [{ slug: "openai", models: ["gpt-x"] }] });
    await expect(service.getModelInfo()).resolves.toMatchObject({ model: "gpt-x", effective_context_length: 128000 });
    await expect(service.getAuxiliaryModels()).resolves.toMatchObject({ main: { provider: "openai", model: "gpt-x" }, tasks: [] });
    await expect(service.getMoaConfig()).resolves.toMatchObject({ presets: {}, max_tokens: 4096 });
    expect(fetcher.mock.calls.map(call => new URL(String(call[0])).pathname)).toEqual([
      "/proxy/api/model/options", "/proxy/api/model/info", "/proxy/api/model/auxiliary", "/proxy/api/model/moa"
    ]);
    expect(fetcher.mock.calls.every(call => new URL(String(call[0])).searchParams.get("profile") === "work")).toBe(true);
  });

  it("loads the shared model catalog through Gateway RPC when the socket is ready", async () => {
    const sendRpc = vi.fn().mockResolvedValue({
      providers: [{ slug: "openai", name: "OpenAI", models: ["gpt-x"] }]
    });
    const gateway = { status: "ready", sendRpc } as unknown as HermesGatewaySocket;
    const fetcher = vi.fn<typeof fetch>();
    const service = new HermesModelService({
      endpoint, authentication: { mode: "cookie" }, gateway: () => gateway, fetcher
    });
    await expect(service.getModelOptions(true)).resolves.toMatchObject({
      providers: [{ slug: "openai", models: ["gpt-x"] }]
    });
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.MODEL_OPTIONS, {
      refresh: true, include_unconfigured: false
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("shares a 60-second catalog cache across repeated model-service consumers", async () => {
    let now = 1_000;
    const sendRpc = vi.fn().mockResolvedValue({
      providers: [{ slug: "cached", name: "Cached", models: ["model"] }]
    });
    const gateway = { status: "ready", sendRpc } as unknown as HermesGatewaySocket;
    const service = new HermesModelService({
      endpoint, authentication: { mode: "cookie" }, gateway: () => gateway, clock: () => now
    });
    const first = await service.getModelOptions();
    expect(await service.getModelOptions()).toBe(first);
    expect(sendRpc).toHaveBeenCalledTimes(1);
    now += 60_001;
    await service.getModelOptions();
    expect(sendRpc).toHaveBeenCalledTimes(2);
  });

  it("falls back to REST when model.options is unsupported or fails", async () => {
    const sendRpc = vi.fn().mockRejectedValue(new Error("method not found"));
    const gateway = { status: "ready", sendRpc } as unknown as HermesGatewaySocket;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({
      providers: [{ slug: "fallback", name: "Fallback", models: ["model-a"] }]
    }));
    const service = new HermesModelService({
      endpoint, authentication: { mode: "cookie" }, gateway: () => gateway, fetcher
    });
    await expect(service.getModelOptions()).resolves.toMatchObject({
      providers: [{ slug: "fallback", models: ["model-a"] }]
    });
    expect(sendRpc).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("falls back to REST when the Gateway catalog envelope is malformed", async () => {
    const sendRpc = vi.fn().mockResolvedValue({ providers: null });
    const gateway = { status: "ready", sendRpc } as unknown as HermesGatewaySocket;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({
      providers: [{ slug: "rest", name: "REST", models: ["model-b"] }]
    }));
    const service = new HermesModelService({
      endpoint, authentication: { mode: "cookie" }, gateway: () => gateway, fetcher
    });
    await expect(service.getModelOptions()).resolves.toMatchObject({
      providers: [{ slug: "rest", models: ["model-b"] }]
    });
    expect(sendRpc).toHaveBeenCalledTimes(1);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("falls back to REST when a provider row is missing required identity fields", async () => {
    const sendRpc = vi.fn().mockResolvedValue({ providers: [{ slug: "missing-name", models: ["model"] }] });
    const gateway = { status: "ready", sendRpc } as unknown as HermesGatewaySocket;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({
      providers: [{ slug: "rest", name: "REST", models: ["model-b"] }]
    }));
    const service = new HermesModelService({
      endpoint, authentication: { mode: "cookie" }, gateway: () => gateway, fetcher
    });
    await expect(service.getModelOptions()).resolves.toMatchObject({
      providers: [{ slug: "rest", name: "REST" }]
    });
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("bypasses Gateway RPC when the socket is not ready", async () => {
    const sendRpc = vi.fn();
    const gateway = { status: "closed", sendRpc } as unknown as HermesGatewaySocket;
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ providers: [] }));
    const service = new HermesModelService({
      endpoint, authentication: { mode: "cookie" }, gateway: () => gateway, fetcher
    });
    await service.getModelOptions();
    expect(sendRpc).not.toHaveBeenCalled();
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("uses independent in-memory catalog caches for separate profile-scoped services", async () => {
    const firstRpc = vi.fn().mockResolvedValue({ providers: [{ slug: "profile-a", name: "Profile A", models: ["a"] }] });
    const secondRpc = vi.fn().mockResolvedValue({ providers: [{ slug: "profile-b", name: "Profile B", models: ["b"] }] });
    const firstGateway = { status: "ready", sendRpc: firstRpc } as unknown as HermesGatewaySocket;
    const secondGateway = { status: "ready", sendRpc: secondRpc } as unknown as HermesGatewaySocket;
    const first = new HermesModelService({ endpoint, authentication: { mode: "cookie" }, profile: "a", gateway: () => firstGateway });
    const second = new HermesModelService({ endpoint, authentication: { mode: "cookie" }, profile: "b", gateway: () => secondGateway });
    await expect(first.getModelOptions()).resolves.toMatchObject({ providers: [{ slug: "profile-a" }] });
    await expect(first.getModelOptions()).resolves.toMatchObject({ providers: [{ slug: "profile-a" }] });
    await expect(second.getModelOptions()).resolves.toMatchObject({ providers: [{ slug: "profile-b" }] });
    expect(firstRpc).toHaveBeenCalledTimes(1);
    expect(secondRpc).toHaveBeenCalledTimes(1);
  });

  it("submits exact main, auxiliary, reset and expensive-confirm assignment bodies", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ confirm_required: true, confirm_message: "Expensive model" }))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ ok: true }))
      .mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesModelService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.setModelAssignment({ scope: "main", provider: "openai", model: "gpt-x" });
    await service.setModelAssignment({ scope: "main", provider: "openai", model: "gpt-x", confirm_expensive_model: true });
    await service.setModelAssignment({ scope: "auxiliary", task: "vision", provider: "openai", model: "gpt-v" });
    await service.setModelAssignment({ scope: "auxiliary", task: "__reset__", provider: "", model: "" });
    expect(fetcher.mock.calls.map(call => JSON.parse(String(call[1]?.body)))).toEqual([
      { scope: "main", provider: "openai", model: "gpt-x" },
      { scope: "main", provider: "openai", model: "gpt-x", confirm_expensive_model: true },
      { scope: "auxiliary", task: "vision", provider: "openai", model: "gpt-v" },
      { scope: "auxiliary", task: "__reset__", provider: "", model: "" }
    ]);
  });
});
