import type { LenientNullableBoolean } from "./serialization.js";

export interface SessionListResponse {
  sessions: SessionInfo[];
  total?: number;
  limit?: number;
  offset?: number;
  storage?: Record<string, string>;
}

export interface SessionInfo {
  id: string;
  title?: string | null;
  created_at?: string | null;
  message_count?: number | null;
  status?: string | null;
  preview?: string | null;
  started_at?: number | null;
  source?: string | null;
  parent_session_id?: string | null;
  display_name?: string | null;
  model?: string | null;
  terminal_backend?: string | null;
  cwd?: string | null;
  git_repo_root?: string | null;
  last_active?: number | null;
  last_activity_at?: number | null;
  last_activity_description?: string | null;
  last_read_at?: number | null;
  unread?: LenientNullableBoolean;
  _lineage_root_id?: string | null;
  _reset_from?: string | null;
  _branched_from?: string | null;
  pinned?: LenientNullableBoolean;
  hidden?: LenientNullableBoolean;
  archived?: LenientNullableBoolean;
}

export interface SessionStatsResponse {
  total: number;
  messages: number;
}

export interface SessionSearchResponse {
  results: SessionSearchResult[];
  has_more?: boolean | null;
  next_offset?: number | null;
}

export interface SessionSearchResult {
  session_id: string;
  snippet?: string | null;
  role?: string | null;
  source?: string | null;
  model?: string | null;
  session_started?: number | null;
  title?: string | null;
  last_active?: number | null;
  message_count?: number | null;
  archived?: boolean | null;
  lineage_root?: string | null;
}

export interface SessionDetailResponse {
  session_id?: string | null;
  session_key?: string | null;
  input_tokens?: number | null;
  output_tokens?: number | null;
  cache_read_tokens?: number | null;
  cache_write_tokens?: number | null;
  reasoning_tokens?: number | null;
  message_count?: number | null;
  billing_provider?: string | null;
  estimated_cost_usd?: number | null;
  actual_cost_usd?: number | null;
}

export interface SessionMessagesResponse {
  messages: SessionMessage[];
  offset?: number | null;
  total?: number | null;
  pagination?: PaginationInfo | null;
}

export interface PaginationInfo {
  limit?: number | null;
  offset?: number | null;
  order?: string | null;
  returned?: number | null;
}

export interface SessionMessage {
  id?: number | null;
  role?: string | null;
  content?: unknown;
  timestamp?: unknown;
  type?: string | null;
  reasoning?: unknown;
  reasoning_text?: unknown;
  tool_call_id?: string | null;
  display_content?: unknown;
  display_kind?: string | null;
  display_metadata?: unknown;
  token_count?: unknown;
  display_commentary?: unknown;
  display_reasoning?: unknown;
}

export interface SessionTimelineResponse {
  session_id?: string | null;
  profile?: string | null;
  entries: SessionTimelineEntry[];
  pagination?: SessionTimelinePagination;
}

export interface SessionTimelineEntry {
  row_id: number;
  preview: string;
  timestamp?: unknown;
}

export interface SessionTimelinePagination {
  limit?: number | null;
  after_row_id?: number | null;
  returned?: number | null;
  total?: number | null;
  has_more?: boolean;
  next_cursor?: number | null;
}

export interface SessionMessagesAroundResponse {
  session_id?: string | null;
  profile?: string | null;
  messages: SessionMessage[];
  pagination?: SessionMessagesAroundPagination;
}

export interface SessionMessagesAroundPagination {
  row_id?: number | null;
  limit?: number | null;
  returned?: number | null;
  order?: string | null;
  offset?: number;
  total?: number | null;
  has_older?: boolean;
  has_newer?: boolean;
}

export interface SessionMutationSnapshot {
  session_id?: string;
  exists: boolean;
  runtime_revision?: unknown;
  runtime_generation?: unknown;
}

export interface SessionRenameRequest {
  title?: string | null;
  pinned?: boolean | null;
  hidden?: boolean | null;
  archived?: boolean | null;
  unread?: boolean | null;
  request_id?: string;
  expected_revision?: number;
  expected_generation?: number;
  profile?: string | null;
}

export interface EmptySessionsCountResponse { count: number; }
export interface EmptySessionsDeleteResponse { ok: boolean; deleted: number; }
export interface LatestDescendantResponse {
  requested_session_id?: string | null;
  session_id?: string | null;
  path?: string[];
  changed?: boolean;
}

export interface ActiveSessionsResponse { sessions: ActiveSessionItem[]; }
export interface ActiveSessionItem {
  id?: string | null;
  session_key?: string | null;
  status?: string | null;
  last_active?: number | null;
  title?: string | null;
  source?: string | null;
}

export type SessionLiveStatus = "WORKING" | "WAITING" | "WAITING_APPROVAL" | "WAITING_CLARIFY" | "DONE" | "FAILED";

export interface MessageReaction {
  emoji: string;
  author: string;
}

export interface SessionTreeItem {
  session: SessionInfo;
  depth: number;
  branchStem: string | null;
  isFork: boolean;
  forkDepth: number;
  displayTitle: string;
}

export interface PruneRequest {
  older_than_days: number;
  include_archived: boolean;
  dry_run?: boolean;
  profile?: string | null;
}

export interface PruneCandidate {
  id: string;
  title?: string | null;
  source?: string | null;
}

export interface PruneResponse {
  ok: boolean;
  removed: number;
  matched: number;
  skipped_open: number;
  sessions: PruneCandidate[];
}
