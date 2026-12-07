import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { AddMcpServerRequest, McpCatalogEntry, McpCatalogResponse, McpServer, McpServerTestResponse, McpServersResponse } from "@hermes-web/shared/types";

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

  constructor(options: HermesMcpServiceOptions) {
    this.client = new HermesHttpClient(options);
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
