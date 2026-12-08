import { GatewayRpcError } from "../gateway/gatewaySocket";
import { mobileGatewayMethods } from "../gateway/methods";
import type { MobileGatewayMethod } from "../gateway/methods";
import type { AccountConnectorAccount, AccountConnectorCatalogEntry, AccountConnectorItem, AccountConnectorListResponse, AccountConnectorTool, ConnectorPolicy, ConnectionOperationSnapshot } from "@hermes-web/shared/types";
import { connectorSlugIsValid, parseConnectionOperation, parseConnectorList, parseConnectorPolicy } from "../../features/integrations/accountConnectorsModel";

export interface AccountConnectorsGateway { sendRpc<T = unknown>(method: MobileGatewayMethod, params?: Record<string, unknown>): Promise<T>; }
export interface AccountConnectorsServiceOptions { gateway: () => AccountConnectorsGateway | null; profile?: string | null; }
function objectRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function parseAccountOperation(raw: unknown): ConnectionOperationSnapshot {
  const row = objectRecord(raw);
  if (!row) throw new Error("Malformed connector operation response.");
  const operation = parseConnectionOperation({ ...row, owner: { type: "account" } });
  if (!operation.account_owned) throw new Error("Gateway returned an operation that is not owned by this account.");
  return operation;
}
export class AccountConnectorsService {
  constructor(private readonly options: AccountConnectorsServiceOptions) {}
  private get gateway(): AccountConnectorsGateway {
    const gateway = this.options.gateway();
    if (!gateway) throw new Error("Gateway connection is not ready.");
    return gateway;
  }
  private params(extra: Record<string, unknown> = {}): Record<string, unknown> {
    return { ...extra, ...(this.options.profile ? { profile: this.options.profile } : {}) };
  }
  private async rpc<T>(method: MobileGatewayMethod, params: Record<string, unknown>): Promise<T> {
    try { return await this.gateway.sendRpc<T>(method, this.params(params)); }
    catch (cause) { throw this.sanitizeError(cause); }
  }
  private sanitizeError(cause: unknown): Error {
    if (cause instanceof GatewayRpcError) {
      const reason = typeof cause.data === "object" && cause.data !== null && "reason" in cause.data
        ? String((cause.data as { reason?: unknown }).reason).toUpperCase() : "";
      if (cause.code === 4000 || reason === "INVALID_PARAMS") return new Error("Invalid connector request.");
      if (cause.code === 4001 || reason === "NOT_OWNER") return new Error("This connection is not owned by the active account.");
      if (cause.code === 4031 || reason === "CONNECTORS_UNAVAILABLE") return new Error("Account connectors are not available for this account.");
      if (cause.code === 5033 || reason === "UNSUPPORTED_RUNTIME") return new Error("Connectors must be managed on the account's compute host.");
      if (cause.code === 5034 && reason === "INVALID_CONNECTOR_RESPONSE") return new Error("Connector service returned an invalid response.");
      if (cause.code === -32601) return new Error("This gateway does not support account connectors.");
      return new Error("Connector request failed. Please try again.");
    }
    return new Error(cause instanceof Error ? cause.message : "Failed to communicate with the gateway.");
  }
  async list(): Promise<AccountConnectorListResponse> {
    const raw = await this.rpc<unknown>(mobileGatewayMethods.CONNECTORS_LIST, { owner: { type: "account" } });
    return parseConnectorList(raw);
  }
  async catalog(): Promise<AccountConnectorCatalogEntry[]> {
    const raw = await this.rpc<unknown>(mobileGatewayMethods.CONNECTORS_CATALOG, {});
    const rows = (raw as { connectors?: unknown })?.connectors;
    if (!Array.isArray(rows)) throw new Error("Malformed connector catalog response.");
    return rows.map(objectRecord).filter((row): row is Record<string, unknown> => row !== null && connectorSlugIsValid(String(row.slug ?? ""))).map(row => ({
      slug: String(row.slug), name: String(row.name ?? row.slug), description: String(row.description ?? ""), category: String(row.category ?? "")
    }));
  }
  async accounts(): Promise<AccountConnectorAccount[]> {
    const raw = await this.rpc<unknown>(mobileGatewayMethods.CONNECTORS_ACCOUNTS, {});
    const rows = (raw as { accounts?: unknown })?.accounts;
    if (!Array.isArray(rows)) throw new Error("Malformed connector accounts response.");
    return rows.map(objectRecord).filter((row): row is Record<string, unknown> => row !== null && typeof row.connection_id === "string" && typeof row.connector === "string").map(row => ({
      connection_id: String(row.connection_id), connector: String(row.connector), status: String(row.status ?? ""),
      status_reason: typeof row.status_reason === "string" ? row.status_reason : null, label: String(row.label ?? row.connector),
      alias: typeof row.alias === "string" ? row.alias : null, active: row.active === true,
      created_at: String(row.created_at ?? ""), updated_at: String(row.updated_at ?? "")
    }));
  }
  async connect(slugs: string[], reconnect = false): Promise<ConnectionOperationSnapshot> {
    if (!slugs.length || slugs.some(slug => !connectorSlugIsValid(slug))) throw new TypeError("Select one or more valid connector identifiers.");
    const raw = await this.rpc<unknown>(mobileGatewayMethods.CONNECTORS_CONNECT, { owner: { type: "account" }, connectors: slugs, reconnect });
    return parseAccountOperation(raw);
  }
  async operationStatus(opId: string): Promise<ConnectionOperationSnapshot> {
    const raw = await this.rpc<unknown>(mobileGatewayMethods.CONNECTORS_OPERATION_STATUS, { owner: { type: "account" }, op_id: opId });
    return parseAccountOperation(raw);
  }
  async wakeOperation(opId: string): Promise<void> {
    await this.rpc<unknown>(mobileGatewayMethods.CONNECTORS_OPERATION_WAKE, { owner: { type: "account" }, op_id: opId });
  }
  async respond(opId: string, target: string, approved: boolean, env: Record<string, string>, allowedEnv: string[]): Promise<void> {
    const safeEnv = approved ? Object.fromEntries(Object.entries(env).filter(([key]) => allowedEnv.includes(key))) : {};
    await this.rpc(mobileGatewayMethods.CONNECTION_RESPOND, {
      owner: { type: "account" }, op_id: opId,
      result: { targets: [{ name: target, status: approved ? "approved" : "skipped", ...(Object.keys(safeEnv).length ? { env: safeEnv } : {}) }] }
    });
  }
  async continueOperation(opId: string): Promise<void> {
    await this.rpc(mobileGatewayMethods.CONNECTION_RESPOND, { owner: { type: "account" }, op_id: opId, result: { settled_by: "continue" } });
  }
  async remove(connectionId: string): Promise<void> {
    if (!connectionId.trim()) throw new TypeError("Connection ID is required.");
    const raw = await this.rpc<{ status?: string; connection_id?: string }>(mobileGatewayMethods.CONNECTORS_ACCOUNTS_REMOVE, { connection_id: connectionId });
    if (raw.status !== "removed" || raw.connection_id !== connectionId) throw new Error("Gateway did not confirm account disconnection.");
  }
  async tools(slug: string, refresh = false): Promise<AccountConnectorTool[]> {
    if (!connectorSlugIsValid(slug)) throw new TypeError("Invalid connector identifier.");
    const raw = await this.rpc<{ tools?: unknown }>(mobileGatewayMethods.CONNECTORS_TOOLS, { slug, ...(refresh ? { refresh: true } : {}) });
    if (!Array.isArray(raw.tools)) throw new Error("Malformed connector tools response.");
    return raw.tools.map(objectRecord).filter((row): row is Record<string, unknown> => row !== null && typeof row.slug === "string").map(row => ({
      slug: String(row.slug), name: String(row.name ?? row.slug), description: String(row.description ?? ""),
      facet: String(row.facet ?? ""), deprecated: row.deprecated === true,
      hints: Array.isArray(row.hints) ? row.hints.filter((x): x is string => typeof x === "string") : []
    }));
  }
  async policy(): Promise<ConnectorPolicy> {
    const raw = await this.rpc<unknown>(mobileGatewayMethods.CONNECTORS_POLICY_GET, {});
    return parseConnectorPolicy(raw);
  }
  async setConnectorEnabled(slug: string, enabled: boolean, revision: string): Promise<ConnectorPolicy> {
    return this.setPolicy({ type: "connector", connector: slug, enabled }, revision);
  }
  async setDisabledTools(slug: string, disabledTools: string[], revision: string): Promise<ConnectorPolicy> {
    return this.setPolicy({ type: "tools", connector: slug, disabled_tools: disabledTools }, revision);
  }
  private async setPolicy(change: Record<string, unknown>, revision: string): Promise<ConnectorPolicy> {
    if (!connectorSlugIsValid(String(change.connector ?? "")) || !revision.trim()) throw new TypeError("Connector policy revision is required.");
    await this.rpc(mobileGatewayMethods.CONNECTORS_POLICY_SET, { change, expected_revision: revision });
    return this.policy();
  }
}
