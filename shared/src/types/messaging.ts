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
export interface MessagingPlatformUpdate {
  enabled?: boolean; env?: Record<string, string>; clear_env?: string[]; profile?: string;
}
export interface MessagingLiveApply { applied?: boolean; state?: string | null; detail?: string | null; }
export interface MessagingPlatformUpdateResponse {
  ok?: boolean; platform?: string | null; hot_served?: boolean; live?: MessagingLiveApply | null;
}
export interface MessagingPlatformTestResult { ok: boolean; state: string; message: string; }
export interface MessagingCatalogInstallResponse {
  ok: boolean; plugin_name?: string | null; platforms?: string[]; warnings?: string[];
  error?: string | null; install_command?: string | null;
}
