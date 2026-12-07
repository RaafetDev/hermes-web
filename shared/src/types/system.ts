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
