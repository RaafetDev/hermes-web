import { HermesHttpClient, type HermesHttpClientOptions } from "../http/httpClient";
import { normalizeSystemStats, normalizeSystemStatus, normalizeSystemUpdateCheck, normalizeSystemPortal, normalizeSystemCurator, normalizeGatewayMigrationPlan, normalizeGatewayMigrationStart, normalizeCredentialPool, normalizeSystemAction, normalizeSystemActionStatus, normalizeCheckpoints, normalizeHooks, normalizeDebugShare, normalizeUpdateReceipt, type SystemUpdateReceiptResponse, type SystemDebugShareResponse, type SystemCheckpointsResponse, type SystemHooksResponse, type SystemHookCreateRequest, type SystemHookDeleteRequest, type SystemActionStatusResponse, type SystemCredentialPoolResponse, type SystemCredentialPoolAddRequest, type SystemActionResponse, type SystemStatsResponse, type SystemStatusResponse, type SystemUpdateCheckResponse, type SystemPortalResponse, type SystemCuratorResponse, type SystemGatewayMigrationPlan, type SystemGatewayMigrationStartResponse } from "@hermes-web/shared/types";

export interface HermesSystemServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: HermesHttpClientOptions["authentication"];
  customHeaders?: Readonly<Record<string, string>>;
  /** The existing upstream allowlist scopes status, gateway, portal, curator and credential routes; host stats, update checks and action status are unscoped. */
  profile?: string | null;
  fetcher?: typeof fetch;
}

/** System REST transport. Profile query behavior is delegated to the source-derived REST allowlist. */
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
  updateHermes(): Promise<SystemActionResponse> {
    return this.client.request<unknown>("api/hermes/update", { method: "POST" }).then(normalizeSystemAction);
  }
  async getUpdateReceipt(): Promise<SystemUpdateReceiptResponse> {
    return normalizeUpdateReceipt(await this.client.request<unknown>("api/hermes/update/receipt"));
  }
  async importBackup(file: File): Promise<SystemActionResponse> {
    const maxBytes = 100 * 1024 * 1024;
    if (file.size > maxBytes) throw new TypeError("Selected backup exceeds the 100 MiB upload limit");
    const form = new FormData();
    form.append("force", "false");
    form.append("file", file, file.name);
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/import-upload", {
      method: "POST",
      body: form
    }));
  }
  async triggerBackup(): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/backup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    }));
  }
  downloadBackup(archive: string): Promise<Response> {
    if (!archive.trim()) throw new TypeError("Backup archive path is required");
    const query = new URLSearchParams({ archive });
    return this.client.requestRaw(`api/ops/backup/download?${query.toString()}`);
  }
  async runDebugShare(redact: boolean): Promise<SystemDebugShareResponse> {
    return normalizeDebugShare(await this.client.request<unknown>("api/ops/debug-share", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ redact })
    }));
  }
  async getCheckpoints(): Promise<SystemCheckpointsResponse> {
    return normalizeCheckpoints(await this.client.request<unknown>("api/ops/checkpoints"));
  }
  async pruneCheckpoints(): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/checkpoints/prune", { method: "POST" }));
  }
  async getHooks(): Promise<SystemHooksResponse> {
    return normalizeHooks(await this.client.request<unknown>("api/ops/hooks"));
  }
  async createHook(body: SystemHookCreateRequest): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/hooks", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    }));
  }
  async deleteHook(body: SystemHookDeleteRequest): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/hooks", {
      method: "DELETE", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    }));
  }
  async runDoctor(): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/doctor", { method: "POST" }));
  }
  async runSecurityAudit(): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/security-audit", { method: "POST" }));
  }
  async runPromptSize(): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/prompt-size", { method: "POST" }));
  }
  async runDump(): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/dump", { method: "POST" }));
  }
  async runConfigMigrate(): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/ops/config-migrate", { method: "POST" }));
  }
  async runUpdateSkills(): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/skills/hub/update", { method: "POST" }));
  }
  async runCurator(): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/curator/run", { method: "POST" }));
  }
  async getActionStatus(name: string, lines = 200): Promise<SystemActionStatusResponse> {
    if (!name.trim()) throw new TypeError("Action name is required");
    if (!Number.isInteger(lines) || lines < 1) throw new TypeError("Action log line count must be a positive integer");
    const query = new URLSearchParams({ lines: String(lines) });
    return normalizeSystemActionStatus(await this.client.request<unknown>(`api/actions/${encodeURIComponent(name)}/status?${query.toString()}`));
  }
  async getCredentialPool(): Promise<SystemCredentialPoolResponse> {
    return normalizeCredentialPool(await this.client.request<unknown>("api/credentials/pool"));
  }
  async addCredentialPoolEntry(body: SystemCredentialPoolAddRequest): Promise<SystemActionResponse> {
    return normalizeSystemAction(await this.client.request<unknown>("api/credentials/pool", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }));
  }
  async removeCredentialPoolEntry(provider: string, index: number): Promise<SystemActionResponse> {
    if (!provider.trim()) throw new TypeError("Credential provider is required");
    if (!Number.isInteger(index) || index < 0) throw new TypeError("Credential index must be a non-negative integer");
    const path = `api/credentials/pool/${encodeURIComponent(provider)}/${index}`;
    return normalizeSystemAction(await this.client.request<unknown>(path, { method: "DELETE" }));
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
