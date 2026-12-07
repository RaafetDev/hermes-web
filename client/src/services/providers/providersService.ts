import {
  normalizeOAuthPoll,
  normalizeOAuthProviders,
  normalizeOAuthStart,
  type OAuthCancelResponse,
  type OAuthPollResponse,
  type OAuthProvidersResponse,
  type OAuthStartResponse,
  type OAuthSubmitResponse
} from "@hermes-web/shared/types";
import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";

export interface HermesProvidersServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

const cache = new WeakMap<HermesProvidersService, OAuthProvidersResponse>();

export function getCachedProviders(service: HermesProvidersService): OAuthProvidersResponse | null {
  return cache.get(service) ?? null;
}

export function setCachedProviders(service: HermesProvidersService, value: OAuthProvidersResponse): void {
  cache.set(service, value);
}

export class HermesProvidersService {
  private readonly client: HermesHttpClient;

  constructor(options: HermesProvidersServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  async getProviders(): Promise<OAuthProvidersResponse> {
    return normalizeOAuthProviders(await this.client.request<unknown>("api/providers/oauth"));
  }

  disconnectProvider(providerId: string): Promise<void> {
    return this.client.request(`api/providers/oauth/${encodeURIComponent(providerId)}`, { method: "DELETE" });
  }

  async startOAuthFlow(providerId: string): Promise<OAuthStartResponse> {
    const raw = await this.client.request<unknown>(`api/providers/oauth/${encodeURIComponent(providerId)}/start`, { method: "POST" });
    return normalizeOAuthStart(raw);
  }

  submitOAuthCode(providerId: string, sessionId: string, code: string): Promise<OAuthSubmitResponse> {
    return this.client.request(`api/providers/oauth/${encodeURIComponent(providerId)}/submit`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ session_id: sessionId, code })
    });
  }

  async pollOAuthSession(providerId: string, sessionId: string, signal?: AbortSignal): Promise<OAuthPollResponse> {
    const raw = await this.client.request<unknown>(
      `api/providers/oauth/${encodeURIComponent(providerId)}/poll/${encodeURIComponent(sessionId)}`,
      { signal }
    );
    return normalizeOAuthPoll(raw);
  }

  cancelOAuthSession(sessionId: string): Promise<OAuthCancelResponse> {
    return this.client.request(`api/providers/oauth/sessions/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
  }
}
