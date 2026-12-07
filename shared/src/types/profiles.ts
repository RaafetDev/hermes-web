export interface ProfilesResponse {
  profiles: ProfileInfo[];
  bot_mode_protocol?: boolean | null;
}

export interface CanonicalSessionInfo {
  id: string;
  resolved_id?: string | null;
  root_title?: string | null;
  title?: string | null;
  preview?: string | null;
  started_at?: number | null;
  last_active?: number | null;
  message_count?: number | null;
}

export interface ProfileSessionSummary {
  id: string;
  title?: string | null;
  preview?: string | null;
  started_at?: number | null;
  last_active?: number | null;
  message_count?: number | null;
}

export interface ProfileWorkerSummary {
  id: string;
  source?: string | null;
  title?: string | null;
  last_active?: number | null;
}

export interface ProfileBotMeta {
  title?: string | null;
  description?: string | null;
  avatar?: {
    shape?: string | null;
    color?: string | null;
    icon?: string | null;
    image_url?: string | null;
  } | null;
  hidden?: boolean | null;
  groups?: string[] | null;
  group?: string | null;
  created?: number | null;
}

export interface ProfileInfo {
  name: string;
  path?: string | null;
  is_default?: boolean | null;
  model?: string | null;
  provider?: string | null;
  has_env?: boolean | null;
  skill_count?: number | null;
  gateway_running?: boolean | null;
  description?: string | null;
  display_name?: string | null;
  description_auto?: boolean | null;
  has_avatar?: boolean | null;
  ui_meta?: Record<string, unknown> | null;
  ui_meta_revisions?: Record<string, number> | null;
  canonical_session?: CanonicalSessionInfo | null;
  last_session?: ProfileSessionSummary | null;
  worker_session?: ProfileWorkerSummary | null;
}

export interface ActiveProfileResponse { active: string; current?: string | null; }
export interface SetActiveProfileRequest { name: string; }
export interface ProfileSoulResponse { content: string; }
export interface UpdateProfileSoulRequest { content: string; }
export interface UpdateProfileModelRequest { provider: string; model: string; }
export interface UpdateProfileDescriptionRequest { description: string; }
export interface RenameProfileRequest { new_name: string; }
export interface ProfileDescribeAutoRequest { overwrite?: boolean; }
export interface ProfileDescribeAutoResponse {
  ok: boolean;
  reason?: string | null;
  description?: string | null;
  description_auto?: boolean | null;
}
export interface ProfileSetupCommandResponse { command: string; }

export interface McpServerConfigInput {
  name: string;
  transport: string;
  url?: string | null;
  command?: string | null;
  args?: string[] | null;
}

export interface CreateProfileRequest {
  name: string;
  description?: string | null;
  provider?: string | null;
  model?: string | null;
  mcp_servers?: McpServerConfigInput[] | null;
  keep_skills?: string[] | null;
  hub_skills?: string[] | null;
  clone_from?: string | null;
  clone_all?: boolean | null;
  clone_from_default?: boolean | null;
  no_skills?: boolean | null;
}

export function profileBotMeta(profile: ProfileInfo): ProfileBotMeta | null {
  const raw = profile.ui_meta?.["hermes-bots"];
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return null;
  return raw as ProfileBotMeta;
}

export function profileEffectiveTitle(profile: ProfileInfo): string {
  return profileBotMeta(profile)?.title?.trim()
    || profile.display_name?.trim()
    || profile.name;
}

export function profileEffectiveDescription(profile: ProfileInfo): string {
  return profileBotMeta(profile)?.description?.trim()
    || profile.description
    || "";
}

export function profileIsHidden(profile: ProfileInfo): boolean {
  return profileBotMeta(profile)?.hidden === true;
}

export function validateProfileName(name: string): string | null {
  return /^[a-zA-Z0-9_-]+$/.test(name)
    ? null
    : "Only letters, numbers, hyphens, and underscores allowed";
}
