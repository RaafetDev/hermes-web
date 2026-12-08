import { mobileGatewayMethods, type MobileGatewayMethod } from "../gateway/methods";
import type { HostedCapabilities, HostedContextReceipt, HostedLogPage, HostedRoomList, HostedRoomSnapshot, HostedTask } from "@hermes-web/shared/types";
import type { ParsedGatewayEvent } from "../gateway/eventParser";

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
  private readonly eventListeners = new Set<(event: ParsedGatewayEvent) => void>();
  private readonly seenBroadcastIds = new Set<string>();

  constructor(private readonly gatewayProvider: () => HostedRoomsGateway | null) {}

  subscribe(listener: (event: ParsedGatewayEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  handleGatewayEvent(event: ParsedGatewayEvent): void {
    if (event.type !== "groups.changed") return;
    const id = event.broadcastId;
    if (id) {
      if (this.seenBroadcastIds.has(id)) return;
      this.seenBroadcastIds.add(id);
      if (this.seenBroadcastIds.size > 64) {
        const oldest = this.seenBroadcastIds.values().next().value;
        if (oldest) this.seenBroadcastIds.delete(oldest);
      }
    }
    for (const listener of this.eventListeners) listener(event);
  }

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

  async context(profile: string, roomId: string, eventId: string, purpose: string, notes: string, routing?: "everyone" | "lead", leadMemberId?: string): Promise<HostedContextReceipt> {
    if (!roomId.trim() || !eventId.trim()) throw new TypeError("Hosted room and context event IDs are required.");
    if (routing !== undefined && routing !== "everyone" && routing !== "lead") throw new TypeError("Invalid hosted room routing.");
    if (routing === "lead" && !leadMemberId?.trim()) throw new TypeError("A lead member is required for lead routing.");
    if (routing !== "lead" && leadMemberId !== undefined && leadMemberId !== "") throw new TypeError("Lead member is only valid with lead routing.");
    const params: Record<string, unknown> = { profile, room_id: roomId, event_id: eventId, purpose, notes };
    if (routing !== undefined) params.routing = routing;
    if (leadMemberId !== undefined) params.lead_member_id = leadMemberId;
    const result = await this.rpc<unknown>(mobileGatewayMethods.GROUPS_CONTEXT, params);
    if (!record(result) || !record(result.context) || !record(result.event) || result.event.room_id !== roomId || result.event.event_id !== eventId || result.event.kind !== "room.context_set") {
      throw new Error("Hosted room context receipt identity mismatch.");
    }
    return result as unknown as HostedContextReceipt;
  }

  async send(profile: string, roomId: string, eventId: string, text: string): Promise<void> {
    if (!roomId.trim() || !eventId.trim() || !text.trim()) throw new TypeError("Hosted room, event ID and message text are required.");
    const result = await this.rpc<unknown>(mobileGatewayMethods.GROUPS_SEND, { profile, room_id: roomId, event_id: eventId, payload: { text } });
    if (!record(result) || result.accepted !== true) throw new Error("Send rejected by hosted room.");
  }

  async stop(profile: string, roomId: string, cancelId: string): Promise<void> {
    if (!roomId.trim() || !cancelId.trim()) throw new TypeError("Hosted room and cancellation IDs are required.");
    await this.rpc(mobileGatewayMethods.GROUPS_STOP, { profile, room_id: roomId, cancel_id: cancelId });
  }

  async retry(profile: string, roomId: string, task: HostedTask): Promise<void> {
    if (!roomId.trim() || task.kind !== "retry" || !task.task_id.trim()) throw new TypeError("Hosted retry action is invalid.");
    const params: Record<string, unknown> = { profile, room_id: roomId, task_id: task.task_id };
    if (task.member_id) params.member_id = task.member_id;
    if (Number.isInteger(task.execution_generation)) params.execution_generation = task.execution_generation;
    const result = await this.rpc<unknown>(mobileGatewayMethods.GROUPS_RETRY, params);
    if (!record(result) || result.retried !== true) throw new Error("Retry rejected by hosted room.");
  }

  async approve(profile: string, roomId: string, task: HostedTask, choice: "once" | "deny"): Promise<void> {
    if (!roomId.trim() || task.kind !== "approval" || !task.task_id.trim() || !task.member_id.trim() || !task.request_id?.trim()) throw new TypeError("Hosted approval identity is incomplete.");
    if (!task.approval?.choices.includes(choice)) throw new TypeError("Approval choice is not available for this task.");
    const result = await this.rpc<unknown>(mobileGatewayMethods.GROUPS_APPROVE, {
      profile, room_id: roomId, member_id: task.member_id, task_id: task.task_id,
      execution_generation: task.execution_generation, choice, request_id: task.request_id
    });
    if (!record(result) || result.approved !== true) throw new Error("Approval rejected by hosted room.");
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

/** Mirrors HostedRoomPolling.kt: event-capable gateways get a 15s backstop; otherwise retry/read every 2s. */
export function hostedPollIntervalMs(backendPushes: boolean, lastReadFailed: boolean): number {
  return backendPushes && !lastReadFailed ? 15_000 : 2_000;
}
