import { mobileGatewayMethods, type MobileGatewayMethod } from "../gateway/methods";
import type { HostedCapabilities, HostedLogPage, HostedRoomList, HostedRoomSnapshot } from "@hermes-web/shared/types";

export interface HostedRoomsGateway {
  sendRpc<T = unknown>(method: MobileGatewayMethod, params?: Record<string, unknown>): Promise<T>;
}
export interface HostedRoomsServiceOptions {
  gateway: () => HostedRoomsGateway | null;
}
function record(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function array<T>(value: unknown): T[] {
  return Array.isArray(value) ? value as T[] : [];
}

/** Read-only hosted-room protocol slice from HostedRoomsSource.kt at the pinned Android baseline. */
export class HermesHostedRoomsService {
  constructor(private readonly gatewayProvider: () => HostedRoomsGateway | null) {}

  private get gateway(): HostedRoomsGateway {
    const gateway = this.gatewayProvider();
    if (!gateway) throw new Error("Gateway connection is not ready.");
    return gateway;
  }

  private rpc<T>(method: MobileGatewayMethod, params: Record<string, unknown>): Promise<T> {
    return this.gateway.sendRpc<T>(method, params);
  }

  async capabilities(profile: string): Promise<HostedCapabilities> {
    const wire = await this.rpc<unknown>(mobileGatewayMethods.GROUPS_CAPABILITIES, { profile });
    if (!record(wire)) throw new Error("Malformed hosted-room capabilities response.");
    const methods = array<string>(wire.methods);
    const features = array<string>(wire.features);
    const requiredMethods = [
      "groups.capabilities", "groups.list", "groups.state", "groups.send",
      "groups.log", "groups.stop", "groups.retry", "groups.approve"
    ];
    const requiredFeatures = ["idempotent_send", "monotonic_log", "room_identity"];
    const maxLogLimit = Number(wire.max_log_limit ?? 0);
    return {
      supported: wire.protocol_version === 2 &&
        requiredMethods.every(method => methods.includes(method)) &&
        requiredFeatures.every(feature => features.includes(feature)) &&
        Number.isFinite(maxLogLimit) && maxLogLimit > 0,
      driver: wire.driver === true,
      max_log_limit: Number.isFinite(maxLogLimit) ? Math.max(0, Math.floor(maxLogLimit)) : 0,
      context_supported: methods.includes("groups.context")
    };
  }

  async list(profile: string, offset = 0): Promise<HostedRoomList> {
    const result = await this.rpc<unknown>(mobileGatewayMethods.GROUPS_LIST, { profile, offset });
    if (!record(result)) throw new Error("Malformed hosted-room list response.");
    return { rooms: array(result.rooms), next_offset: typeof result.next_offset === "number" ? result.next_offset : null };
  }

  async state(profile: string, roomId: string): Promise<HostedRoomSnapshot> {
    if (!roomId.trim()) throw new TypeError("Hosted room ID is required.");
    const result = await this.rpc<unknown>(mobileGatewayMethods.GROUPS_STATE, { profile, room_id: roomId });
    if (!record(result) || !record(result.room)) throw new Error("Malformed hosted-room state response.");
    return result as unknown as HostedRoomSnapshot;
  }

  async log(profile: string, roomId: string, sinceSeq = 0, limit = 100): Promise<HostedLogPage> {
    if (!roomId.trim()) throw new TypeError("Hosted room ID is required.");
    const safeLimit = Math.max(1, Math.floor(limit));
    const result = await this.rpc<unknown>(mobileGatewayMethods.GROUPS_LOG, {
      profile, room_id: roomId, since_seq: Math.max(0, sinceSeq), limit: safeLimit
    });
    if (!record(result)) throw new Error("Malformed hosted-room log response.");
    return {
      events: array(result.events),
      cursor: Number(result.cursor ?? 0),
      latest_seq: Number(result.latest_seq ?? 0),
      has_more: result.has_more === true,
      authority: record(result.authority) ? result.authority : null
    };
  }
}
