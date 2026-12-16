import { HermesApiError, HermesHttpClient } from "../../services/http/httpClient";
import { ServerEndpoint } from "../../services/network/serverEndpoint";

export interface AuthProviderOption {
  name: string;
  displayName: string;
  supportsPassword: boolean;
}

export interface GatewayAuthInfo {
  authRequired: boolean;
  providers: AuthProviderOption[];
  browserSupported: boolean;
  sessionTokenSupported: boolean;
  extractedToken?: string;
}

export type DashboardAuthMode = "token" | "password" | "browser";

export interface AuthProbeOptions {
  endpoint: ServerEndpoint;
  fetcher?: typeof fetch;
  customHeaders?: Readonly<Record<string, string>>;
}

const NON_INTERACTIVE_PROVIDERS = new Set(["drain-secret", "session-token"]);

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function stringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
}

function parseAuthProviders(body: unknown): AuthProviderOption[] | null {
  if (!isRecord(body) || !Array.isArray(body.providers)) return null;
  return body.providers.flatMap((value) => {
    if (!isRecord(value) || typeof value.name !== "string" || !value.name.trim()) return [];
    if (NON_INTERACTIVE_PROVIDERS.has(value.name)) return [];
    return [{
      name: value.name,
      displayName: typeof value.display_name === "string" && value.display_name.trim()
        ? value.display_name
        : value.name,
      supportsPassword: value.supports_password === true
    }];
  });
}

function providersFromStatusNames(names: string[]): AuthProviderOption[] {
  return names
    .filter((name) => !NON_INTERACTIVE_PROVIDERS.has(name))
    .map((name) => ({
      name,
      displayName: name,
      supportsPassword: name === "basic"
    }));
}

export function modeForProvider(provider: AuthProviderOption): DashboardAuthMode {
  return provider.supportsPassword ? "password" : "browser";
}

export function deriveAuthMode(info: GatewayAuthInfo, selectedProvider?: string): DashboardAuthMode {
  if (!info.authRequired) return "token";
  if (info.providers.length > 0) {
    const selected = info.providers.find((provider) => provider.name === selectedProvider) ?? info.providers[0]!;
    return modeForProvider(selected);
  }
  if (info.sessionTokenSupported) return "token";
  return "password";
}

async function readAuthProviders(options: AuthProbeOptions): Promise<AuthProviderOption[] | null> {
  const client = new HermesHttpClient({
    endpoint: options.endpoint,
    authentication: { mode: "cookie" },
    customHeaders: options.customHeaders,
    fetcher: options.fetcher
  });
  try {
    const body = await client.request<unknown>("api/auth/providers");
    return parseAuthProviders(body);
  } catch {
    return null;
  }
}

/** Probe auth mode from the upstream status/provider endpoints, never from redirect sniffing. */
export async function probeGatewayAuth(options: AuthProbeOptions): Promise<GatewayAuthInfo | null> {
  const client = new HermesHttpClient({
    endpoint: options.endpoint,
    authentication: { mode: "cookie" },
    customHeaders: options.customHeaders,
    fetcher: options.fetcher
  });

  let status: unknown;
  try {
    status = await client.request<unknown>("api/status");
  } catch (error) {
    if (!(error instanceof HermesApiError)) throw error;
    if (error.status !== 401) return null;
    const providers = await readAuthProviders(options);
    if (!providers?.length) return null;
    return {
      authRequired: true,
      providers,
      browserSupported: providers.some((provider) => !provider.supportsPassword),
      sessionTokenSupported: false
    };
  }

  if (!isRecord(status)) return null;
  const authRequired = status.auth_required === true;
  const providerNames = stringArray(status.auth_providers);
  const authFlows = new Set(stringArray(status.auth_flows));

  if (!authRequired) {
    let extractedToken: string | undefined;
    const proxyManagedAuth = typeof window !== "undefined"
      && window.__HERMES_WEB_CONFIG__?.proxyManagedAuth === true;
    if (!proxyManagedAuth) {
      try {
        const response = await (options.fetcher ?? fetch)(options.endpoint.baseUrl, {
          credentials: "include",
          headers: new Headers(options.customHeaders)
        });
        if (response.ok) {
          const html = await response.text();
          extractedToken = /__HERMES_SESSION_TOKEN__\\s*=\\s*"([^"]+)"/.exec(html)?.[1];
        }
      } catch {
        // Extraction is optional; upstream still allows manual token entry.
      }
    }
    return {
      authRequired: false,
      providers: [],
      browserSupported: false,
      sessionTokenSupported: false,
      ...(extractedToken ? { extractedToken } : {})
    };
  }

  const providers = await readAuthProviders(options) ?? providersFromStatusNames(providerNames);
  return {
    authRequired: true,
    providers,
    browserSupported: authFlows.has("native_pkce"),
    sessionTokenSupported: providerNames.includes("session-token")
  };
}

async function mintTicketWithClient(client: HermesHttpClient): Promise<{ ticket: string; ttlSeconds?: number }> {
  const body = await client.request<unknown>("api/auth/ws-ticket", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: "{}"
  });
  if (!isRecord(body) || typeof body.ticket !== "string" || !body.ticket) {
    throw new TypeError("Hermes dashboard returned an invalid WebSocket ticket response");
  }
  return {
    ticket: body.ticket,
    ...(typeof body.ttl_seconds === "number" ? { ttlSeconds: body.ttl_seconds } : {})
  };
}

export async function mintWebSocketTicket(
  endpoint: ServerEndpoint,
  options: Pick<AuthProbeOptions, "fetcher" | "customHeaders"> = {}
): Promise<{ ticket: string; ttlSeconds?: number }> {
  const client = new HermesHttpClient({
    endpoint,
    authentication: { mode: "cookie" },
    customHeaders: options.customHeaders,
    fetcher: options.fetcher
  });
  return mintTicketWithClient(client);
}

export interface AuthenticatedGatewayCredential {
  authParameter: "token" | "ticket";
  credential: string;
  mode: "token" | "password";
  ticketTtlSeconds?: number;
}

/** Mirrors upstream connectTokenOnly: validate the supplied token with GET /api/sessions. */
export async function connectWithToken(
  endpoint: ServerEndpoint,
  token: string,
  options: Pick<AuthProbeOptions, "fetcher" | "customHeaders"> = {}
): Promise<AuthenticatedGatewayCredential> {
  if (!token.trim()) throw new TypeError("Session token is required");
  const client = new HermesHttpClient({
    endpoint,
    authentication: { mode: "token", accessToken: token },
    customHeaders: options.customHeaders,
    fetcher: options.fetcher
  });
  await client.request<unknown>("api/sessions");
  return { authParameter: "token", credential: token, mode: "token" };
}

/**
 * Mirrors upstream password login: POST auth/password-login with a cookie
 * session, then POST api/auth/ws-ticket using that same browser cookie jar.
 */
export async function connectWithPassword(
  endpoint: ServerEndpoint,
  credentials: { username: string; password: string; provider?: string },
  options: Pick<AuthProbeOptions, "fetcher" | "customHeaders"> = {}
): Promise<AuthenticatedGatewayCredential> {
  if (!credentials.username.trim()) throw new TypeError("Username is required");
  if (!credentials.password) throw new TypeError("Password is required");

  const client = new HermesHttpClient({
    endpoint,
    authentication: { mode: "cookie" },
    customHeaders: options.customHeaders,
    fetcher: options.fetcher
  });

  await client.request<unknown>("auth/password-login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      provider: credentials.provider || "basic",
      username: credentials.username,
      password: credentials.password,
      next: ""
    })
  });

  const ticket = await mintTicketWithClient(client);
  return {
    authParameter: "ticket",
    credential: ticket.ticket,
    mode: "password",
    ...(ticket.ttlSeconds === undefined ? {} : { ticketTtlSeconds: ticket.ttlSeconds })
  };
}

export { parseAuthProviders, providersFromStatusNames };
