import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { CuratorResponse, PortalResponse, SystemActionResponse, SystemStatsResponse, SystemStatusResponse } from "@hermes-web/shared/types";

export interface HermesSystemServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

/** Source-backed REST operations exposed by Android's System screen. */
export class HermesSystemService {
  private readonly client: HermesHttpClient;

  constructor(options: HermesSystemServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  getHostStats(): Promise<SystemStatsResponse> {
    return this.client.request("api/system/stats");
  }

  getStatus(): Promise<SystemStatusResponse> {
    return this.client.request("api/status");
  }

  getPortal(): Promise<PortalResponse> {
    return this.client.request("api/portal");
  }

  getCurator(): Promise<CuratorResponse> {
    return this.client.request("api/curator");
  }

  startGateway(): Promise<void> {
    return this.client.request("api/gateway/start", { method: "POST" });
  }

  stopGateway(): Promise<void> {
    return this.client.request("api/gateway/stop", { method: "POST" });
  }

  restartGateway(): Promise<void> {
    return this.client.request("api/gateway/restart", { method: "POST" });
  }

  setCuratorPaused(paused: boolean): Promise<SystemActionResponse> {
    return this.client.request("api/curator/paused", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused })
    });
  }

  runCurator(): Promise<SystemActionResponse> {
    return this.client.request("api/curator/run", { method: "POST" });
  }
}
