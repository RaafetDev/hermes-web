export interface HostedCapabilities {
  supported: boolean;
  driver: boolean;
  max_log_limit: number;
  context_supported: boolean;
}
export interface HostedRoomMember {
  member_id?: string | null;
  profile?: string | null;
  handle?: string | null;
  display_name?: string | null;
  target?: Record<string, unknown> | null;
}
export interface HostedRoom {
  room_id: string;
  name: string;
  latest_seq?: number | null;
  disbanded_at?: number | null;
  authority_gateway_id?: string | null;
  authority_epoch?: number | null;
  revision?: number | null;
  created_at?: number | null;
  updated_at?: number | null;
  idempotent?: boolean | null;
  members: HostedRoomMember[];
}
export interface HostedRoomList {
  rooms: HostedRoom[];
  next_offset?: number | null;
}
export interface HostedMemberActivity {
  member_id: string;
  status: string;
  thread_id?: string | null;
  round_index?: number | null;
  started_at?: number | null;
  tool?: string | null;
  progress_at?: number | null;
}
export interface HostedTask {
  kind: string;
  member_id: string;
  task_id: string;
  execution_generation: number;
  request_id?: string | null;
  approval?: { choices: string[]; command: string; reason: string; description?: string | null } | null;
  run_id?: string | null;
  session_id?: string | null;
}
export interface HostedDriverStatus {
  running: boolean;
  working: boolean;
  blocked: boolean;
  pending_actions: HostedTask[];
  counts: Record<string, number>;
  last_error?: string | null;
  max_rounds?: number | null;
  member_activity?: HostedMemberActivity[] | null;
}
export interface HostedRoomContext {
  purpose: string;
  notes: string;
  routing: string;
  lead_member_id: string;
}
export interface HostedRoomSnapshot {
  room: HostedRoom;
  driver_status?: HostedDriverStatus | null;
  context?: HostedRoomContext | null;
  change_events: boolean;
}
export interface HostedEvent {
  room_id: string;
  seq: number;
  event_id: string;
  kind: string;
  payload: Record<string, unknown>;
  actor: Record<string, unknown>;
  authority_epoch?: number | null;
  created_at?: number | null;
  idempotent?: boolean | null;
}
export interface HostedLogPage {
  events: HostedEvent[];
  cursor: number;
  latest_seq: number;
  has_more: boolean;
  authority?: Record<string, unknown> | null;
}

export interface HostedContextReceipt {
  context: HostedRoomContext;
  event: HostedEvent;
}
