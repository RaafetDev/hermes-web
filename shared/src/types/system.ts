export interface SystemMemoryStats { total: number | null; available: number | null; used: number | null; percent: number | null }
export interface SystemDiskStats { total: number | null; used: number | null; free: number | null; percent: number | null }
export interface SystemProcessStats { pid: number | null; rss: number | null; create_time: number | null; num_threads: number | null }
export interface SystemStatsResponse {
  os: string | null; os_release: string | null; os_version: string | null; platform: string | null;
  arch: string | null; hostname: string | null; python_version: string | null; python_impl: string | null;
  hermes_version: string | null; cpu_count: number | null; cpu_percent: number | null; psutil: boolean | null;
  load_avg: number[] | null; uptime_seconds: number | null; memory: SystemMemoryStats | null;
  disk: SystemDiskStats | null; process: SystemProcessStats | null;
}
export interface SystemPlatformStatus { state: string | null; error_code: string | null }
export interface SystemMemoryPressure {
  pressure: string | null; gateway_rss_mb: number | null; system_total_mb: number | null;
  system_available_mb: number | null; swap_used_mb: number | null; sampled_at: string | null;
  last_boot_unclean: boolean | null; last_boot_suspected_oom: boolean | null; boot_id: string | null;
}
export interface SystemDiskPressure { pressure: string | null; total_mb: number | null; free_mb: number | null; used_percent: number | null }
export interface SystemStatusResponse {
  version: string | null; gateway_running: boolean | null; active_sessions: number | null; auth_required: boolean | null;
  gateway_platforms: Record<string, SystemPlatformStatus | null> | null; gateway_shared_with: string[] | null;
  memory: SystemMemoryPressure | null; disk: SystemDiskPressure | null; gateway_pid: number | null;
}
export interface SystemUpdateCheckResponse {
  install_method: string | null; current_version: string | null; behind: number | null;
  update_available: boolean | null; can_apply: boolean | null; update_command: string | null; message: string | null;
}
type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => typeof v === "object" && v !== null && !Array.isArray(v) ? v as Rec : {};
const str = (v: unknown): string | null => typeof v === "string" ? v : null;
const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const bool = (v: unknown): boolean | null => typeof v === "boolean" ? v : null;
const nums = (v: unknown): number[] | null => {
  if (v == null) return null;
  if (!Array.isArray(v) || !v.every((x): x is number => typeof x === "number" && Number.isFinite(x))) {
    throw new TypeError("Expected load_avg to be an array of finite numbers");
  }
  return v;
};

export function normalizeSystemStats(value: unknown): SystemStatsResponse {
  const r=rec(value), m=r.memory == null ? null : rec(r.memory), d=r.disk == null ? null : rec(r.disk), p=r.process == null ? null : rec(r.process);
  return {
    os:str(r.os), os_release:str(r.os_release), os_version:str(r.os_version), platform:str(r.platform), arch:str(r.arch),
    hostname:str(r.hostname), python_version:str(r.python_version), python_impl:str(r.python_impl), hermes_version:str(r.hermes_version),
    cpu_count:num(r.cpu_count), cpu_percent:num(r.cpu_percent), psutil:bool(r.psutil), load_avg:nums(r.load_avg), uptime_seconds:num(r.uptime_seconds),
    memory:m?{total:num(m.total),available:num(m.available),used:num(m.used),percent:num(m.percent)}:null,
    disk:d?{total:num(d.total),used:num(d.used),free:num(d.free),percent:num(d.percent)}:null,
    process:p?{pid:num(p.pid),rss:num(p.rss),create_time:num(p.create_time),num_threads:num(p.num_threads)}:null
  };
}
export function normalizeSystemStatus(value: unknown): SystemStatusResponse {
  const r=rec(value), platforms=r.gateway_platforms == null ? null : rec(r.gateway_platforms), m=r.memory == null ? null : rec(r.memory), d=r.disk == null ? null : rec(r.disk);
  return {
    version:str(r.version), gateway_running:bool(r.gateway_running), active_sessions:num(r.active_sessions), auth_required:bool(r.auth_required),
    gateway_platforms:platforms?Object.fromEntries(Object.entries(platforms).map(([k,v])=>{const p=rec(v);return [k,v==null?null:{state:str(p.state),error_code:str(p.error_code)}]})):null,
    gateway_shared_with:Array.isArray(r.gateway_shared_with)?r.gateway_shared_with.filter((x):x is string=>typeof x==="string"):null,
    memory:m?{pressure:str(m.pressure),gateway_rss_mb:num(m.gateway_rss_mb),system_total_mb:num(m.system_total_mb),system_available_mb:num(m.system_available_mb),swap_used_mb:num(m.swap_used_mb),sampled_at:str(m.sampled_at),last_boot_unclean:bool(m.last_boot_unclean),last_boot_suspected_oom:bool(m.last_boot_suspected_oom),boot_id:str(m.boot_id)}:null,
    disk:d?{pressure:str(d.pressure),total_mb:num(d.total_mb),free_mb:num(d.free_mb),used_percent:num(d.used_percent)}:null,
    gateway_pid:num(r.gateway_pid)
  };
}
export function normalizeSystemUpdateCheck(value: unknown): SystemUpdateCheckResponse {
  const r=rec(value); return {install_method:str(r.install_method),current_version:str(r.current_version),behind:num(r.behind),update_available:bool(r.update_available),can_apply:bool(r.can_apply),update_command:str(r.update_command),message:str(r.message)};
}

export interface SystemPortalFeature { label: string | null; state: string | null }
export interface SystemPortalResponse {
  logged_in: boolean | null; portal_url: string | null; inference_url: string | null;
  provider: string | null; subscription_url: string | null; features: SystemPortalFeature[] | null;
}
export interface SystemCuratorResponse {
  enabled: boolean | null; paused: boolean | null; interval_hours: number | null; last_run_at: string | null;
  min_idle_hours: number | null; stale_after_days: number | null; archive_after_days: number | null;
}
export function normalizeSystemPortal(value: unknown): SystemPortalResponse {
  const r=rec(value);
  return {
    logged_in:bool(r.logged_in), portal_url:str(r.portal_url), inference_url:str(r.inference_url),
    provider:str(r.provider), subscription_url:str(r.subscription_url),
    features:Array.isArray(r.features)?r.features.map(item=>{const f=rec(item);return {label:str(f.label),state:str(f.state)}}):null
  };
}
export function normalizeSystemCurator(value: unknown): SystemCuratorResponse {
  const r=rec(value);
  return {
    enabled:bool(r.enabled), paused:bool(r.paused), interval_hours:num(r.interval_hours),
    last_run_at:str(r.last_run_at), min_idle_hours:num(r.min_idle_hours),
    stale_after_days:num(r.stale_after_days), archive_after_days:num(r.archive_after_days)
  };
}

export interface SystemGatewayMigrationService { kind: string | null; system: boolean | null }
export interface SystemGatewayMigrationProfile {
  profile: string | null; home: string | null; pid: number | null;
  service: SystemGatewayMigrationService | null; services: SystemGatewayMigrationService[];
  run_as_user: string | null; uid: number | null; runtime_home: string | null;
}
export interface SystemGatewayMigrationPlan {
  default_home: string | null; profiles: SystemGatewayMigrationProfile[]; multiplex_flag_on: boolean;
  live_served: string[] | null; already_multiplexed: boolean; interrupted: boolean;
  blockers: string[]; notices: string[]; eligible: boolean; command: string | null;
}
export interface SystemGatewayMigrationStartResponse { ok: boolean; pid: number | null; name: string | null }
export function normalizeGatewayMigrationPlan(value: unknown): SystemGatewayMigrationPlan {
  const r=rec(value);
  const service=(v: unknown): SystemGatewayMigrationService|null => v==null?null:{kind:str(rec(v).kind),system:bool(rec(v).system)};
  return {
    default_home:str(r.default_home),
    profiles:Array.isArray(r.profiles)?r.profiles.map(item=>{const p=rec(item);return {
      profile:str(p.profile),home:str(p.home),pid:num(p.pid),service:service(p.service),
      services:Array.isArray(p.services)?p.services.map(s=>service(s)).filter((s):s is SystemGatewayMigrationService=>s!==null):[],
      run_as_user:str(p.run_as_user),uid:num(p.uid),runtime_home:str(p.runtime_home)
    }}):[],
    multiplex_flag_on:bool(r.multiplex_flag_on)??false,
    live_served:Array.isArray(r.live_served)?r.live_served.filter((x):x is string=>typeof x==="string"):null,
    already_multiplexed:bool(r.already_multiplexed)??false, interrupted:bool(r.interrupted)??false,
    blockers:Array.isArray(r.blockers)?r.blockers.filter((x):x is string=>typeof x==="string"):[],
    notices:Array.isArray(r.notices)?r.notices.filter((x):x is string=>typeof x==="string"):[],
    eligible:bool(r.eligible)??false,command:str(r.command)
  };
}
export function normalizeGatewayMigrationStart(value: unknown): SystemGatewayMigrationStartResponse {
  const r=rec(value);return {ok:bool(r.ok)??false,pid:num(r.pid),name:str(r.name)};
}

export interface SystemCredentialPoolEntry {
  index: number | null; label: string | null; token_preview: string | null;
  auth_type: string | null; last_status: string | null;
}
export interface SystemCredentialPoolProvider { provider: string | null; entries: SystemCredentialPoolEntry[] | null }
export interface SystemCredentialPoolResponse { providers: SystemCredentialPoolProvider[] | null }
export interface SystemCredentialPoolAddRequest { provider: string; api_key: string; label: string | null }
export interface SystemActionResponse { archive: string | null; name: string | null; ok: boolean | null; pid: number | null; error: string | null; message: string | null; uploaded_bytes: number | null; update_command: string | null }
export function normalizeCredentialPool(value: unknown): SystemCredentialPoolResponse {
  const r=rec(value);
  return {providers:Array.isArray(r.providers)?r.providers.map(item=>{const p=rec(item);return {
    provider:str(p.provider),entries:Array.isArray(p.entries)?p.entries.map(entry=>{const e=rec(entry);return {
      index:num(e.index),label:str(e.label),token_preview:str(e.token_preview),auth_type:str(e.auth_type),last_status:str(e.last_status)
    }}):null
  }}):null};
}
export function normalizeSystemAction(value: unknown): SystemActionResponse {
  const r=rec(value);return {archive:str(r.archive),name:str(r.name),ok:bool(r.ok),pid:num(r.pid),error:str(r.error),message:str(r.message),uploaded_bytes:num(r.uploaded_bytes),update_command:str(r.update_command)};
}

export interface SystemActionStatusResponse {
  exit_code: number | null; lines: string[] | null; name: string | null; pid: number | null; running: boolean | null;
}
export function normalizeSystemActionStatus(value: unknown): SystemActionStatusResponse {
  const r=rec(value);
  return {
    exit_code:num(r.exit_code),
    lines:Array.isArray(r.lines)?r.lines.filter((line):line is string=>typeof line==="string"):null,
    name:str(r.name),pid:num(r.pid),running:bool(r.running)
  };
}

export interface SystemCheckpointSession { session: string | null; files: number | null; bytes: number | null }
export interface SystemCheckpointsResponse { sessions: SystemCheckpointSession[] | null; total_bytes: number | null }
export interface SystemHookEntry {
  event: string | null; matcher: string | null; command: string | null; timeout: number | null;
  allowed: boolean | null; approved_at: string | null; executable: boolean | null;
}
export interface SystemHooksResponse { hooks: SystemHookEntry[] | null; valid_events: string[] | null }
export interface SystemHookCreateRequest { event: string; command: string; matcher: string | null; timeout: number | null; approve: boolean | null }
export interface SystemHookDeleteRequest { event: string; command: string }
export function normalizeCheckpoints(value: unknown): SystemCheckpointsResponse {
  const r=rec(value);
  return {sessions:Array.isArray(r.sessions)?r.sessions.map(item=>{const s=rec(item);return {session:str(s.session),files:num(s.files),bytes:num(s.bytes)}}):null,total_bytes:num(r.total_bytes)};
}
export function normalizeHooks(value: unknown): SystemHooksResponse {
  const r=rec(value);
  return {
    hooks:Array.isArray(r.hooks)?r.hooks.map(item=>{const h=rec(item);return {
      event:str(h.event),matcher:str(h.matcher),command:str(h.command),timeout:num(h.timeout),
      allowed:bool(h.allowed),approved_at:str(h.approved_at),executable:bool(h.executable)
    }}):null,
    valid_events:Array.isArray(r.valid_events)?r.valid_events.filter((x):x is string=>typeof x==="string"):null
  };
}

export interface SystemDebugShareRequest { redact: boolean | null }
export interface SystemDebugShareResponse {
  ok: boolean | null; urls: Record<string, string> | null; failures: string[] | null;
  redacted: boolean | null; auto_delete_seconds: number | null;
}
export function normalizeDebugShare(value: unknown): SystemDebugShareResponse {
  const r=rec(value), urls=r.urls==null?null:rec(r.urls);
  return {
    ok:bool(r.ok),urls:urls?Object.fromEntries(Object.entries(urls).filter((entry):entry is [string,string]=>typeof entry[1]==="string")):null,
    failures:Array.isArray(r.failures)?r.failures.filter((x):x is string=>typeof x==="string"):null,
    redacted:bool(r.redacted),auto_delete_seconds:num(r.auto_delete_seconds)
  };
}
export interface SystemUpdateReceiptFollowup { step: string | null; reason: string | null }
export interface SystemUpdateReceiptVersion { sha: string | null; version: string | null }
export interface SystemUpdateReceiptFleetEntry { profile: string | null; pid: number | null; codeSha: string | null; state: string | null }
export interface SystemUpdateReceiptStep { name: string | null; ok: boolean | null; detail: string | null; at: string | null }
export interface SystemUpdateReceipt {
  schema: number | null; startedAt: string | null; finishedAt: string | null; argv: string[] | null; pid: number | null;
  outcome: string | null; preUpdate: SystemUpdateReceiptVersion | null; postUpdate: SystemUpdateReceiptVersion | null;
  steps: SystemUpdateReceiptStep[] | null; skips: string[] | null; gatewayRestart: { at: string | null; ok: boolean | null } | null;
  fleet: SystemUpdateReceiptFleetEntry[] | null; followups: SystemUpdateReceiptFollowup[] | null; userAction: Record<string, unknown> | null;
}
export interface SystemUpdateReceiptSummary {
  outcome: string | null; preSha: string | null; postSha: string | null; postVersion: string | null;
  fleetStates: string[] | null; followups: SystemUpdateReceiptFollowup[] | null; userAction: Record<string, unknown> | null;
}
export interface SystemUpdateReceiptResponse { receipt: SystemUpdateReceipt | null; summary: SystemUpdateReceiptSummary | null }
function normalizeFollowups(value: unknown): SystemUpdateReceiptFollowup[] | null {
  return Array.isArray(value)?value.map(item=>{const f=rec(item);return {step:str(f.step),reason:str(f.reason)}}):null;
}
function normalizeReceiptVersion(value: unknown): SystemUpdateReceiptVersion | null {
  if(value==null)return null;const r=rec(value);return {sha:str(r.sha),version:str(r.version)};
}
export function normalizeUpdateReceipt(value: unknown): SystemUpdateReceiptResponse {
  const r=rec(value), raw=r.receipt==null?null:rec(r.receipt), summaryRaw=r.summary==null?null:rec(r.summary);
  const userAction=(v:unknown):Record<string,unknown>|null=>v==null?null:rec(v);
  const full:SystemUpdateReceipt|null=raw?{
    schema:num(raw.schema),startedAt:str(raw.startedAt),finishedAt:str(raw.finishedAt),
    argv:Array.isArray(raw.argv)?raw.argv.filter((x):x is string=>typeof x==="string"):null,pid:num(raw.pid),outcome:str(raw.outcome),
    preUpdate:normalizeReceiptVersion(raw.preUpdate),postUpdate:normalizeReceiptVersion(raw.postUpdate),
    steps:Array.isArray(raw.steps)?raw.steps.map(item=>{const s=rec(item);return {name:str(s.name),ok:bool(s.ok),detail:str(s.detail),at:str(s.at)}}):null,
    skips:Array.isArray(raw.skips)?raw.skips.filter((x):x is string=>typeof x==="string"):null,
    gatewayRestart:raw.gatewayRestart==null?null:{at:str(rec(raw.gatewayRestart).at),ok:bool(rec(raw.gatewayRestart).ok)},
    fleet:Array.isArray(raw.fleet)?raw.fleet.map(item=>{const f=rec(item);return {profile:str(f.profile),pid:num(f.pid),codeSha:str(f.codeSha),state:str(f.state)}}):null,
    followups:normalizeFollowups(raw.followups),userAction:userAction(raw.userAction)
  }:null;
  const summary:SystemUpdateReceiptSummary|null=summaryRaw?{
    outcome:str(summaryRaw.outcome),preSha:str(summaryRaw.preSha),postSha:str(summaryRaw.postSha),postVersion:str(summaryRaw.postVersion),
    fleetStates:Array.isArray(summaryRaw.fleetStates)?summaryRaw.fleetStates.filter((x):x is string=>typeof x==="string"):null,
    followups:normalizeFollowups(summaryRaw.followups),userAction:userAction(summaryRaw.userAction)
  }:null;
  return {receipt:full,summary};
}
export function formatUpdateReceiptLines(value: SystemUpdateReceiptResponse | null): string[] {
  if(!value)return [];
  const summary=value.summary,full=value.receipt;
  if(!summary&&!full)return [];
  const lines=["Update receipt"];
  const outcome=summary?.outcome??full?.outcome;
  if(outcome)lines.push("Outcome: "+outcome);
  const pre=full?.preUpdate,post=full?.postUpdate;
  if(pre||post){
    const from=pre?.version??pre?.sha?.slice(0,8)??"?";
    const to=post?.version??post?.sha?.slice(0,8)??"?";
    lines.push("Version: "+from+" → "+to);
  }else if(summary?.postVersion)lines.push("Version: → "+summary.postVersion);
  const fleet=full?.fleet;
  if(fleet?.length)lines.push("Fleet: "+fleet.map(item=>(item.profile??"?")+": "+(item.state??"?")).join(", "));
  else if(summary?.fleetStates?.length)lines.push("Fleet: "+summary.fleetStates.join(", "));
  const followups=(full?.followups??summary?.followups??[]).filter(item=>item.step!==null);
  for(const item of followups)lines.push("Follow-up owed: "+item.step+(item.reason?.trim()?" — "+item.reason:""));
  const action=full?.userAction??summary?.userAction;
  if(action){
    const step=typeof action.step==="string"&&action.step.trim()?action.step:null;
    const reason=typeof action.reason==="string"&&action.reason.trim()?action.reason:null;
    const detail=[step,reason].filter(Boolean).join(" — ");
    lines.push(detail?"Action required from you: "+detail:"Action required from you");
  }
  return lines;
}
