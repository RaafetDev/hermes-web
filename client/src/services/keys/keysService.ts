import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import { normalizeEnvVarConfig, type EnvVarMap, type EnvVarRevealResponse } from "@hermes-web/shared/types";

export interface HermesKeysServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

const responseCache = new WeakMap<HermesKeysService, EnvVarMap>();

export function getCachedEnvVars(service: HermesKeysService): EnvVarMap | null {
  return responseCache.get(service) ?? null;
}

export function setCachedEnvVars(service: HermesKeysService, value: EnvVarMap): void {
  responseCache.set(service, value);
}

export class HermesKeysService {
  private readonly client: HermesHttpClient;

  constructor(private readonly options: HermesKeysServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  async getEnvVars(): Promise<EnvVarMap> {
    const raw = await this.client.request<unknown>("api/env");
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) return {};
    return Object.fromEntries(Object.entries(raw).map(([key, value]) => [key, normalizeEnvVarConfig(value)]));
  }

  updateEnvVar(key: string, value: string): Promise<void> {
    return this.client.request("api/env", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key, value })
    });
  }

  async revealEnvVar(key: string): Promise<EnvVarRevealResponse> {
    return this.client.request<EnvVarRevealResponse>("api/env/reveal", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key })
    });
  }

  deleteEnvVar(key: string): Promise<void> {
    return this.client.request("api/env", {
      method: "DELETE",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ key })
    });
  }

  restartGateway(): Promise<void> {
    return this.client.request("api/gateway/restart", { method: "POST" });
  }

  get profile(): string | null {
    return this.options.profile?.trim() || null;
  }
}
