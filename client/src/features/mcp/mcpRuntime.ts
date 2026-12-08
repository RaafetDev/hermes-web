export interface McpRuntimeStatus {
  name: string;
  transport: string | null;
  tools: number;
  connected: boolean;
  disabled: boolean;
  status: string | null;
  source: string | null;
  plugin: string | null;
  needsAuth: boolean;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function optionalString(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value : null;
}

/** A malformed/missing servers array is null (no runtime evidence), not an empty server list. */
export function decodeMcpRuntimeStatus(raw: unknown): Map<string, McpRuntimeStatus> | null {
  if (!isRecord(raw) || !Array.isArray(raw.servers)) return null;
  const rows = new Map<string, McpRuntimeStatus>();
  for (const entry of raw.servers) {
    if (!isRecord(entry)) continue;
    const name = optionalString(entry.name)?.trim();
    if (!name) continue;
    rows.set(name, {
      name,
      transport: optionalString(entry.transport),
      tools: typeof entry.tools === "number" && Number.isInteger(entry.tools) ? entry.tools : 0,
      connected: entry.connected === true,
      disabled: entry.disabled === true,
      status: optionalString(entry.status),
      source: optionalString(entry.source),
      plugin: optionalString(entry.plugin),
      needsAuth: entry.needs_auth === true
    });
  }
  return rows;
}

export type McpHealthStatus =
  | "HEALTHY" | "AUTH_REQUIRED" | "ERROR" | "TESTING" | "UNKNOWN"
  | "DISCONNECTED" | "CONNECTING" | "NOT_CONNECTED";

export interface McpTestHealth {
  ok: boolean;
  error?: string | null;
}

export function resolveMcpHealth(
  isTesting: boolean,
  testResult: McpTestHealth | null,
  runtime: McpRuntimeStatus | null,
  serverStatus?: string | null,
  serverError?: string | null
): McpHealthStatus {
  if (isTesting) return "TESTING";
  if (runtime) {
    if (runtime.needsAuth) return "AUTH_REQUIRED";
    if (runtime.connected || runtime.status?.toLowerCase() === "connected") return "HEALTHY";
    switch (runtime.status?.toLowerCase()) {
      case "connecting": return "CONNECTING";
      case "disabled": return "DISCONNECTED";
      case "failed": return "ERROR";
      default: return "NOT_CONNECTED";
    }
  }
  if (testResult) {
    if (testResult.ok) return "HEALTHY";
    const error = (testResult.error ?? "").toLowerCase();
    if (["oauth", "auth", "token"].some(word => error.includes(word))) return "AUTH_REQUIRED";
    return "ERROR";
  }
  if (serverError?.trim()) {
    const error = serverError.toLowerCase();
    if (["oauth", "auth", "token"].some(word => error.includes(word))) return "AUTH_REQUIRED";
    return "ERROR";
  }
  if (serverStatus) {
    switch (serverStatus.toLowerCase()) {
      case "running":
      case "ok":
      case "connected":
      case "healthy": return "HEALTHY";
      case "error":
      case "failed": return "ERROR";
      default: return "UNKNOWN";
    }
  }
  return "UNKNOWN";
}

export interface McpToolSchemaInfo {
  schema_chars?: number | null;
}
export function estimateMcpToolTokens(tools: McpToolSchemaInfo[]): number | null {
  let total = 0;
  let found = false;
  for (const tool of tools) {
    const chars = tool.schema_chars;
    if (typeof chars === "number" && Number.isFinite(chars) && chars > 0) {
      total += Math.ceil(chars / 4);
      found = true;
    }
  }
  return found ? total : null;
}
export function formatMcpTokenOverhead(toolCount: number, estimate: number | null): string {
  const toolLabel = toolCount === 1 ? "1 tool" : toolCount + " tools";
  if (estimate === null) return toolLabel;
  const formatted = estimate >= 1000 ? (estimate / 1000).toFixed(1) + "k" : String(estimate);
  return toolLabel + " • ~" + formatted + " tokens";
}
