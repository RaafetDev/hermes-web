import { HermesHttpClient, type HermesHttpClientOptions } from "../http/httpClient";
import type { HermesGatewaySocket } from "../gateway/gatewaySocket";
import { mobileGatewayMethods } from "../gateway/methods";
import {
  normalizeModelOptions, normalizeModelInfo, normalizeAuxiliaryModels, normalizeMoaConfig, normalizeModelAssignment, serializeMoaConfig,
  type ModelOptionsResponse, type ModelInfoResponse, type AuxiliaryModelsResponse, type MoaConfigResponse,
  type ModelAssignmentRequest, type ModelAssignmentResponse
} from "@hermes-web/shared/types";

export interface HermesModelsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: HermesHttpClientOptions["authentication"];
  profile: string;
  getSocket?: () => HermesGatewaySocket | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

function isModelOptions(value: unknown): boolean {
  return typeof value === "object" && value !== null && Array.isArray((value as { providers?: unknown }).providers);
}

/** Model catalog, profile assignments, auxiliary tasks and MOA REST/RPC contracts. */
export class HermesModelsService {
  private readonly client: HermesHttpClient;
  private readonly profile: string;
  private readonly getSocket: () => HermesGatewaySocket | null;
  private cachedOptions: { loadedAt: number; value: ModelOptionsResponse } | null = null;
  private pendingOptions: Promise<ModelOptionsResponse> | null = null;
  private catalogGeneration = 0;
  private readonly ttlMs = 60_000;

  constructor(options: HermesModelsServiceOptions) {
    this.client = new HermesHttpClient(options);
    this.profile = options.profile;
    this.getSocket = options.getSocket ?? (() => null);
  }

  clearCatalogCache(): void { this.catalogGeneration++; this.cachedOptions = null; this.pendingOptions = null; }

  async getModelOptions(refresh = false): Promise<ModelOptionsResponse> {
    if (!refresh && this.cachedOptions && Date.now() - this.cachedOptions.loadedAt < this.ttlMs) {
      return this.cachedOptions.value;
    }
    if (!refresh && this.pendingOptions) return this.pendingOptions;
    const generation = ++this.catalogGeneration;
    const request = this.loadModelOptions(refresh).then(value => {
      if (generation === this.catalogGeneration) this.cachedOptions = { loadedAt: Date.now(), value };
      return value;
    });
    this.pendingOptions = request;
    try { return await request; }
    finally { if (this.pendingOptions === request) this.pendingOptions = null; }
  }

  private async loadModelOptions(refresh: boolean): Promise<ModelOptionsResponse> {
    const socket = this.getSocket();
    if (socket && (socket.status === "open" || socket.status === "ready")) {
      try {
        const value = await socket.sendRpc<unknown>(mobileGatewayMethods.MODEL_OPTIONS, {
          refresh, include_unconfigured: false
        });
        if (!isModelOptions(value)) throw new TypeError("Gateway model-options RPC returned an invalid payload");
        return normalizeModelOptions(value);
      } catch {
        // Match Android: use the HTTP endpoint when the connected RPC is unavailable or malformed.
      }
    }
    const query = new URLSearchParams({ refresh: String(refresh), include_unconfigured: "false" });
    const value = await this.client.request<unknown>(`api/model/options?${query.toString()}`);
    if (!isModelOptions(value)) throw new TypeError("Model-options endpoint returned an invalid payload");
    return normalizeModelOptions(value);
  }

  async getModelInfo(profile = this.profile): Promise<ModelInfoResponse> {
    const query = new URLSearchParams();
    if (profile.trim()) query.set("profile", profile);
    const suffix = query.toString() ? `?${query.toString()}` : "";
    return normalizeModelInfo(await this.client.request<unknown>(`api/model/info${suffix}`));
  }
  async getAuxiliaryModels(): Promise<AuxiliaryModelsResponse> {
    return normalizeAuxiliaryModels(await this.client.request<unknown>("api/model/auxiliary"));
  }
  async getMoaConfig(): Promise<MoaConfigResponse> {
    return normalizeMoaConfig(await this.client.request<unknown>("api/model/moa"));
  }
  async setModelAssignment(body: ModelAssignmentRequest): Promise<ModelAssignmentResponse> {
    return normalizeModelAssignment(await this.client.request<unknown>("api/model/set", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    }));
  }
  async saveMoaConfig(body: MoaConfigResponse): Promise<MoaConfigResponse> {
    return normalizeMoaConfig(await this.client.request<unknown>("api/model/moa", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(serializeMoaConfig(body))
    }));
  }
}
