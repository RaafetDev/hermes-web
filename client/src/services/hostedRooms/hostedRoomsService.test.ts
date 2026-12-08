import { describe, expect, it } from "vitest";
import { mobileGatewayMethods, type MobileGatewayMethod } from "../gateway/methods";
import { HermesHostedRoomsService, hostedPollIntervalMs, type HostedRoomsGateway } from "./hostedRoomsService";

describe("HermesHostedRoomsService", () => {
  it("checks protocol v2 capabilities using the exact required method and feature set", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params?: Record<string, unknown> }> = [];
    const gateway: HostedRoomsGateway = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown> = {}) {
        calls.push({ method, params });
        return ({
          protocol_version: 2, driver: true, max_log_limit: 200,
          methods: ["groups.capabilities", "groups.list", "groups.state", "groups.send", "groups.log", "groups.stop", "groups.retry", "groups.approve", "groups.context"],
          features: ["idempotent_send", "monotonic_log", "room_identity"]
        }) as T;
      }
    };
    const service = new HermesHostedRoomsService(() => gateway);
    await expect(service.capabilities("work")).resolves.toEqual({
      supported: true, driver: true, max_log_limit: 200, context_supported: true
    });
    expect(calls).toEqual([{ method: mobileGatewayMethods.GROUPS_CAPABILITIES, params: { profile: "work" } }]);
  });

  it("uses explicit profile and exact snake-case room/log RPC payloads", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params?: Record<string, unknown> }> = [];
    const gateway: HostedRoomsGateway = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown> = {}) {
        calls.push({ method, params });
        if (method === mobileGatewayMethods.GROUPS_LIST) {
          return { rooms: [{ room_id: "r1", name: "Room", members: [] }] } as T;
        }
        if (method === mobileGatewayMethods.GROUPS_STATE) {
          return { room: { room_id: "r1", name: "Room", members: [] }, change_events: false } as T;
        }
        return { events: [], cursor: 12, latest_seq: 12, has_more: false } as T;
      }
    };
    const service = new HermesHostedRoomsService(() => gateway);
    await service.list("work");
    await service.state("work", "r1");
    await service.log("work", "r1", 8, 50);
    expect(calls).toEqual([
      { method: mobileGatewayMethods.GROUPS_LIST, params: { profile: "work", offset: 0 } },
      { method: mobileGatewayMethods.GROUPS_STATE, params: { profile: "work", room_id: "r1" } },
      { method: mobileGatewayMethods.GROUPS_LOG, params: { profile: "work", room_id: "r1", since_seq: 8, limit: 50 } }
    ]);
  });

  it("deduplicates groups.changed broadcasts and supports listener cleanup", () => {
    const service = new HermesHostedRoomsService(() => null);
    const received: string[] = [];
    const unsubscribe = service.subscribe(event => received.push(event.broadcastId ?? "none"));
    const event = { type: "groups.changed", sessionId: null, seq: null, payload: null, raw: {}, roomIds: ["r1"], broadcastId: "broadcast-1" };
    service.handleGatewayEvent(event);
    service.handleGatewayEvent(event);
    unsubscribe();
    service.handleGatewayEvent({ ...event, broadcastId: "broadcast-2" });
    expect(received).toEqual(["broadcast-1"]);
  });


  it("uses exact idempotent send, stop, retry and approval RPC contracts", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params?: Record<string, unknown> }> = [];
    const gateway: HostedRoomsGateway = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown> = {}) {
        calls.push({ method, params });
        if (method === mobileGatewayMethods.GROUPS_SEND) return { accepted: true } as T;
        if (method === mobileGatewayMethods.GROUPS_RETRY) return { retried: true } as T;
        if (method === mobileGatewayMethods.GROUPS_APPROVE) return { approved: true } as T;
        return { cancelled: 1 } as T;
      }
    };
    const service = new HermesHostedRoomsService(() => gateway);
    const task = { kind: "retry", member_id: "m1", task_id: "t1", execution_generation: 4 };
    const approval = { kind: "approval", member_id: "m2", task_id: "t2", execution_generation: 7, request_id: "req", approval: { choices: ["once", "deny"], command: "rm", reason: "review" } };
    await service.send("work", "r1", "evt-1", "hello");
    await service.stop("work", "r1", "cancel-1");
    await service.retry("work", "r1", task);
    await service.approve("work", "r1", approval, "once");
    expect(calls).toEqual([
      { method: mobileGatewayMethods.GROUPS_SEND, params: { profile: "work", room_id: "r1", event_id: "evt-1", payload: { text: "hello" } } },
      { method: mobileGatewayMethods.GROUPS_STOP, params: { profile: "work", room_id: "r1", cancel_id: "cancel-1" } },
      { method: mobileGatewayMethods.GROUPS_RETRY, params: { profile: "work", room_id: "r1", task_id: "t1", member_id: "m1", execution_generation: 4 } },
      { method: mobileGatewayMethods.GROUPS_APPROVE, params: { profile: "work", room_id: "r1", member_id: "m2", task_id: "t2", execution_generation: 7, choice: "once", request_id: "req" } }
    ]);
  });

  it("preserves omitted context routing and validates the context receipt identity", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params?: Record<string, unknown> }> = [];
    const gateway: HostedRoomsGateway = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown> = {}) {
        calls.push({ method, params });
        return { context: { purpose: "p", notes: "n", routing: "everyone", lead_member_id: "" }, event: { room_id: "r1", event_id: "evt-2", kind: "room.context_set" } } as T;
      }
    };
    const service = new HermesHostedRoomsService(() => gateway);
    await service.context("work", "r1", "evt-2", "p", "n");
    expect(calls[0]).toEqual({ method: mobileGatewayMethods.GROUPS_CONTEXT, params: { profile: "work", room_id: "r1", event_id: "evt-2", purpose: "p", notes: "n" } });
    await service.context("work", "r1", "evt-3", "p2", "n2", "lead", "m1").catch(() => undefined);
    expect(calls[1]?.params).toMatchObject({ routing: "lead", lead_member_id: "m1" });
  });

  it("rejects non-accepted sends and invalid approval choices", async () => {
    const gateway: HostedRoomsGateway = {
      async sendRpc<T>() { return { accepted: false } as T; }
    };
    const service = new HermesHostedRoomsService(() => gateway);
    await expect(service.send("work", "r1", "evt", "hello")).rejects.toThrow("Send rejected");
    await expect(service.approve("work", "r1", { kind: "approval", member_id: "m", task_id: "t", execution_generation: 1, request_id: "q", approval: { choices: ["deny"], command: "", reason: "" } }, "once")).rejects.toThrow("not available");
  });

  it("uses Android hosted-room polling backstop intervals", () => {
    expect(hostedPollIntervalMs(true, false)).toBe(15_000);
    expect(hostedPollIntervalMs(false, false)).toBe(2_000);
    expect(hostedPollIntervalMs(true, true)).toBe(2_000);
  });

  it("rejects malformed room responses and missing room IDs", async () => {
    const gateway: HostedRoomsGateway = {
      async sendRpc<T>() { return {} as T; }
    };
    const service = new HermesHostedRoomsService(() => gateway);
    await expect(service.state("default", "r1")).rejects.toThrow("Malformed hosted-room state");
    await expect(service.log("default", "", 0, 10)).rejects.toThrow("Hosted room ID is required");
  });
});
