import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesVoiceLiveService } from "./voiceLiveService";
import { HermesVoiceLiveGrantCache } from "./voiceLiveGrantCache";

const endpoint = ServerEndpoint.parse("https://dashboard.test/");
const response = (engine: string, token: string) => new Response(JSON.stringify({ ok: true, engine, token }), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesVoiceLiveGrantCache", () => {
  it("prewarms supported engines once for matching history and consumes the grant once", async () => {
    let now = 10_000;
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response("gemini-live", "grant-1"))
      .mockResolvedValueOnce(response("gemini-live", "grant-2"));
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const cache = new HermesVoiceLiveGrantCache(service, () => now);
    const history = [{ type: "message", role: "user", content: [{ type: "input_text", text: "hello" }] }];
    const first = cache.prewarm("gemini-live", history);
    const same = cache.prewarm("gemini-live", history);
    expect(same).toBe(first);
    expect(await cache.take("gemini-live", history)).toMatchObject({ token: "grant-1" });
    expect(await cache.take("gemini-live", history)).toMatchObject({ token: "grant-2" });
    expect(fetcher).toHaveBeenCalledTimes(2);
    now += 1;
  });

  it("does not prewarm GPT-Live because session creation starts vendor billing", () => {
    const fetcher = vi.fn<typeof fetch>();
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const cache = new HermesVoiceLiveGrantCache(service);
    expect(cache.prewarm("gpt-live")).toBeNull();
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("mints a fresh grant when cached history differs or the grant expires", async () => {
    let now = 100;
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response("grok-live", "stale-history"))
      .mockResolvedValueOnce(response("grok-live", "fresh-history"))
      .mockResolvedValueOnce(response("grok-live", "expired"))
      .mockResolvedValueOnce(response("grok-live", "after-expiry"));
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const cache = new HermesVoiceLiveGrantCache(service, () => now);
    const one = [{ type: "message", role: "user", content: [{ type: "input_text", text: "one" }] }];
    const two = [{ type: "message", role: "user", content: [{ type: "input_text", text: "two" }] }];
    cache.prewarm("grok-live", one);
    await expect(cache.take("grok-live", two)).resolves.toMatchObject({ token: "fresh-history" });
    cache.prewarm("grok-live", one);
    now += 240_000;
    await expect(cache.take("grok-live", one)).resolves.toMatchObject({ token: "after-expiry" });
    expect(fetcher).toHaveBeenCalledTimes(4);
  });

  it("clears grants when the active profile or voice configuration changes", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(response("elevenlabs-live", "discarded"))
      .mockResolvedValueOnce(response("elevenlabs-live", "fresh"));
    const service = new HermesVoiceLiveService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    const cache = new HermesVoiceLiveGrantCache(service);
    cache.prewarm("elevenlabs-live");
    cache.clear();
    expect(fetcher).toHaveBeenCalledOnce();
    expect(await cache.take("elevenlabs-live")).toMatchObject({ token: "fresh" });
    expect(fetcher).toHaveBeenCalledTimes(2);
  });
});
