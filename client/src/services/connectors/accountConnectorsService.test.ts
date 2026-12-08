import { describe, expect, it, vi } from "vitest";
import { mobileGatewayMethods } from "../gateway/methods";
import { AccountConnectorsService } from "./accountConnectorsService";
import { connectorPolicyAllows, connectorToolAllowed, connectorStatus, parseConnectionOperation, parseConnectorList, parseConnectorPolicy, safeConnectorUrl } from "../../features/integrations/accountConnectorsModel";
describe("AccountConnectorsService", () => {
  it("uses account owner and active profile for connector catalog/list/accounts", async () => {
    const gateway = { sendRpc: vi.fn()
      .mockResolvedValueOnce({ connectors: [{ connector: "linear", connected: true, name: "Linear" }] })
      .mockResolvedValueOnce({ connectors: [{ slug: "linear", name: "Linear", description: "Tasks", category: "work" }] })
      .mockResolvedValueOnce({ accounts: [{ connection_id: "c1", connector: "linear", status: "active", label: "Work", active: true }] }) };
    const service = new AccountConnectorsService({ gateway: () => gateway, profile: "work" });
    await service.list(); await service.catalog(); await service.accounts();
    expect(gateway.sendRpc.mock.calls.map(call => call[0])).toEqual([mobileGatewayMethods.CONNECTORS_LIST, mobileGatewayMethods.CONNECTORS_CATALOG, mobileGatewayMethods.CONNECTORS_ACCOUNTS]);
    expect(gateway.sendRpc.mock.calls[0]![1]).toEqual({ owner: { type: "account" }, profile: "work" });
    expect(gateway.sendRpc.mock.calls[1]![1]).toEqual({ profile: "work" });
  });
  it("connects and parses an account-owned operation with owner/profile fencing", async () => {
    const snapshot = { op_id: "op1", seq: 1, deadline_at: 2000000000, settled: false, owner: { type: "account" }, targets: [{ name: "linear", kind: "connector", action: "authorize", state: "pending", required_env: [] }] };
    const gateway = { sendRpc: vi.fn().mockResolvedValueOnce(snapshot) };
    const service = new AccountConnectorsService({ gateway: () => gateway, profile: "default" });
    const result = await service.connect(["linear"]);
    expect(result.account_owned).toBe(true);
    expect(gateway.sendRpc.mock.calls[0]![1]).toEqual({ owner: { type: "account" }, connectors: ["linear"], reconnect: false, profile: "default" });
  });
  it("filters approval secrets to the target's declared environment allowlist", async () => {
    const gateway = { sendRpc: vi.fn().mockResolvedValueOnce({ ok: true }) };
    const service = new AccountConnectorsService({ gateway: () => gateway, profile: "work" });
    await service.respond("op", "linear", true, { LINEAR_TOKEN: "secret", OTHER: "bad" }, ["LINEAR_TOKEN"]);
    expect(gateway.sendRpc.mock.calls[0]![0]).toBe(mobileGatewayMethods.CONNECTION_RESPOND);
    expect(gateway.sendRpc.mock.calls[0]![1]).toEqual({ owner: { type: "account" }, op_id: "op", result: { targets: [{ name: "linear", status: "approved", env: { LINEAR_TOKEN: "secret" } }] }, profile: "work" });
  });
  it("sets connector and tool policy using optimistic revision and removes only confirmed accounts", async () => {
    const policy = { effective: { revision: "r2", mode: "allow", connectors: ["linear"], disabled_connectors: [], tools: {} }, layers: [{ kind: "member", revision: "r2", body: { revision: "r2", mode: "allow", connectors: ["linear"], disabled_connectors: [], tools: {} } }] };
    const gateway = { sendRpc: vi.fn().mockResolvedValueOnce({ effective: {} }).mockResolvedValueOnce(policy).mockResolvedValueOnce({ effective: {} }).mockResolvedValueOnce(policy).mockResolvedValueOnce({ status: "removed", connection_id: "c1" }) };
    const service = new AccountConnectorsService({ gateway: () => gateway });
    await service.setConnectorEnabled("linear", false, "r1");
    await service.setDisabledTools("linear", ["create_issue"], "r2");
    await service.remove("c1");
    expect(gateway.sendRpc.mock.calls[0]![1]).toEqual({ change: { type: "connector", connector: "linear", enabled: false }, expected_revision: "r1" });
    expect(gateway.sendRpc.mock.calls[2]![1]).toEqual({ change: { type: "tools", connector: "linear", disabled_tools: ["create_issue"] }, expected_revision: "r2" });
    expect(gateway.sendRpc.mock.calls[4]![1]).toEqual({ connection_id: "c1" });
  });
});
describe("account connector parsing and policy", () => {
  it("normalizes connector status with explicit connected flag precedence", () => {
    expect(connectorStatus(true, "expired")).toBe("connected");
    expect(connectorStatus(false, "active")).toBe("disconnected");
    expect(connectorStatus(null, "authorized")).toBe("connected");
  });
  it("rejects malformed list and unsafe connect URLs", () => {
    expect(() => parseConnectorList({ connectors: [{ connector: "not valid" }] })).toThrow("no valid");
    expect(safeConnectorUrl("http://example.com")).toBeNull();
    expect(safeConnectorUrl("https://user:pass@example.com/auth")).toBeNull();
    expect(safeConnectorUrl("https:\\\\example.com/auth")).toBeNull();
    expect(safeConnectorUrl("https://example.com/auth")).toBe("https://example.com/auth");
  });
  it("parses operation snapshot with secret defaults stripped", () => {
    const operation = parseConnectionOperation({ op_id: "op", seq: 2, deadline_at: 2000000000, owner: { type: "account" }, targets: [{ name: "linear", kind: "connector", action: "authorize", state: "pending", required_env: [{ name: "TOKEN", secret: true, default: "never" }, { name: "REGION", secret: false, default: "us" }] }] });
    expect(operation.account_owned).toBe(true);
    expect(operation.targets[0]!.required_env).toEqual([{ name: "TOKEN", required: false, secret: true, prompt: null }, { name: "REGION", required: false, secret: false, default: "us", prompt: null }]);
  });
  it("evaluates connector and tool policy with inherited tag restrictions", () => {
    const policy = parseConnectorPolicy({ effective: { revision: "r", mode: "allow", connectors: ["linear"], disabled_connectors: [], tools: {}, enabled_tags: ["read"], disabled_tags: ["admin"] }, layers: [] });
    expect(connectorPolicyAllows(policy, "linear")).toBe(true);
    expect(connectorToolAllowed(policy, "linear", { slug: "list", hints: ["read"] })).toBe(true);
    expect(connectorToolAllowed(policy, "linear", { slug: "delete", hints: ["admin"] })).toBe(false);
  });
});
