import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { AddMcpServerRequest, McpCatalogEntry, McpCatalogResponse, McpOAuthCancelResponse, McpOAuthFlowResponse, McpServer, McpServerTestResponse, McpServersResponse } from "@hermes-web/shared/types";

export interface HermesMcpServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
  profile?: string | null;
}

/** REST operations verified against Android's MCP servers screen. */
export class HermesMcpService {
  private readonly client: HermesHttpClient;
  private readonly profile: string | null;
  private envMutationQueue: Promise<void> = Promise.resolve();

  constructor(options: HermesMcpServiceOptions) {
    this.client = new HermesHttpClient(options);
    this.profile = options.profile ?? null;
  }

  async getServers(): Promise<McpServer[]> {
    const response = await this.client.request<McpServersResponse>("api/mcp/servers");
    return response.servers ?? [];
  }

  toggleServer(name: string, enabled: boolean): Promise<void> {
    return this.client.request(`api/mcp/servers/${encodeURIComponent(name)}/enabled`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled })
    });
  }

  async testServer(name: string): Promise<McpServerTestResponse> {
    const result = await this.client.request<Partial<McpServerTestResponse>>(
      `api/mcp/servers/${encodeURIComponent(name)}/test`, { method: "POST" }
    );
    return { ok: result.ok ?? false, error: result.error ?? null, tools: result.tools ?? [] };
  }

  deleteServer(name: string): Promise<void> {
    return this.client.request(`api/mcp/servers/${encodeURIComponent(name)}`, { method: "DELETE" });
  }

  addServer(body: AddMcpServerRequest): Promise<McpServer> {
    return this.client.request("api/mcp/servers", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  }

  startOAuthFlow(name: string): Promise<McpOAuthFlowResponse> {
    return this.client.request(`api/mcp/servers/${encodeURIComponent(name)}/auth`, { method: "POST" });
  }

  getOAuthFlowStatus(flowId: string): Promise<McpOAuthFlowResponse> {
    return this.client.request(`api/mcp/oauth/flows/${encodeURIComponent(flowId)}`);
  }

  cancelOAuthFlow(flowId: string): Promise<McpOAuthCancelResponse> {
    return this.client.request(`api/mcp/oauth/flows/${encodeURIComponent(flowId)}`, { method: "DELETE" });
  }

  updateServerEnv(serverName: string, key: string, value: string | null): Promise<void> {
    const update = async (): Promise<void> => {
      const config = await this.client.request<Record<string, unknown>>("api/config");
      const saved = config.mcp_servers;
      if (!saved || typeof saved !== "object" || Array.isArray(saved)) throw new Error("Saved MCP configuration is unavailable");
      const server = (saved as Record<string, unknown>)[serverName];
      if (!server || typeof server !== "object" || Array.isArray(server)) throw new Error("Server is not editable in the saved configuration");
      const envValue = (server as Record<string, unknown>).env;
      if (envValue != null && (typeof envValue !== "object" || Array.isArray(envValue))) throw new Error("Saved MCP environment is invalid");
      const env = { ...((envValue ?? {}) as Record<string, unknown>) };
      if (value == null) delete env[key]; else env[key] = value;
      const replacement = { ...saved as Record<string, unknown>, [serverName]: { ...server as Record<string, unknown>, env } };
      await this.client.request("api/mcp/servers", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ servers: replacement, ...(this.profile ? { profile: this.profile } : {}) })
      });
    };
    const result = this.envMutationQueue.then(update, update);
    this.envMutationQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  async getCatalog(): Promise<McpCatalogEntry[]> {
    const response = await this.client.request<McpCatalogResponse>("api/mcp/catalog");
    return response.entries ?? [];
  }

  installCatalogEntry(name: string, env?: Record<string, string>): Promise<{ name?: string; ok?: boolean }> {
    const body = { name, ...(env && Object.keys(env).length ? { env } : {}) };
    return this.client.request("api/mcp/catalog/install", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  }
}
