import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { ActionStatusResponse, CheckpointsResponse, CredentialPoolResponse, CuratorResponse, HookResponse, PortalResponse, SystemActionResponse, SystemStatsResponse, SystemStatusResponse } from "@hermes-web/shared/types";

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

  getCredentials(): Promise<CredentialPoolResponse> {
    return this.client.request("api/credentials/pool");
  }

  addCredential(provider: string, apiKey: string, label?: string): Promise<SystemActionResponse> {
    return this.client.request("api/credentials/pool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ provider, api_key: apiKey, ...(label ? { label } : {}) })
    });
  }

  removeCredential(provider: string, index: number): Promise<SystemActionResponse> {
    return this.client.request(`api/credentials/pool/${encodeURIComponent(provider)}/${index}`, { method: "DELETE" });
  }

  getCheckpoints(): Promise<CheckpointsResponse> {
    return this.client.request("api/ops/checkpoints");
  }

  pruneCheckpoints(): Promise<SystemActionResponse> {
    return this.client.request("api/ops/checkpoints/prune", { method: "POST" });
  }

  getHooks(): Promise<HookResponse> {
    return this.client.request("api/ops/hooks");
  }

  createHook(body: { event: string; command: string; matcher?: string | null; timeout?: number | null; approve?: boolean | null }): Promise<SystemActionResponse> {
    return this.client.request("api/ops/hooks", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  }

  deleteHook(event: string, command: string): Promise<SystemActionResponse> {
    return this.client.request("api/ops/hooks", {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ event, command })
    });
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

  getActionStatus(name: string, lines = 200): Promise<ActionStatusResponse> {
    const query = new URLSearchParams({ lines: String(lines) });
    return this.client.request(`api/actions/${encodeURIComponent(name)}/status?${query.toString()}`);
  }

  runCurator(): Promise<SystemActionResponse> {
    return this.client.request("api/curator/run", { method: "POST" });
  }
}
