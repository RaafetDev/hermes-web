import { describe, expect, it, vi } from "vitest";
import { mobileGatewayMethods, type MobileGatewayMethod } from "../gateway/methods";
import { HermesHostedRoomsService, type HostedRoomsGateway } from "./hostedRoomsService";

describe("HermesHostedRoomsService", () => {
  it("checks protocol v2 capabilities using the exact required method and feature set", async () => {
    const gateway: HostedRoomsGateway = {
      sendRpc: vi.fn(async <T>(method: MobileGatewayMethod, params?: Record<string, unknown>) => ({
        protocol_version: 2, driver: true, max_log_limit: 200,
        methods: ["groups.capabilities", "groups.list", "groups.state", "groups.send", "groups.log", "groups.stop", "groups.retry", "groups.approve", "groups.context"],
        features: ["idempotent_send", "monotonic_log", "room_identity"]
      }) as T)
    };
    const service = new HermesHostedRoomsService(() => gateway);
    await expect(service.capabilities("work")).resolves.toEqual({
      supported: true, driver: true, max_log_limit: 200, context_supported: true
    });
    expect(gateway.sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.GROUPS_CAPABILITIES, { profile: "work" });
  });

  it("uses explicit profile and exact snake-case room/log RPC payloads", async () => {
    const sendRpc = vi.fn(async <T>(method: MobileGatewayMethod, params?: Record<string, unknown>) => {
      if (method === mobileGatewayMethods.GROUPS_LIST) return { rooms: [{ room_id: "r1", name: "Room", members: [] }] } as T;
      if (method === mobileGatewayMethods.GROUPS_STATE) return { room: { room_id: "r1", name: "Room", members: [] }, change_events: false } as T;
      return { events: [], cursor: 12, latest_seq: 12, has_more: false } as T;
    });
    const service = new HermesHostedRoomsService(() => ({ sendRpc }));
    await service.list("work");
    await service.state("work", "r1");
    await service.log("work", "r1", 8, 50);
    expect(sendRpc.mock.calls).toEqual([
      [mobileGatewayMethods.GROUPS_LIST, { profile: "work", offset: 0 }],
      [mobileGatewayMethods.GROUPS_STATE, { profile: "work", room_id: "r1" }],
      [mobileGatewayMethods.GROUPS_LOG, { profile: "work", room_id: "r1", since_seq: 8, limit: 50 }]
    ]);
  });

  it("rejects malformed room responses and missing room IDs", async () => {
    const sendRpc = vi.fn(async <T>() => ({}) as T);
    const service = new HermesHostedRoomsService(() => ({ sendRpc }));
    await expect(service.state("default", "r1")).rejects.toThrow("Malformed hosted-room state");
    await expect(service.log("default", "", 0, 10)).rejects.toThrow("Hosted room ID is required");
  });
});
