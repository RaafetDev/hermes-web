export type ConnectorStatus = "connected" | "initiated" | "expired" | "revoked" | "failed" | "disconnected" | "unknown";
export type ConnectorConnectStatus = "active" | "initiated" | "failed" | "unknown";
export interface AccountConnectorItem {
  connector: string; name: string; connected: boolean; enabled: boolean;
  connection_status?: string | null; status: ConnectorStatus; connect_url?: string | null;
}
export interface AccountConnectorListResponse { available: boolean; connectors: AccountConnectorItem[]; }
export interface AccountConnectorCatalogEntry { slug: string; name: string; description: string; category: string; }
export interface AccountConnectorAccount {
  connection_id: string; connector: string; status: string; status_reason?: string | null;
  label: string; alias?: string | null; active: boolean; created_at: string; updated_at: string;
}
export interface AccountConnectorTool {
  slug: string; name: string; description: string; facet: string; deprecated: boolean; hints: string[];
}
export interface ConnectorPolicy {
  revision: string; mode: string; connectors: string[]; disabled_connectors: string[];
  tools: Record<string, string[]>; enabled_tags: string[]; disabled_tags: string[];
  member?: ConnectorPolicy | null; inherited: ConnectorPolicy[];
}
export interface ConnectionEnvField { name: string; required: boolean; secret: boolean; default?: string | null; prompt?: string | null; }
export interface ConnectionOperationTarget {
  name: string; kind: "connector" | "mcp" | "plugin" | "skill" | "unknown";
  action: "authorize" | "connect" | "enable" | "install" | "reconnect" | "unknown";
  state: "pending" | "initiated" | "connected" | "skipped" | "failed" | "expired" | "unavailable" | "not_connected" | "unknown";
  detail?: string | null; instructions?: string | null; discovery_error?: string | null;
  connect_url?: string | null; connection_id?: string | null; attempt?: string | null;
  required_env: ConnectionEnvField[]; tools: string[]; hint?: string | null;
}
export interface ConnectionOperationSnapshot {
  op_id: string; seq: number; deadline_at: number; timeout_seconds?: number | null;
  tool_call_id?: string | null; settled: boolean; settled_by?: string | null;
  targets: ConnectionOperationTarget[]; account_owned: boolean;
}
