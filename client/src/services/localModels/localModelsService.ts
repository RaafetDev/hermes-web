import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  LocalModelJobActionResponse,
  LocalModelJobIdBody,
  LocalModelJobsResponse,
  LocalModelsHardware,
  LocalModelsStatus
} from "@hermes-web/shared/types";

export interface LocalModelsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

export class HermesLocalModelsService {
  private readonly client: HermesHttpClient;

  constructor(options: LocalModelsServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  getStatus(): Promise<LocalModelsStatus> {
    return this.client.request("api/local-models/status");
  }

  getHardware(): Promise<LocalModelsHardware> {
    return this.client.request("api/local-models/hardware");
  }

  getJobs(): Promise<LocalModelJobsResponse> {
    return this.client.request("api/local-models/jobs");
  }

  pauseDownload(jobId: string): Promise<LocalModelJobActionResponse> {
    const body: LocalModelJobIdBody = { jobId };
    return this.client.request("api/local-models/download/pause", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  resumeDownload(jobId: string): Promise<LocalModelJobActionResponse> {
    const body: LocalModelJobIdBody = { jobId };
    return this.client.request("api/local-models/download/resume", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }
}
