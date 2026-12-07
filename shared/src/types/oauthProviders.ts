export interface OAuthProviderStatus {
  logged_in: boolean;
  source?: string | null;
  source_label?: string | null;
  token_preview?: string | null;
  expires_at?: string | null;
  has_refresh_token?: boolean | null;
  last_refresh?: string | null;
  error?: string | null;
}

export interface OAuthProvider {
  id: string;
  name: string;
  flow: string;
  cli_command: string;
  docs_url?: string | null;
  disconnect_hint?: string | null;
  disconnect_command?: string | null;
  disconnectable: boolean;
  status: OAuthProviderStatus;
}

export interface OAuthProvidersResponse { providers: OAuthProvider[] }

export interface OAuthStartResponse {
  session_id: string;
  flow: string;
  auth_url?: string | null;
  user_code?: string | null;
  verification_url?: string | null;
  expires_in?: number | null;
  poll_interval?: number | null;
}

export interface OAuthSubmitRequest { session_id: string; code: string }
export interface OAuthSubmitResponse { ok: boolean; status?: string | null; message?: string | null }

export interface OAuthPollResponse {
  session_id: string;
  status: string;
  error_message?: string | null;
  expires_at?: number | null;
}

export interface OAuthCancelResponse {
  ok: boolean;
  session_id?: string | null;
  message?: string | null;
}

function record(value: unknown): Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}

function nullableStringOrNumber(value: unknown): string | null {
  return typeof value === "string" || typeof value === "number" ? String(value) : null;
}

function nullableString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

function nullableNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

export function normalizeOAuthProvider(value: unknown): OAuthProvider {
  const raw = record(value);
  const status = record(raw.status);
  return {
    id: typeof raw.id === "string" ? raw.id : "",
    name: typeof raw.name === "string" ? raw.name : "",
    flow: typeof raw.flow === "string" ? raw.flow : "",
    cli_command: typeof raw.cli_command === "string" ? raw.cli_command : "",
    docs_url: nullableString(raw.docs_url),
    disconnect_hint: nullableString(raw.disconnect_hint),
    disconnect_command: nullableString(raw.disconnect_command),
    disconnectable: typeof raw.disconnectable === "boolean" ? raw.disconnectable : true,
    status: {
      logged_in: status.logged_in === true,
      source: nullableString(status.source),
      source_label: nullableString(status.source_label),
      token_preview: nullableString(status.token_preview),
      expires_at: nullableStringOrNumber(status.expires_at),
      has_refresh_token: typeof status.has_refresh_token === "boolean" ? status.has_refresh_token : null,
      last_refresh: nullableStringOrNumber(status.last_refresh),
      error: nullableString(status.error)
    }
  };
}

export function normalizeOAuthProviders(value: unknown): OAuthProvidersResponse {
  const raw = record(value);
  return {
    providers: Array.isArray(raw.providers)
      ? raw.providers.map(normalizeOAuthProvider).filter(provider => provider.id.length > 0)
      : []
  };
}

export function normalizeOAuthStart(value: unknown): OAuthStartResponse {
  const raw = record(value);
  return {
    session_id: typeof raw.session_id === "string" ? raw.session_id : "",
    flow: typeof raw.flow === "string" ? raw.flow : "",
    auth_url: nullableString(raw.auth_url),
    user_code: nullableString(raw.user_code),
    verification_url: nullableString(raw.verification_url),
    expires_in: nullableNumber(raw.expires_in),
    poll_interval: nullableNumber(raw.poll_interval)
  };
}

export function normalizeOAuthPoll(value: unknown): OAuthPollResponse {
  const raw = record(value);
  return {
    session_id: typeof raw.session_id === "string" ? raw.session_id : "",
    status: typeof raw.status === "string" ? raw.status : "pending",
    error_message: nullableString(raw.error_message),
    expires_at: nullableNumber(raw.expires_at)
  };
}
