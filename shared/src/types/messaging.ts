export interface MessagingEnvVarField {
  key: string; required: boolean; is_set: boolean; redacted_value?: string | null;
  description?: string | null; prompt?: string | null; help?: string | null;
  is_password: boolean; advanced?: boolean; url?: string | null; expires_at?: string | null;
}
export interface MessagingHomeChannel { platform: string; chat_id: string; name: string; thread_id?: string | null; }
export interface MessagingPlatform {
  id: string; name: string; description?: string | null; docs_url?: string | null;
  enabled: boolean; configured: boolean; gateway_running?: boolean; state?: string;
  error_code?: string | null; error_message?: string | null; env_vars?: MessagingEnvVarField[] | null;
  updated_at?: string | null; home_channel?: MessagingHomeChannel | null; ingress_url?: string | null;
  disabled_by_relay?: boolean; relay_fronted?: boolean; relay_exclusive?: boolean;
}
export interface MessagingCatalogPlatform {
  name: string; title: string; summary?: string; badge?: string; blocked?: string;
  blocked_reason?: string; disclosure?: string; install_command?: string;
}
export interface MessagingPlatformsResponse {
  env_path: string; gateway_start_command: string; platforms: MessagingPlatform[]; available?: MessagingCatalogPlatform[];
}
export interface MessagingPlatformTestResult { ok: boolean; state: string; message: string; }
export interface MessagingCatalogInstallResponse {
  ok: boolean; plugin_name?: string | null; platforms?: string[]; warnings?: string[];
  error?: string | null; install_command?: string | null;
}

export interface TelegramOnboardingStartRequest { bot_name?: string; }
export interface TelegramOnboardingStartResponse {
  pairing_id: string;
  suggested_username: string;
  deep_link: string;
  qr_payload: string;
  expires_at: string;
}
export interface TelegramOnboardingStatusResponse {
  status: string;
  bot_username?: string | null;
  owner_user_id?: string | null;
  expires_at?: string | null;
}
export interface TelegramOnboardingApplyRequest {
  allowed_user_ids: string[];
  profile?: string | null;
}
export interface TelegramOnboardingApplyResponse {
  ok: boolean;
  platform: string;
  bot_username?: string | null;
  needs_restart: boolean;
  restart_started?: boolean | null;
  restart_action?: string | null;
  restart_pid?: number | null;
  restart_error?: string | null;
}
