import { HermesHttpClient, type HermesHttpClientOptions } from "../http/httpClient";
import {
  normalizeLocalModelsStatus, normalizeLocalModelsHardware, normalizeLocalModelJobs, normalizeLocalModelJobAction,
  type LocalModelsStatus, type LocalModelsHardware, type LocalModelJobsResponse, type LocalModelJobActionResponse
} from "@hermes-web/shared/types";

export interface HermesLocalModelsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: HermesHttpClientOptions["authentication"];
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

/** Local llama.cpp management endpoints are gateway-global and are not in the upstream profile allowlist. */
export class HermesLocalModelsService {
  private readonly client: HermesHttpClient;
  constructor(options: HermesLocalModelsServiceOptions) { this.client = new HermesHttpClient(options); }

  async getStatus(): Promise<LocalModelsStatus> {
    return normalizeLocalModelsStatus(await this.client.request<unknown>("api/local-models/status"));
  }
  async getHardware(): Promise<LocalModelsHardware> {
    return normalizeLocalModelsHardware(await this.client.request<unknown>("api/local-models/hardware"));
  }
  async getJobs(): Promise<LocalModelJobsResponse> {
    return normalizeLocalModelJobs(await this.client.request<unknown>("api/local-models/jobs"));
  }
  async pauseDownload(jobId: string): Promise<LocalModelJobActionResponse> {
    if (!jobId.trim()) throw new TypeError("Local model job ID is required");
    return normalizeLocalModelJobAction(await this.client.request<unknown>("api/local-models/download/pause", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId })
    }));
  }
  async resumeDownload(jobId: string): Promise<LocalModelJobActionResponse> {
    if (!jobId.trim()) throw new TypeError("Local model job ID is required");
    return normalizeLocalModelJobAction(await this.client.request<unknown>("api/local-models/download/resume", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ jobId })
    }));
  }
}
