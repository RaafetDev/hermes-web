import { describe, expect, it, vi } from "vitest";
import { HermesApiError } from "../http/httpClient";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesVoiceLiveService } from "./voiceLiveService";
import { activeVoiceLiveEngine, availableVoiceLiveEngines, normalizeVoiceLiveStatus, voiceLiveApiKeyRejected } from "@hermes-web/shared/types";

const endpoint = ServerEndpoint.parse("https://dashboard.test/gateway/");
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "content-type": "application/json" }
});

describe("normalizeVoiceLiveStatus", () => {
  it("normalizes legacy GPT-Live status and selected/resolved modes", () => {
    const result = normalizeVoiceLiveStatus({ ok: true, available: true, selected: "auto", mode: "auto", model: "realtime", voice: "alloy" });
    expect(result.selected).toBe("auto");
    expect(result.mode).toBe("gpt-live");
    expect(result.engines["gpt-live"]).toMatchObject({ available: true, model: "realtime", voice: "alloy" });
  });

  it("resolves modern auto mode by the source-defined order and ignores unknown engines", () => {
    const result = normalizeVoiceLiveStatus({
      ok: true,
      selected: "auto",
      mode: "auto",
      engines: {
        "gpt-live": { available: false },
        "grok-live": { available: true, model: "grok-voice" },
        "gemini-live": { available: true },
        "future-engine": { available: true }
      }
    });
    expect(result.mode).toBe("grok-live");
    expect(result.engines["grok-live"]?.model).toBe("grok-voice");
    expect("future-engine" in result.engines).toBe(false);
  });

  it("falls back to chained when no auto engine is available", () => {
    expect(normalizeVoiceLiveStatus({ selected: "auto", mode: "auto", engines: {} }).mode).toBe("chained");
  });

  it("offers the resolved available engine, not merely the selected preference", () => {
    const status = normalizeVoiceLiveStatus({
      selected: "auto", mode: "gemini-live", available: false,
      engines: { "gemini-live": { available: true }, "grok-live": { available: true } }
    });
    expect(activeVoiceLiveEngine(status)).toBe("gemini-live");
    expect(availableVoiceLiveEngines(status)).toEqual(["grok-live", "gemini-live"]);
    const unavailable = normalizeVoiceLiveStatus({ selected: "gpt-live", mode: "gpt-live", available: false, engines: { "gpt-live": { available: false } } });
    expect(activeVoiceLiveEngine(unavailable)).toBeNull();
  });

  it("recognizes the structured vendor API-key rejection detail", () => {
    expect(voiceLiveApiKeyRejected({ kind: "api_key_rejected", message: "Invalid key", key: "GEMINI_API_KEY" }))
      .toEqual({ kind: "api_key_rejected", message: "Invalid key", key: "GEMINI_API_KEY" });
    expect(voiceLiveApiKeyRejected({ kind: "other", message: "bad" })).toBeNull();
  });
});

describe("HermesVoiceLiveService", () => {
  it("fetches status through the profile-scoped broker and normalizes the result", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({
      ok: true, selected: "gpt-live", mode: "gpt-live", available: true,
      engines: { "gpt-live": { available: true, auth: "subscription", credentials: { subscription: true, api_key: false } } }
    }));
    const service = new HermesVoiceLiveService({
      endpoint, authentication: { mode: "token", accessToken: "test-token" }, profile: "work", fetcher
    });
    const result = await service.fetchStatus();
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/gateway/api/audio/voice-live/status");
    expect(url.searchParams.get("profile")).toBe("work");
    expect(new Headers(fetcher.mock.calls[0]![1]?.headers).get("Authorization")).toBe("Bearer test-token");
    expect(result.engines["gpt-live"]?.credentials).toEqual({ subscription: true, api_key: false });
  });

  it("posts exact session fields and omits empty optional history/model/voice values", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ok: true, engine: "gemini-live", token: "one-use" }));
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, profile: "default", fetcher });
    const result = await service.createSession("gemini-live", { model: "  ", voice: "", history: [], resumeHandle: "resume-1", noSearch: true });
    const [rawUrl, init] = fetcher.mock.calls[0]!;
    const url = new URL(String(rawUrl));
    expect(url.pathname).toBe("/gateway/api/audio/voice-live/session");
    expect(url.searchParams.get("profile")).toBe("default");
    expect(new Headers(init?.headers).has("Authorization")).toBe(false);
    expect(JSON.parse(String(init?.body))).toEqual({
      engine: "gemini-live", resume_handle: "resume-1", no_search: true
    });
    expect(init?.signal).toBeInstanceOf(AbortSignal);
    expect(result.token).toBe("one-use");
  });

  it("includes history and exact SDP/model/voice when supplied", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ok: true, engine: "gpt-live" }));
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const history = [{ type: "message", role: "user", content: [{ type: "input_text", text: "hello" }] }];
    await service.createSession("gpt-live", { sdp: "offer-sdp", history, model: " realtime ", voice: " alloy " });
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({
      engine: "gpt-live", sdp: "offer-sdp", history, model: "realtime", voice: "alloy"
    });
  });

  it("releases a session once and treats older-gateway 404/405 as unknown", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ detail: "missing" }, 404));
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    expect(await service.releaseSession("grok-live", "release-1")).toEqual({ ok: true, outcome: "unknown" });
    expect(await service.releaseSession("grok-live", "release-1")).toEqual({ ok: true, outcome: "unknown" });
    expect(fetcher).toHaveBeenCalledOnce();
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ engine: "grok-live", release_id: "release-1" });
  });

  it("does not swallow release failures other than legacy 404/405", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ detail: "server error" }, 500));
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.releaseSession("elevenlabs-live", "release-2")).rejects.toBeInstanceOf(HermesApiError);
  });

  it("fetches Gemini models with the include_all query", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ok: true, available: true, models: [{ id: "gemini-live", label: "Gemini", description: "", conversational: true }], default: "gemini-live" }));
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const result = await service.fetchGeminiModels(true);
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/gateway/api/audio/voice-live/gemini/models");
    expect(url.searchParams.get("include_all")).toBe("true");
    expect(result.models[0]?.id).toBe("gemini-live");
  });

  it("applies Android defaults to omitted Gemini model fields", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({
      ok: true, available: true, models: [{ id: "gemini-live" }]
    }));
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.fetchGeminiModels()).resolves.toEqual({
      ok: true, available: true,
      models: [{ id: "gemini-live", label: "", description: "", conversational: true }],
      default: null
    });
  });

  it("rejects unsupported engines before sending a request", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    expect(() => service.createSession("auto" as never)).toThrow(/Unsupported live voice engine/);
    expect(fetcher).not.toHaveBeenCalled();
  });
});
