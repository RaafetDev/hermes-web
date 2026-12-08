import { describe, expect, it } from "vitest";
import { mobileGatewayMethods, type MobileGatewayMethod } from "../gateway/methods";
import { HermesBotRosterService, type BotRosterGateway } from "./botRosterService";

describe("HermesBotRosterService", () => {
  it("writes bot title, description and avatar using profiles.configure", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params?: Record<string, unknown> }> = [];
    const gateway: BotRosterGateway = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown> = {}) {
        calls.push({ method, params });
        return {} as T;
      }
    };
    const service = new HermesBotRosterService(() => gateway);
    await service.configureBot("researcher", {
      title: "Researcher",
      description: "Finds and verifies information",
      avatar: { shape: "hexagon", color: "#2563EB" }
    }, "# Researcher\nYou are a persistent agent.");
    expect(calls).toEqual([{
      method: mobileGatewayMethods.PROFILES_CONFIGURE,
      params: {
        name: "researcher",
        ui_meta: { "hermes-bots": {
          title: "Researcher",
          description: "Finds and verifies information",
          avatar: { shape: "hexagon", color: "#2563EB" }
        } },
        soul: "# Researcher\nYou are a persistent agent."
      }
    }]);
  });

  it("omits empty optional metadata and rejects missing names", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params?: Record<string, unknown> }> = [];
    const gateway: BotRosterGateway = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown> = {}) {
        calls.push({ method, params });
        return {} as T;
      }
    };
    const service = new HermesBotRosterService(() => gateway);
    await expect(service.configureBot("worker", {})).resolves.toBeDefined();
    expect(calls[0]?.params).toEqual({ name: "worker", ui_meta: { "hermes-bots": {} } });
    expect(() => service.configureBot(" ", {})).toThrow("Bot profile name is required");
  });
});
