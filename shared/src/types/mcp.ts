export interface McpServersResponse {
  servers: McpServer[];
}
export interface McpServer {
  name: string;
  transport?: string | null;
  url?: string | null;
  command?: string | null;
  args?: string[] | null;
  env?: Record<string, string> | null;
  enabled: boolean;
  status?: string | null;
  error?: string | null;
  auth?: string | null;
  tools?: unknown;
  source?: string;
  plugin?: string | null;
}
export interface McpServerToolInfo {
  name: string;
  description?: string | null;
  schema_chars?: number | null;
}
export interface McpServerTestResponse {
  ok: boolean;
  error?: string | null;
  tools: McpServerToolInfo[];
}
export interface AddMcpServerRequest {
  name: string;
  url?: string | null;
  command?: string | null;
  args?: string[] | null;
  env?: Record<string, string> | null;
  auth?: "none" | "header" | "oauth" | null;
  bearerToken?: string | null;
}
export interface McpCatalogResponse {
  entries: McpCatalogEntry[];
}
export interface McpCatalogEntry {
  name: string;
  description?: string | null;
  source?: string | null;
  url?: string | null;
  command?: string | null;
  args?: string[] | null;
  required_env?: McpCatalogEnvVar[] | null;
  installed?: boolean;
  enabled?: boolean;
}
export interface McpCatalogEnvVar {
  name: string;
  prompt?: string | null;
  description?: string | null;
  required?: boolean;
}
export interface McpCatalogInstallRequest {
  name: string;
  env?: Record<string, string> | null;
}

export interface McpOAuthFlowResponse {
  flowId: string;
  serverName: string;
  status: string;
  authorizationUrl?: string | null;
  error?: string | null;
}
export interface McpOAuthCancelResponse {
  ok: boolean;
  status: string;
}
