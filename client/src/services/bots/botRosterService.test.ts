import { describe, expect, it } from "vitest";
import { mobileGatewayMethods, type MobileGatewayMethod } from "../gateway/methods";
import { HermesBotRosterService, type BotRosterGateway } from "./botRosterService";
import type { ProfileInfo } from "@hermes-web/shared/types";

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
  it("adds selected bots to a group and writes the default-profile sync snapshot", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params?: Record<string, unknown> }> = [];
    const gateway: BotRosterGateway = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown> = {}) {
        calls.push({ method, params });
        return {} as T;
      }
    };
    const profiles: ProfileInfo[] = [
      { name: "default", is_default: true, ui_meta: { "hermes-bots-groups": { version: 3, rooms: {}, deleted: { "name:Research": 1 } } } },
      { name: "worker", ui_meta: { "hermes-bots": { title: "Worker" } } }
    ];
    const service = new HermesBotRosterService(() => gateway);
    const result = await service.createGroup(profiles, "Research", ["worker"]);
    expect(result.warnings).toEqual([]);
    expect(calls).toHaveLength(2);
    expect(calls[0]?.method).toBe(mobileGatewayMethods.PROFILES_CONFIGURE);
    expect((calls[0]?.params?.ui_meta as Record<string, Record<string, unknown>>)["hermes-bots"]?.groups).toEqual(["Research"]);
    const snapshot = (calls[1]?.params?.ui_meta as Record<string, unknown>)["hermes-bots-groups"] as {
      version: number; rooms: Record<string, { members: string[] }>; deleted: Record<string, number>
    };
    expect(snapshot.version).toBe(3);
    expect(snapshot.rooms["name:Research"]?.members).toEqual(["worker"]);
    expect(snapshot.deleted).toEqual({});
  });

  it("disbands a group without removing similarly named rooms and writes a tombstone", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params?: Record<string, unknown> }> = [];
    const gateway: BotRosterGateway = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown> = {}) {
        calls.push({ method, params });
        return {} as T;
      }
    };
    const profiles: ProfileInfo[] = [
      { name: "default", is_default: true, ui_meta: { "hermes-bots-groups": {
        version: 3,
        rooms: { "name:Team": { name: "Team" }, "name:Teamwork": { name: "Teamwork" } }
      } } },
      { name: "worker", ui_meta: { "hermes-bots": { groups: ["Team"] } } }
    ];
    const service = new HermesBotRosterService(() => gateway);
    const result = await service.disbandGroup(profiles, "Team");
    expect(result.warnings).toEqual([]);
    expect(calls).toHaveLength(2);
    const snapshot = (calls[1]?.params?.ui_meta as Record<string, unknown>)["hermes-bots-groups"] as {
      rooms: Record<string, unknown>; deleted: Record<string, number>
    };
    expect(snapshot.rooms).toEqual({ "name:Teamwork": { name: "Teamwork" } });
    expect(snapshot.deleted["name:Team"]).toBeTypeOf("number");
  });

});
