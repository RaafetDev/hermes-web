import { describe, expect, it, vi } from "vitest";
import { mobileGatewayMethods } from "../gateway/methods";
import { GatewayRpcError } from "../gateway/gatewaySocket";
import { HermesVaultService } from "./vaultService";
describe("HermesVaultService", () => {
  it("loads source status and item metadata without exposing credential values", async () => {
    const gateway = { sendRpc: vi.fn()
      .mockResolvedValueOnce({ sources: [{ name: "local", display_name: "Local", enabled: true, installed: true, unlocked: true }, { name: "1password", display_name: "1Password", needs_unlock: true, installed: true }] })
      .mockResolvedValueOnce({ items: [{ id: "i1", backend: "local", kind: "login", label: "Example", identifier: "alice", has_otp: true }] }) };
    const service = new HermesVaultService(() => gateway);
    const sources = await service.getSources();
    const items = await service.listItems();
    expect(gateway.sendRpc.mock.calls.map(call => call[0])).toEqual([mobileGatewayMethods.VAULT_SOURCES, mobileGatewayMethods.VAULT_LIST]);
    expect(sources[1]).toMatchObject({ name: "1password", needs_unlock: true, installed: true, unlocked: false });
    expect(items[0]).toMatchObject({ id: "i1", label: "Example", identifier: "alice", has_otp: true });
    expect(JSON.stringify(items)).not.toContain("password");
  });
  it("sends exact source enable, unlock and lock RPC parameters", async () => {
    const gateway = { sendRpc: vi.fn()
      .mockResolvedValueOnce({ enabled: true })
      .mockResolvedValueOnce({ unlocked: true })
      .mockResolvedValueOnce({ locked: true })
      .mockResolvedValueOnce({ locked: true }) };
    const service = new HermesVaultService(() => gateway);
    expect(await service.setSourceEnabled("1password", true)).toBe(true);
    expect(await service.unlockSource("1password", "secret")).toBe(true);
    expect(await service.lockSource("1password")).toBe(true);
    expect(await service.lockSource()).toBe(true);
    expect(gateway.sendRpc.mock.calls).toEqual([
      [mobileGatewayMethods.VAULT_SOURCE_SET, { name: "1password", enabled: true }],
      [mobileGatewayMethods.VAULT_UNLOCK, { name: "1password", password: "secret" }],
      [mobileGatewayMethods.VAULT_LOCK, { name: "1password" }],
      [mobileGatewayMethods.VAULT_LOCK, {}]
    ]);
  });
  it("sanitizes RPC failures so secret-bearing unlock requests are never echoed", async () => {
    const service = new HermesVaultService(() => ({ sendRpc: vi.fn().mockRejectedValue(new GatewayRpcError(4000, "bad password: secret")) }));
    await expect(service.unlockSource("1password", "secret")).rejects.toThrow("Credential vault request failed");
    await expect(service.unlockSource("1password", "secret")).rejects.not.toThrow("secret");
  });
  it("requires an active gateway and validates response envelopes", async () => {
    const disconnected = new HermesVaultService(() => null);
    await expect(disconnected.getSources()).rejects.toThrow("Gateway connection is not ready");
    const malformed = new HermesVaultService(() => ({ sendRpc: vi.fn().mockResolvedValue(null) }));
    await expect(malformed.getSources()).rejects.toThrow("Malformed vault sources");
  });
});
