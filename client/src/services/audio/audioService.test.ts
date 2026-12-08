import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesAudioService } from "./audioService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesAudioService", () => {
  it("posts the audio data URL to the profile-scoped transcription endpoint", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({
      ok: true, transcript: "Turn left at the next street.", provider: "whisper"
    }));
    const service = new HermesAudioService({
      endpoint, authentication: { mode: "token", accessToken: "test-token" }, profile: "work", fetcher
    });
    const dataUrl = "data:audio/webm;base64,AAECAw==";
    const result = await service.transcribeAudio(dataUrl, "audio/webm");
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/audio/transcribe");
    expect(url.searchParams.get("profile")).toBe("work");
    const headers = new Headers(fetcher.mock.calls[0]![1]?.headers);
    expect(headers.get("Authorization")).toBe("Bearer test-token");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({
      data_url: dataUrl, mime_type: "audio/webm"
    });
    expect(result).toEqual({ ok: true, transcript: "Turn left at the next street.", provider: "whisper" });
  });

  it("rejects invalid MIME types, non-data URLs and recordings over the server limit", async () => {
    const service = new HermesAudioService({ endpoint, authentication: { mode: "cookie" }, fetcher: vi.fn<typeof fetch>() });
    expect(() => service.transcribeAudio("not-a-data-url", "audio/webm")).toThrow(/base64 data URL/);
    expect(() => service.transcribeAudio("data:text/plain;base64,AA==", "text/plain")).toThrow(/audio MIME/);
    const tooLarge = "data:audio/webm;base64," + "A".repeat(Math.ceil((25 * 1024 * 1024 + 1) * 4 / 3));
    expect(() => service.transcribeAudio(tooLarge, "audio/webm")).toThrow(/25 MiB/);
  });
});
