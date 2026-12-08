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
  private envMutationTail: Promise<void> = Promise.resolve();
  private oauthCleanupTail: Promise<boolean> = Promise.resolve(true);
  private failedOAuthCleanupFlowId: string | null = null;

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


  /** Preserve every saved MCP server field while changing only one environment value. */
  updateServerEnv(serverName: string, key: string, value: string | null): Promise<void> {
    const operation = this.envMutationTail.then(async () => {
      const config = await this.client.request<Record<string, unknown>>("api/config?include_defaults=false");
      const rawServers = config.mcp_servers;
      if (!rawServers || typeof rawServers !== "object" || Array.isArray(rawServers)) throw new Error("Saved MCP configuration is unavailable.");
      const servers = rawServers as Record<string, unknown>;
      const rawServer = servers[serverName];
      if (!rawServer || typeof rawServer !== "object" || Array.isArray(rawServer)) throw new Error("This server is not editable in the saved configuration.");
      const server = rawServer as Record<string, unknown>;
      const rawEnv = server.env;
      if (rawEnv != null && (typeof rawEnv !== "object" || Array.isArray(rawEnv))) throw new Error("Saved MCP environment is invalid.");
      const env = { ...((rawEnv ?? {}) as Record<string, unknown>) };
      if (value === null) delete env[key]; else env[key] = value;
      const replacement = { ...servers, [serverName]: { ...server, env } };
      await this.client.request("api/mcp/servers", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ servers: replacement, profile: this.profile })
      });
    });
    this.envMutationTail = operation.then(() => undefined, () => undefined);
    return operation;
  }

  private requestOAuthCancellation(flowId: string): Promise<McpOAuthCancelResponse> {
    return this.client.request("api/mcp/oauth/flows/" + encodeURIComponent(flowId), { method: "DELETE" });
  }

  startOAuth(name: string): Promise<McpOAuthFlowResponse> {
    return this.oauthCleanupTail.then(async previousCleanupSucceeded => {
      if (!previousCleanupSucceeded && this.failedOAuthCleanupFlowId) {
        const previousFlowId = this.failedOAuthCleanupFlowId;
        const cleanup = await this.requestOAuthCancellation(previousFlowId);
        if (!cleanup.ok) throw new Error("Failed to cancel previous OAuth authorization.");
        if (this.failedOAuthCleanupFlowId === previousFlowId) this.failedOAuthCleanupFlowId = null;
      }
      return this.client.request("api/mcp/servers/" + encodeURIComponent(name) + "/auth", { method: "POST" });
    });
  }
  getOAuthFlow(flowId: string): Promise<McpOAuthFlowResponse> {
    return this.client.request("api/mcp/oauth/flows/" + encodeURIComponent(flowId));
  }
  cancelOAuthFlow(flowId: string): Promise<McpOAuthCancelResponse> {
    const operation = this.oauthCleanupTail.then(async previousCleanupSucceeded => {
      if (!previousCleanupSucceeded && this.failedOAuthCleanupFlowId && this.failedOAuthCleanupFlowId !== flowId) {
        const previousFlowId = this.failedOAuthCleanupFlowId;
        const cleanup = await this.requestOAuthCancellation(previousFlowId);
        if (!cleanup.ok) throw new Error("Failed to cancel previous OAuth authorization.");
        if (this.failedOAuthCleanupFlowId === previousFlowId) this.failedOAuthCleanupFlowId = null;
      }
      try {
        const result = await this.requestOAuthCancellation(flowId);
        if (result.ok) {
          if (this.failedOAuthCleanupFlowId === flowId) this.failedOAuthCleanupFlowId = null;
        } else {
          this.failedOAuthCleanupFlowId = flowId;
        }
        return result;
      } catch (cause) {
        this.failedOAuthCleanupFlowId = flowId;
        throw cause;
      }
    });
    this.oauthCleanupTail = operation.then(result => result.ok, () => false);
    return operation;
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
