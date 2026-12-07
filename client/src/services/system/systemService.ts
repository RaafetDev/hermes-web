import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { ActionStatusResponse, CheckpointsResponse, CredentialPoolResponse, CuratorResponse, DebugShareResponse, DoctorResponse, GatewayMigrationPlan, GatewayMigrationStartResponse, HookResponse, PortalResponse, SystemActionResponse, SystemStatsResponse, SystemStatusResponse, UpdateCheckResponse, UpdateReceiptResponse } from "@hermes-web/shared/types";

export interface HermesSystemServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
  profile?: string | null;
}

/** Source-backed REST operations exposed by Android's System screen. */
export class HermesSystemService {
  private readonly client: HermesHttpClient;

  constructor(options: HermesSystemServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  runDoctor(): Promise<DoctorResponse> {
    return this.client.request("api/ops/doctor", { method: "POST" });
  }

  runSecurityAudit(): Promise<SystemActionResponse> {
    return this.client.request("api/ops/security-audit", { method: "POST" });
  }

  runPromptSize(): Promise<SystemActionResponse> {
    return this.client.request("api/ops/prompt-size", { method: "POST" });
  }

  runDump(): Promise<SystemActionResponse> {
    return this.client.request("api/ops/dump", { method: "POST" });
  }

  runConfigMigrate(): Promise<SystemActionResponse> {
    return this.client.request("api/ops/config-migrate", { method: "POST" });
  }

  updateSkillsFromHub(): Promise<SystemActionResponse> {
    return this.client.request("api/skills/hub/update", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({})
    });
  }

  checkForUpdate(force = false): Promise<UpdateCheckResponse> {
    const query = new URLSearchParams({ force: String(force) });
    return this.client.request(`api/hermes/update/check?${query.toString()}`);
  }

  applyUpdate(): Promise<SystemActionResponse> {
    return this.client.request("api/hermes/update", { method: "POST" });
  }

  getUpdateReceipt(): Promise<UpdateReceiptResponse> {
    return this.client.request("api/hermes/update/receipt");
  }

  async getGatewayMigrationPlan(): Promise<GatewayMigrationPlan> {
    const raw = await this.client.request<Partial<GatewayMigrationPlan>>("api/gateway/migrate/plan");
    return {
      default_home: raw.default_home ?? null,
      profiles: raw.profiles ?? [],
      multiplex_flag_on: raw.multiplex_flag_on ?? false,
      live_served: raw.live_served ?? null,
      already_multiplexed: raw.already_multiplexed ?? false,
      interrupted: raw.interrupted ?? false,
      blockers: raw.blockers ?? [],
      notices: raw.notices ?? [],
      eligible: raw.eligible ?? false,
      command: raw.command ?? null
    };
  }

  startGatewayMigration(): Promise<GatewayMigrationStartResponse> {
    return this.client.request("api/gateway/migrate", { method: "POST" });
  }

  triggerBackup(): Promise<SystemActionResponse> {
    return this.client.request("api/ops/backup", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({})
    });
  }

  downloadBackup(archive: string): Promise<Response> {
    const query = new URLSearchParams({ archive });
    return this.client.requestStream(`api/ops/backup/download?${query.toString()}`);
  }

  importBackup(file: File, force = false): Promise<SystemActionResponse> {
    if (file.size > 100 * 1024 * 1024) throw new RangeError("Selected backup exceeds the 100 MiB upload limit");
    const body = new FormData();
    body.append("force", String(force));
    body.append("file", file, file.name);
    return this.client.request("api/ops/import-upload", { method: "POST", body });
  }

  runDebugShare(redact: boolean): Promise<DebugShareResponse> {
    return this.client.request("api/ops/debug-share", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ redact })
    });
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
