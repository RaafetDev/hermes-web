import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { AnalyticsResponse, ModelsAnalyticsResponse } from "@hermes-web/shared/types";

export interface AnalyticsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

/** Read-only analytics endpoints from HermesApiService.kt. */
export class HermesAnalyticsService {
  private readonly client: HermesHttpClient;

  constructor(options: AnalyticsServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  getUsage(days: number): Promise<AnalyticsResponse> {
    return this.client.request(`api/analytics/usage?days=${encodeURIComponent(String(days))}`);
  }

  getModels(days: number): Promise<ModelsAnalyticsResponse> {
    return this.client.request(`api/analytics/models?days=${encodeURIComponent(String(days))}`);
  }
}
