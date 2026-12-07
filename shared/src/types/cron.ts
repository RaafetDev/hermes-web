export interface CronJobRepeat {
  times?: number | null;
  completed?: number;
}

export interface CronJobFireError {
  at?: string | null;
  detail?: string | null;
}

export interface CronJobExecution {
  id?: string | null;
  status?: string | null;
  error?: string | null;
  claimed_at?: string | null;
}

export interface CronCancelResult {
  cancelled: boolean;
  execution_id?: string | null;
  detail?: string | null;
  job_id?: string | null;
  success?: boolean | null;
  status?: string | null;
}

/** JSON fields mirror the kotlinx.serialization CronJob DTO at the pinned Android baseline. */
export interface CronJob {
  id: string;
  name: string;
  schedule?: unknown;
  state?: string | null;
  last_run_status?: string | null;
  next_run?: string | null;
  schedule_display?: string | null;
  last_status?: string | null;
  next_run_at?: string | null;
  last_run_at?: string | null;
  last_error?: string | null;
  last_delivery_error?: string | null;
  last_fire_error?: CronJobFireError | null;
  latest_execution?: CronJobExecution | null;
  live_execution?: CronJobExecution | null;
  timezone?: string | null;
  grace_minutes?: number | null;
  catch_up?: boolean | null;
  enabled?: boolean | null;
  prompt?: string | null;
  deliver?: string | null;
  skills?: string[] | null;
  model?: string | null;
  provider?: string | null;
  base_url?: string | null;
  script?: string | null;
  context_from?: string[] | null;
  enabled_toolsets?: string[] | null;
  workdir?: string | null;
  no_agent?: boolean | null;
  repeat?: CronJobRepeat | null;
  monitor_script?: string | null;
  monitor_url?: string | null;
}

export interface CronBlueprintField {
  name: string;
  type?: string;
  label?: string;
  default?: unknown;
  options?: string[];
  optional?: boolean;
  strict?: boolean;
  help?: string;
}

export interface CronBlueprint {
  key: string;
  title?: string;
  description?: string;
  category?: string;
  tags?: string[];
  fields?: CronBlueprintField[];
  schedule?: string;
  scheduleHuman?: string;
  command?: string;
  appUrl?: string;
}

export interface CronBlueprintListResponse { blueprints: CronBlueprint[]; }
export interface DeliveryTarget {
  id: string;
  name?: string;
  home_target_set?: boolean;
  home_env_var?: string | null;
}
export interface DeliveryTargetsResponse { targets: DeliveryTarget[]; }
export interface InstantiateBlueprintRequest { blueprint: string; values: Record<string, string>; }
export interface CreateCronJobRequest {
  name?: string;
  schedule: string;
  prompt?: string;
  deliver?: string;
  skills?: string[] | null;
  model?: string | null;
  provider?: string | null;
  base_url?: string | null;
  script?: string | null;
  context_from?: string[] | null;
  enabled_toolsets?: string[] | null;
  workdir?: string | null;
  no_agent?: boolean;
  repeat?: number | null;
  timezone?: string | null;
  grace_minutes?: number | null;
  catch_up?: boolean | null;
  monitor_script?: string | null;
  monitor_url?: string | null;
}
export interface UpdateCronJobRequest { updates: Record<string, unknown>; }

export type CronJobDisplayState = "active" | "paused" | "completed" | "error";

/** Mirrors CronJobDisplayState.from(): unknown backend states deliberately fall back to paused. */
export function cronJobDisplayState(state: string | null | undefined): CronJobDisplayState {
  switch (state) {
    case "scheduled":
    case "active": return "active";
    case "completed": return "completed";
    case "error": return "error";
    default: return "paused";
  }
}

export function cronJobIsRunInFlight(job: CronJob): boolean {
  const liveStatus = job.live_execution?.status?.toLowerCase();
  const latestStatus = job.latest_execution?.status?.toLowerCase();
  return job.live_execution != null
    || liveStatus === "claimed" || liveStatus === "running"
    || latestStatus === "claimed" || latestStatus === "running";
}

/** Mirrors CronJob.scheduleText without guessing a human-readable cron description. */
export function cronJobScheduleText(job: CronJob): string {
  if (typeof job.schedule === "string" || typeof job.schedule === "number" || typeof job.schedule === "boolean") {
    return String(job.schedule);
  }
  if (job.schedule && typeof job.schedule === "object" && "display" in job.schedule) {
    const display = (job.schedule as { display?: unknown }).display;
    if (typeof display === "string" || typeof display === "number" || typeof display === "boolean") return String(display);
  }
  return job.schedule_display ?? "";
}

export function cronJobLastRunStatus(job: CronJob): string {
  return job.last_run_status ?? job.last_status ?? "";
}

export function cronJobNextRunTime(job: CronJob): string {
  return job.next_run ?? job.next_run_at ?? "";
}

export function cronJobMonitorSource(job: CronJob): string | null {
  return job.monitor_script ?? job.monitor_url ?? null;
}
