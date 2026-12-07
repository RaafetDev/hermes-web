import { HermesHttpClient, type HermesHttpClientOptions } from "../http/httpClient";
import type { HermesGatewaySocket } from "../gateway/gatewaySocket";
import { mobileGatewayMethods } from "../gateway/methods";
import {
  normalizePluginsHub, normalizePluginCatalog, normalizeAgentPluginRow, normalizePluginManageSettingsResult,
  normalizePluginUpdateAll, normalizePluginAutoUpdate, normalizePluginRemoval,
  type PluginsHubResponse, type PluginCatalogResponse, type AgentPluginRow,
  type PluginsManageSettingsResult, type PluginUpdateAllResult, type PluginAutoUpdateState,
  type PluginRemovalResult, type AgentPluginInstallBody, type PluginProvidersPutRequest
} from "@hermes-web/shared/types";

export interface HermesPluginsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: HermesHttpClientOptions["authentication"];
  profile: string;
  getSocket: () => HermesGatewaySocket | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}
interface CachedPlugins { loadedAt: number; value: PluginsHubResponse }

function serializeInstallBody(body: AgentPluginInstallBody): Record<string, unknown> {
  const result: Record<string, unknown> = { identifier: body.identifier };
  if (body.force) result.force = true;
  if (!body.enable) result.enable = false;
  if (body.catalog_name !== null) result.catalog_name = body.catalog_name;
  if (body.ref !== null) result.ref = body.ref;
  return result;
}

/** REST plugin catalog/install operations plus the canonical plugins.manage gateway RPC. */
export class HermesPluginsService {
  private readonly client: HermesHttpClient;
  private readonly getSocket: () => HermesGatewaySocket | null;
  readonly profile: string;
  private cachedPlugins: CachedPlugins | null = null;
  private readonly cacheTtlMs = 5 * 60 * 1000;

  constructor(options: HermesPluginsServiceOptions) {
    this.client = new HermesHttpClient(options);
    this.profile = options.profile;
    this.getSocket = options.getSocket;
  }

  getCachedPlugins(): PluginsHubResponse | null {
    if (!this.cachedPlugins) return null;
    if (Date.now() - this.cachedPlugins.loadedAt > this.cacheTtlMs) {
      this.cachedPlugins = null;
      return null;
    }
    return this.cachedPlugins.value;
  }
  cachePlugins(value: PluginsHubResponse): void { this.cachedPlugins = { loadedAt: Date.now(), value }; }
  clearPluginsCache(): void { this.cachedPlugins = null; }

  async fetchPlugins(): Promise<PluginsHubResponse> {
    const value = normalizePluginsHub(await this.client.request<unknown>("api/dashboard/plugins/hub"));
    this.cachePlugins(value);
    return value;
  }
  async getPluginCatalog(): Promise<PluginCatalogResponse> {
    return normalizePluginCatalog(await this.client.request<unknown>("api/dashboard/plugins/catalog"));
  }
  async installPlugin(body: AgentPluginInstallBody): Promise<void> {
    await this.client.request<void>("api/dashboard/agent-plugins/install", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(serializeInstallBody(body))
    });
  }
  async updatePlugin(name: string, acceptCapabilities: boolean): Promise<import("@hermes-web/shared/types").PluginUpdateResult> {
    const result = await this.client.request<unknown>(`api/dashboard/agent-plugins/${encodeURIComponent(name)}/update`, {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ accept_capabilities: acceptCapabilities })
    });
    const { normalizePluginUpdate } = await import("@hermes-web/shared/types");
    return normalizePluginUpdate(result);
  }
  async enablePlugin(name: string): Promise<void> {
    await this.client.request<void>(`api/dashboard/agent-plugins/${encodeURIComponent(name)}/enable`, { method: "POST" });
  }
  async disablePlugin(name: string): Promise<void> {
    await this.client.request<void>(`api/dashboard/agent-plugins/${encodeURIComponent(name)}/disable`, { method: "POST" });
  }
  async rescanPlugins(): Promise<void> {
    await this.client.request<void>("api/dashboard/plugins/rescan");
  }
  async savePluginProviders(body: PluginProvidersPutRequest): Promise<void> {
    await this.client.request<void>("api/dashboard/plugin-providers", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  }
  async setPluginVisibility(name: string, hidden: boolean): Promise<void> {
    await this.client.request<void>(`api/dashboard/plugins/${encodeURIComponent(name)}/visibility`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ hidden })
    });
  }
  async updateEnvVar(key: string, value: string): Promise<void> {
    await this.client.request<void>("api/env", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ key, value })
    });
  }

  private async manage<T>(params: Record<string, unknown>): Promise<T> {
    const socket = this.getSocket();
    if (!socket || (socket.status !== "open" && socket.status !== "ready")) {
      throw new Error("The Hermes gateway must be connected to manage plugins.");
    }
    return socket.sendRpc<T>(mobileGatewayMethods.PLUGINS_MANAGE, params);
  }
  async listPlugins(profile = this.profile): Promise<AgentPluginRow[]> {
    const result = await this.manage<unknown>({ action: "list", ...(profile ? { profile } : {}) });
    const rows = typeof result === "object" && result !== null ? (result as { plugins?: unknown }).plugins : null;
    return Array.isArray(rows) ? rows.map(normalizeAgentPluginRow) : [];
  }
  async saveSettings(key: string, values: Record<string, unknown>, profile = this.profile): Promise<PluginsManageSettingsResult> {
    return normalizePluginManageSettingsResult(await this.manage<unknown>({
      action: "settings", key, values, ...(profile ? { profile } : {})
    }));
  }
  async updateAll(profile = this.profile): Promise<PluginUpdateAllResult> {
    return normalizePluginUpdateAll(await this.manage<unknown>({ action: "update_all", ...(profile ? { profile } : {}) }));
  }
  async autoUpdateState(profile = this.profile): Promise<PluginAutoUpdateState> {
    return normalizePluginAutoUpdate(await this.manage<unknown>({ action: "auto_update", ...(profile ? { profile } : {}) }));
  }
  async setAutoUpdate(enabled: boolean, profile = this.profile): Promise<PluginAutoUpdateState> {
    return normalizePluginAutoUpdate(await this.manage<unknown>({ action: "auto_update", enable: enabled, ...(profile ? { profile } : {}) }));
  }
  async removePlugin(name: string): Promise<PluginRemovalResult> {
    return normalizePluginRemoval(await this.manage<unknown>({ action: "remove", name }));
  }
}
