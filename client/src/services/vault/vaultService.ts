import { mobileGatewayMethods } from "../gateway/methods";
import { GatewayRpcError } from "../gateway/gatewaySocket";
import type { MobileGatewayMethod } from "../gateway/methods";
import type { VaultItem, VaultSource, VaultSourceSetResponse, VaultUnlockResponse, VaultLockResponse } from "@hermes-web/shared/types";

export interface VaultGateway { sendRpc<T = unknown>(method: MobileGatewayMethod, params?: Record<string, unknown>): Promise<T>; }
export interface VaultServiceOptions { gateway: () => VaultGateway | null; }
function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
export class HermesVaultService {
  constructor(private readonly gatewayProvider: () => VaultGateway | null) {}
  private get gateway(): VaultGateway {
    const gateway = this.gatewayProvider();
    if (!gateway) throw new Error("Gateway connection is not ready.");
    return gateway;
  }
  private async rpc<T>(method: MobileGatewayMethod, params: Record<string, unknown> = {}): Promise<T> {
    try { return await this.gateway.sendRpc<T>(method, params); }
    catch (cause) {
      if (cause instanceof Error && cause.message === "Gateway connection is not ready.") throw cause;
      if (cause instanceof GatewayRpcError && cause.code === -32601) throw new Error("This gateway does not support the credential vault.");
      throw new Error("Credential vault request failed. Check the source state and try again.");
    }
  }
  async getSources(): Promise<VaultSource[]> {
    const result = await this.rpc<unknown>(mobileGatewayMethods.VAULT_SOURCES);
    if (!isRecord(result)) throw new Error("Malformed vault sources response.");
    const rows = Array.isArray(result.sources) ? result.sources : [];
    return rows.filter(isRecord).map(row => ({
      name: String(row.name ?? ""), display_name: String(row.display_name ?? row.name ?? ""),
      enabled: row.enabled === true, needs_unlock: row.needs_unlock === true,
      unlocked: row.unlocked === true, installed: row.installed === true
    })).filter(source => source.name.length > 0);
  }
  async listItems(): Promise<VaultItem[]> {
    const result = await this.rpc<unknown>(mobileGatewayMethods.VAULT_LIST);
    if (!isRecord(result)) throw new Error("Malformed vault items response.");
    const rows = Array.isArray(result.items) ? result.items : [];
    return rows.filter(isRecord).map(row => ({
      id: String(row.id ?? ""), backend: String(row.backend ?? "local"), kind: String(row.kind ?? "login"),
      label: String(row.label ?? ""), origin: typeof row.origin === "string" ? row.origin : null,
      created_at: typeof row.created_at === "string" ? row.created_at : null,
      identifier_type: typeof row.identifier_type === "string" ? row.identifier_type : null,
      identifier: typeof row.identifier === "string" ? row.identifier : null, has_otp: row.has_otp === true
    })).filter(item => item.id.length > 0);
  }
  async setSourceEnabled(name: string, enabled: boolean): Promise<boolean> {
    const result = await this.rpc<VaultSourceSetResponse>(mobileGatewayMethods.VAULT_SOURCE_SET, { name, enabled });
    return result.enabled === enabled;
  }
  async unlockSource(name: string, password: string): Promise<boolean> {
    const result = await this.rpc<VaultUnlockResponse>(mobileGatewayMethods.VAULT_UNLOCK, { name, password });
    return result.unlocked === true;
  }
  async lockSource(name?: string | null): Promise<boolean> {
    const result = await this.rpc<VaultLockResponse>(mobileGatewayMethods.VAULT_LOCK, name ? { name } : {});
    return result.locked === true;
  }
}
