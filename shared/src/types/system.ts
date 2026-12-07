export interface SystemStatsResponse {
  os?: string | null;
  os_release?: string | null;
  os_version?: string | null;
  platform?: string | null;
  arch?: string | null;
  hostname?: string | null;
  python_version?: string | null;
  python_impl?: string | null;
  hermes_version?: string | null;
  cpu_count?: number | null;
  cpu_percent?: number | null;
  psutil?: boolean | null;
  load_avg?: number[] | null;
  uptime_seconds?: number | null;
  memory?: { total?: number | null; available?: number | null; used?: number | null; percent?: number | null } | null;
  disk?: { total?: number | null; used?: number | null; free?: number | null; percent?: number | null } | null;
  process?: { pid?: number | null; rss?: number | null; create_time?: number | null; num_threads?: number | null } | null;
}

export interface SystemStatusResponse {
  version?: string | null;
  gateway_running?: boolean | null;
  active_sessions?: number | null;
  auth_required?: boolean | null;
  gateway_platforms?: Record<string, { state?: string | null; error_code?: string | null } | null> | null;
  gatewaySharedWith?: string[] | null;
  memory?: {
    pressure?: string | null;
    gateway_rss_mb?: number | null;
    system_total_mb?: number | null;
    system_available_mb?: number | null;
    swap_used_mb?: number | null;
    sampled_at?: string | null;
    last_boot_unclean?: boolean | null;
    last_boot_suspected_oom?: boolean | null;
    boot_id?: string | null;
  } | null;
  disk?: { pressure?: string | null; total_mb?: number | null; free_mb?: number | null; used_percent?: number | null } | null;
  gateway_pid?: number | null;
}

export interface PortalResponse {
  logged_in?: boolean | null;
  portal_url?: string | null;
  inference_url?: string | null;
  provider?: string | null;
  subscription_url?: string | null;
  features?: Array<{ label?: string | null; state?: string | null }> | null;
}

export interface CuratorResponse {
  enabled?: boolean | null;
  paused?: boolean | null;
  interval_hours?: number | null;
  last_run_at?: string | null;
  min_idle_hours?: number | null;
  stale_after_days?: number | null;
  archive_after_days?: number | null;
}

export interface SystemActionResponse {
  archive?: string | null;
  ok?: boolean;
  name?: string | null;
  message?: string | null;
}

export interface ActionStatusResponse {
  exit_code?: number | null;
  lines?: string[] | null;
  name?: string | null;
  pid?: number | null;
  running?: boolean | null;
}

export interface CredentialPoolEntry {
  index?: number | null;
  label?: string | null;
  token_preview?: string | null;
  auth_type?: string | null;
  last_status?: string | null;
}
export interface CredentialPoolProvider {
  provider?: string | null;
  entries?: CredentialPoolEntry[] | null;
}
export interface CredentialPoolResponse {
  providers?: CredentialPoolProvider[] | null;
}
export interface CheckpointSession {
  session?: string | null;
  files?: number | null;
  bytes?: number | null;
}
export interface CheckpointsResponse {
  sessions?: CheckpointSession[] | null;
  total_bytes?: number | null;
}
export interface HookEntry {
  event?: string | null;
  matcher?: string | null;
  command?: string | null;
  timeout?: number | null;
  allowed?: boolean | null;
  approved_at?: string | null;
  executable?: boolean | null;
}
export interface HookResponse {
  hooks?: HookEntry[] | null;
  valid_events?: string[] | null;
}

export interface UpdateCheckResponse {
  install_method?: string | null;
  current_version?: string | null;
  behind?: number | null;
  update_available?: boolean | null;
  can_apply?: boolean | null;
  update_command?: string | null;
  message?: string | null;
}
export interface GatewayMigrationService {
  kind?: string | null;
  system?: boolean | null;
}
export interface GatewayMigrationProfile {
  profile?: string | null;
  home?: string | null;
  pid?: number | null;
  service?: GatewayMigrationService | null;
  services?: GatewayMigrationService[];
  run_as_user?: string | null;
  uid?: number | null;
  runtime_home?: string | null;
}
export interface GatewayMigrationPlan {
  default_home?: string | null;
  profiles: GatewayMigrationProfile[];
  multiplex_flag_on: boolean;
  live_served?: string[] | null;
  already_multiplexed: boolean;
  interrupted: boolean;
  blockers: string[];
  notices: string[];
  eligible: boolean;
  command?: string | null;
}
export interface GatewayMigrationStartResponse {
  ok: boolean;
  pid?: number | null;
  name?: string | null;
}
export interface UpdateReceiptFollowup {
  step?: string | null;
  reason?: string | null;
}
export interface UpdateReceiptVersion {
  sha?: string | null;
  version?: string | null;
}
export interface UpdateReceiptStep {
  name?: string | null;
  ok?: boolean | null;
  detail?: string | null;
  at?: string | null;
}
export interface UpdateReceipt {
  schema?: number | null;
  startedAt?: string | null;
  finishedAt?: string | null;
  argv?: string[] | null;
  pid?: number | null;
  outcome?: string | null;
  preUpdate?: UpdateReceiptVersion | null;
  postUpdate?: UpdateReceiptVersion | null;
  steps?: UpdateReceiptStep[] | null;
  skips?: string[] | null;
  gatewayRestart?: { at?: string | null; ok?: boolean | null } | null;
  fleet?: Array<{ profile?: string | null; pid?: number | null; codeSha?: string | null; state?: string | null }> | null;
  followups?: UpdateReceiptFollowup[] | null;
  userAction?: Record<string, unknown> | null;
}
export interface UpdateReceiptSummary {
  outcome?: string | null;
  preSha?: string | null;
  postSha?: string | null;
  postVersion?: string | null;
  fleetStates?: string[] | null;
  followups?: UpdateReceiptFollowup[] | null;
  userAction?: Record<string, unknown> | null;
}
export interface UpdateReceiptResponse {
  receipt?: UpdateReceipt | null;
  summary?: UpdateReceiptSummary | null;
}

export interface DoctorResponse {
  ok: boolean;
  pid?: number | null;
  name?: string | null;
}

export interface DebugShareResponse {
  ok?: boolean | null;
  urls?: Record<string, string> | null;
  failures?: string[] | null;
  redacted?: boolean | null;
  auto_delete_seconds?: number | null;
}
