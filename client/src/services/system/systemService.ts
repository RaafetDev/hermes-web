import { HermesHttpClient, type HermesHttpClientOptions } from "../http/httpClient";
import { normalizeSystemStats, normalizeSystemStatus, normalizeSystemUpdateCheck, normalizeSystemPortal, normalizeSystemCurator, normalizeGatewayMigrationPlan, normalizeGatewayMigrationStart, type SystemStatsResponse, type SystemStatusResponse, type SystemUpdateCheckResponse, type SystemPortalResponse, type SystemCuratorResponse, type SystemGatewayMigrationPlan, type SystemGatewayMigrationStartResponse } from "@hermes-web/shared/types";

export interface HermesSystemServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: HermesHttpClientOptions["authentication"];
  customHeaders?: Readonly<Record<string, string>>;
  /** The upstream allowlist scopes /api/status; system stats and update checks are unscoped. */
  profile?: string | null;
  fetcher?: typeof fetch;
}

/** Read-only System transport. REST profile scoping follows the upstream allowlist: /api/status is scoped; system stats and update checks are not. */
export class HermesSystemService {
  private readonly client: HermesHttpClient;
  constructor(options: HermesSystemServiceOptions) { this.client = new HermesHttpClient(options); }

  async getSystemStats(): Promise<SystemStatsResponse> {
    return normalizeSystemStats(await this.client.request<unknown>("api/system/stats"));
  }
  async getStatus(): Promise<SystemStatusResponse> {
    return normalizeSystemStatus(await this.client.request<unknown>("api/status"));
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
  async getGatewayMigrationPlan(): Promise<SystemGatewayMigrationPlan> {
    return normalizeGatewayMigrationPlan(await this.client.request<unknown>("api/gateway/migrate/plan"));
  }
  async startGatewayMigration(): Promise<SystemGatewayMigrationStartResponse> {
    return normalizeGatewayMigrationStart(await this.client.request<unknown>("api/gateway/migrate", { method: "POST" }));
  }
  async getPortal(): Promise<SystemPortalResponse> {
    return normalizeSystemPortal(await this.client.request<unknown>("api/portal"));
  }
  async getCurator(): Promise<SystemCuratorResponse> {
    return normalizeSystemCurator(await this.client.request<unknown>("api/curator"));
  }
  async setCuratorPaused(paused: boolean): Promise<void> {
    await this.client.request("api/curator/paused", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paused })
    });
  }
  async checkForUpdate(force = false): Promise<SystemUpdateCheckResponse> {
    const query = new URLSearchParams({ force: String(force) });
    return normalizeSystemUpdateCheck(await this.client.request<unknown>(`api/hermes/update/check?${query.toString()}`));
  }
}
