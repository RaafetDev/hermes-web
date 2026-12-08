import type { AccountConnectorItem, ConnectorPolicy, ConnectionOperationSnapshot, ConnectionOperationTarget } from "@hermes-web/shared/types";

const SLUG = /^[a-z0-9][a-z0-9_-]*$/;
function record(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value) ? value as Record<string, unknown> : null;
}
function text(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
function bool(value: unknown, fallback = false): boolean {
  if (typeof value === "boolean") return value;
  if (value === 1 || value === "1" || value === "true") return true;
  if (value === 0 || value === "0" || value === "false") return false;
  return fallback;
}
function strings(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === "string").map(item => item.trim()).filter(Boolean) : [];
}
export function connectorSlugIsValid(value: string): boolean { return SLUG.test(value); }
export function safeConnectorUrl(value?: string | null): string | null {
  if (!value || /[\\\\\\s\\u0000-\\u001f\\u007f]/.test(value)) return null;
  try {
    const url = new URL(value);
    if (url.protocol !== "https:" || !url.hostname || url.username || url.password) return null;
    if (!/^[a-zA-Z0-9]([a-zA-Z0-9.-]*[a-zA-Z0-9])?$/.test(url.hostname)) return null;
    if (url.port && (Number(url.port) < 1 || Number(url.port) > 65535)) return null;
    return url.href;
  } catch { return null; }
}
export function connectorStatus(connected: boolean | null, rawStatus?: string | null): AccountConnectorItem["status"] {
  const raw = rawStatus?.trim().toLowerCase();
  if (connected === true || (connected == null && ["authorized", "active", "connected"].includes(raw ?? ""))) return "connected";
  if (raw === "expired") return "expired";
  if (raw === "revoked") return "revoked";
  if (raw === "initiated") return "initiated";
  if (raw === "failed" || raw === "error") return "failed";
  if (raw === "disconnected" || connected === false || !raw) return "disconnected";
  return "unknown";
}
export function parseConnectorList(raw: unknown): { available: boolean; connectors: AccountConnectorItem[] } {
  const root = record(raw);
  if (!root || !Array.isArray(root.connectors)) throw new Error("Malformed connectors list response.");
  const result: AccountConnectorItem[] = [];
  const seen = new Set<string>();
  for (const entry of root.connectors) {
    const row = record(entry); if (!row) continue;
    const slug = text(row.connector) ?? text(row.slug) ?? text(row.id);
    if (!slug || !connectorSlugIsValid(slug) || seen.has(slug)) continue;
    seen.add(slug);
    const connected = typeof row.connected === "boolean" ? row.connected : null;
    const rawStatus = text(row.connectionStatus) ?? text(row.status) ?? text(row.connection_status);
    const status = connectorStatus(connected, rawStatus);
    result.push({
      connector: slug, name: text(row.name) ?? text(row.displayName) ?? text(row.title) ?? slug,
      connected: connected ?? status === "connected", enabled: bool(row.enabled, true),
      connection_status: rawStatus, status,
      connect_url: text(row.connect_url) ?? text(row.connectUrl) ?? text(row.auth_url) ?? text(row.authUrl)
    });
  }
  if (root.connectors.length > 0 && result.length === 0) throw new Error("Connectors list contains no valid entries.");
  return { available: bool(root.available, true), connectors: result };
}
function parsePolicyBody(raw: unknown, revisionFallback = ""): ConnectorPolicy {
  const row = record(raw); if (!row) throw new Error("Malformed connector policy response.");
  const toolMap = record(row.tools) ?? {};
  const tools = Object.fromEntries(Object.entries(toolMap).map(([key, value]) => [key, strings(value)]));
  return {
    revision: text(row.revision) ?? revisionFallback, mode: text(row.mode) ?? "deny-all",
    connectors: strings(row.connectors), disabled_connectors: strings(row.disabled_connectors),
    tools, enabled_tags: strings(row.enabled_tags), disabled_tags: strings(row.disabled_tags), inherited: []
  };
}
export function parseConnectorPolicy(raw: unknown): ConnectorPolicy {
  const root = record(raw); if (!root) throw new Error("Malformed connector policy response.");
  const effective = parsePolicyBody(root.effective);
  const layers = Array.isArray(root.layers) ? root.layers.map(record).filter((x): x is Record<string, unknown> => x !== null) : [];
  const memberLayer = layers.find(layer => layer.kind === "member");
  const inherited = layers.filter(layer => layer.kind !== "member").map(layer => parsePolicyBody(layer.body, text(layer.revision) ?? ""));
  return {
    ...effective,
    member: memberLayer ? parsePolicyBody(memberLayer.body, text(memberLayer.revision) ?? "") : null,
    inherited
  };
}
export function connectorPolicyAllows(policy: ConnectorPolicy, slug: string): boolean {
  switch (policy.mode) {
    case "unrestricted": return true;
    case "deny-all": return false;
    case "allow": return policy.connectors.includes(slug);
    case "deny": return !policy.disabled_connectors.includes(slug);
    default: return false;
  }
}
export function connectorToolAllowed(policy: ConnectorPolicy, slug: string, tool: { slug: string; hints: string[] }): boolean {
  return connectorPolicyAllows(policy, slug) && !policy.tools[slug]?.includes(tool.slug)
    && !policy.disabled_tags.some(tag => tool.hints.includes(tag))
    && (policy.enabled_tags.length === 0 || policy.enabled_tags.some(tag => tool.hints.includes(tag)));
}
function enumValue<T extends string>(raw: unknown, values: readonly T[]): T {
  const value = text(raw)?.toLowerCase();
  return (values.find(item => item === value) ?? "unknown") as T;
}
export function parseConnectionOperation(raw: unknown): ConnectionOperationSnapshot {
  const row = record(raw); if (!row) throw new Error("Malformed connector operation response.");
  const opId = text(row.op_id);
  const seq = typeof row.seq === "number" ? row.seq : Number(row.seq);
  const deadline = typeof row.deadline_at === "number" ? row.deadline_at : Number(row.deadline_at);
  if (!opId || !Number.isSafeInteger(seq) || seq < 0 || !Number.isFinite(deadline) || deadline <= 0 || !Array.isArray(row.targets) || row.targets.length === 0) {
    throw new Error("Connector operation response is missing required fields.");
  }
  const targets: ConnectionOperationTarget[] = row.targets.map(rawTarget => {
    const target = record(rawTarget); if (!target || !text(target.name)) throw new Error("Connector operation contains an invalid target.");
    const kind = enumValue(target.kind, ["connector", "mcp", "plugin", "skill"] as const);
    const requiredEnv = Array.isArray(target.required_env) ? target.required_env.map(rawEnv => {
      const env = record(rawEnv); if (!env || !text(env.name)) return null;
      const secret = bool(env.secret);
      return { name: text(env.name)!, required: bool(env.required), secret, ...(!secret && text(env.default) ? { default: text(env.default) } : {}), prompt: text(env.prompt) };
    }).filter((item): item is NonNullable<typeof item> => item !== null) : [];
    return {
      name: text(target.name)!, kind, action: enumValue(target.action, ["authorize", "connect", "enable", "install", "reconnect"] as const),
      state: enumValue(target.state, ["pending", "initiated", "connected", "skipped", "failed", "expired", "unavailable", "not_connected"] as const),
      detail: text(target.detail), instructions: text(target.instructions), discovery_error: text(target.discovery_error),
      connect_url: text(target.connect_url), connection_id: text(target.connection_id), attempt: text(target.attempt),
      required_env: requiredEnv, tools: strings(target.tools), hint: text(target.hint)
    };
  });
  const owner = record(row.owner);
  return {
    op_id: opId, seq, deadline_at: deadline,
    timeout_seconds: typeof row.timeout_seconds === "number" ? row.timeout_seconds : null,
    tool_call_id: text(row.tool_call_id), settled: bool(row.settled), settled_by: text(row.settled_by),
    targets, account_owned: owner?.type === "account" || row.account_owned === true
  };
}
