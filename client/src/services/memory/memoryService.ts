import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  LearningGraphResponse,
  MemoryProviderConfigResponse,
  MemoryProviderConfigUpdateRequest,
  MemoryProviderConfigUpdateResponse,
  MemoryProviderSetupRequest,
  MemoryProviderSetupResponse,
  MemoryResetRequest,
  MemoryResetResponse,
  MemoryResponse
} from "@hermes-web/shared/types";

export interface HermesMemoryServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

export class HermesMemoryService {
  private readonly client: HermesHttpClient;

  constructor(options: HermesMemoryServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  getMemory(): Promise<MemoryResponse> {
    return this.client.request("api/memory");
  }

  getLearningGraph(): Promise<LearningGraphResponse> {
    return this.client.request("api/learning/graph");
  }

  getProviderConfig(name: string): Promise<MemoryProviderConfigResponse> {
    return this.client.request(`api/memory/providers/${encodeURIComponent(name)}/config`);
  }

  updateProviderConfig(name: string, body: MemoryProviderConfigUpdateRequest): Promise<MemoryProviderConfigUpdateResponse> {
    return this.client.request(`api/memory/providers/${encodeURIComponent(name)}/config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  setupProvider(name: string, body: MemoryProviderSetupRequest = { values: {} }): Promise<MemoryProviderSetupResponse> {
    return this.client.request(`api/memory/providers/${encodeURIComponent(name)}/setup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  resetMemory(body: MemoryResetRequest): Promise<MemoryResetResponse> {
    return this.client.request("api/memory/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }
}
