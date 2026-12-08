import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { audioTranscriptionTimeoutMs, HermesAudioService } from "./audioService";
const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
describe("HermesAudioService", () => {
  it("posts desktop-compatible data URL and MIME fields with profile scope", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ok: true, transcript: "  hello Hermes  ", provider: "local" }));
    const service = new HermesAudioService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await expect(service.transcribe("data:audio/mp4;base64,AA==", "audio/mp4")).resolves.toBe("hello Hermes");
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/audio/transcribe");
    expect(url.searchParams.get("profile")).toBe("work");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ data_url: "data:audio/mp4;base64,AA==", mime_type: "audio/mp4" });
  });
  it("retries exactly once for connection-never-established fetch failures", async () => {
    const fetcher = vi.fn<typeof fetch>().mockRejectedValueOnce(new TypeError("network unavailable")).mockResolvedValueOnce(json({ ok: true, transcript: "retry ok" }));
    const service = new HermesAudioService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.transcribe("data:audio/webm;base64,AA==", "audio/webm")).resolves.toBe("retry ok");
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
  it("does not retry HTTP failures or malformed audio payloads", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(new Response("server error", { status: 503 }));
    const service = new HermesAudioService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.transcribe("data:audio/mp4;base64,AA==", "audio/mp4")).rejects.toThrow();
    expect(fetcher).toHaveBeenCalledTimes(1);
    await expect(service.transcribe("not-data-url", "audio/mp4")).rejects.toThrow("base64 data URL");
    expect(fetcher).toHaveBeenCalledTimes(1);
  });
  it("scales timeout with payload size and clamps to Android bounds", () => {
    expect(audioTranscriptionTimeoutMs("x")).toBe(180_000);
    expect(audioTranscriptionTimeoutMs("x".repeat(2_000_000))).toBe(200_000);
    expect(audioTranscriptionTimeoutMs("x".repeat(9_000_000))).toBe(600_000);
  });
});
