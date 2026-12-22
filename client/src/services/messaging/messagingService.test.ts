import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesMessagingService } from "./messagingService";
import { messagingAppliedLive, messagingOptimisticState, messagingRestartPending, messagingRestartReason, validateMessagingEnvField } from "../../features/integrations/messagingModel";
const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });
describe("HermesMessagingService", () => {
  it("loads profile-scoped platform configuration", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ env_path: "~/.hermes/.env", gateway_start_command: "hermes gateway start", platforms: [], available: [] }));
    const service = new HermesMessagingService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    await service.getPlatforms();
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/messaging/platforms");
    expect(url.searchParams.get("profile")).toBe("work");
  });
  it("configures, tests, installs catalog platforms and restarts gateway", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ ok: true, hot_served: true }))
      .mockResolvedValueOnce(json({ ok: true, state: "connected", message: "Connected" }))
      .mockResolvedValueOnce(json({ ok: true, platforms: ["discord"] }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesMessagingService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.configurePlatform("discord", { enabled: true, env: { DISCORD_TOKEN: "secret" } });
    await service.testPlatform("discord");
    await service.installCatalogPlatform("discord");
    await service.restartGateway();
    expect(fetcher.mock.calls[0]![1]?.method).toBe("PUT");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ enabled: true, env: { DISCORD_TOKEN: "secret" } });
    expect(new URL(String(fetcher.mock.calls[1]![0])).pathname).toBe("/proxy/api/messaging/platforms/discord/test");
    expect(new URL(String(fetcher.mock.calls[2]![0])).pathname).toBe("/proxy/api/messaging/catalog/discord/install");
    expect(JSON.parse(String(fetcher.mock.calls[2]![1]?.body))).toEqual({});
    expect(new URL(String(fetcher.mock.calls[3]![0])).pathname).toBe("/proxy/api/gateway/restart");
  });
  it("starts, polls, applies and cancels Telegram onboarding with profile scope", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ pairing_id: "pair/1", suggested_username: "HermesBot", deep_link: "https://t.me/HermesBot", qr_payload: "https://t.me/HermesBot?start=abc", expires_at: "2030-01-01T00:00:00Z" }))
      .mockResolvedValueOnce(json({ status: "ready", bot_username: "HermesBot", owner_user_id: "12345" }))
      .mockResolvedValueOnce(json({ ok: true, platform: "telegram", needs_restart: true }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesMessagingService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });

    const started = await service.startTelegramOnboarding();
    expect(started.pairing_id).toBe("pair/1");
    expect(fetcher.mock.calls[0]![1]?.method).toBe("POST");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ bot_name: "Hermes Agent" });
    expect(new URL(String(fetcher.mock.calls[1]![0])).pathname).toBe("/proxy/api/messaging/telegram/onboarding/pair%2F1");
    expect((await service.getTelegramOnboardingStatus(started.pairing_id)).status).toBe("ready");

    const applied = await service.applyTelegramOnboarding(started.pairing_id, ["12345", "12345", "67890"]);
    expect(applied.needs_restart).toBe(true);
    expect(fetcher.mock.calls[2]![1]?.method).toBe("POST");
    expect(JSON.parse(String(fetcher.mock.calls[2]![1]?.body))).toEqual({
      allowed_user_ids: ["12345", "67890"],
      profile: "work"
    });

    await service.cancelTelegramOnboarding(started.pairing_id);
    expect(fetcher.mock.calls[3]![1]?.method).toBe("DELETE");
  });
  it("disconnects by clearing credential keys and disabling the platform", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValueOnce(json({ ok: true }));
    const service = new HermesMessagingService({ endpoint, authentication: { mode: "cookie" }, profile: "default", fetcher });
    await service.disconnectPlatform("slack", ["SLACK_BOT_TOKEN", "SLACK_APP_TOKEN", "SLACK_BOT_TOKEN"]);
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ enabled: false, clear_env: ["SLACK_BOT_TOKEN", "SLACK_APP_TOKEN"], profile: "default" });
  });
});
describe("messaging channel rules", () => {
  it("validates Slack token prefixes and member IDs", () => {
    const field = (key: string, prompt = key) => ({ key, prompt, required: false, is_set: false, is_password: true });
    expect(validateMessagingEnvField(field("SLACK_BOT_TOKEN"), "bad")).toContain("xoxb-");
    expect(validateMessagingEnvField(field("SLACK_APP_TOKEN"), "xapp-valid")).toBeNull();
    expect(validateMessagingEnvField(field("SLACK_ALLOWED_USERS"), "U01ABC2DEF3, *")).toBeNull();
    expect(validateMessagingEnvField(field("SLACK_ALLOWED_USERS"), "not-an-id")).toContain("Slack member ID");
  });
  it("uses live apply verdict over legacy hot_served and tracks restart requirement", () => {
    expect(messagingAppliedLive({ ok: true, live: { applied: false }, hot_served: true })).toBe(false);
    expect(messagingOptimisticState(true, true, { ok: true, hot_served: false })).toBe("pending_restart");
    expect([...messagingRestartPending(new Set(), "discord", { ok: true, hot_served: false })]).toEqual(["discord"]);
    expect([...messagingRestartPending(new Set(["discord"]), "discord", { ok: true, hot_served: true })]).toEqual([]);
    expect(messagingRestartReason({ ok: true, live: { applied: false, detail: "gateway busy" } }, "Restart needed")).toContain("gateway busy");
  });
});
