import type { McpServerTestResponse } from "@hermes-web/shared/types";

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

export type McpHealthStatus =
  | "healthy"
  | "auth_required"
  | "error"
  | "testing"
  | "unknown"
  | "disconnected"
  | "connecting"
  | "not_connected";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function optionalText(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const text = value.trim();
  return text ? text : null;
}

/**
 * Decode the authoritative mcp.servers.status response.
 * A missing servers array is null (no evidence), while an empty array is a
 * valid empty snapshot. Invalid rows are skipped; duplicate names use the
 * last row, matching the Android decoder's map assignment behavior.
 */
export function decodeMcpRuntimeStatus(raw: unknown): Map<string, McpRuntimeStatus> | null {
  if (!isRecord(raw) || !Array.isArray(raw.servers)) return null;
  const rows = new Map<string, McpRuntimeStatus>();
  for (const entry of raw.servers) {
    if (!isRecord(entry)) continue;
    const name = optionalText(entry.name);
    if (!name) continue;
    rows.set(name, {
      name,
      transport: optionalText(entry.transport),
      tools: typeof entry.tools === "number" && Number.isInteger(entry.tools) ? entry.tools : 0,
      connected: entry.connected === true,
      disabled: entry.disabled === true,
      status: optionalText(entry.status),
      source: optionalText(entry.source),
      plugin: optionalText(entry.plugin),
      needsAuth: entry.needs_auth === true
    });
  }
  return rows;
}

function isAuthError(value: string | null | undefined): boolean {
  const normalized = (value ?? "").toLowerCase();
  return normalized.includes("oauth") || normalized.includes("auth") || normalized.includes("token");
}

/** Mirrors McpHealthStatus.resolveForServer from the pinned Android source. */
export function resolveMcpHealthStatus(
  isTesting: boolean,
  testResult: McpServerTestResponse | null | undefined,
  runtime: McpRuntimeStatus | null | undefined,
  serverStatus: string | null | undefined,
  serverError: string | null | undefined
): McpHealthStatus {
  if (isTesting) return "testing";
  if (runtime) {
    if (runtime.needsAuth) return "auth_required";
    if (runtime.connected || runtime.status?.toLowerCase() === "connected") return "healthy";
    switch (runtime.status?.toLowerCase()) {
      case "connecting": return "connecting";
      case "disabled": return "disconnected";
      case "failed": return "error";
      default: return "not_connected";
    }
  }
  if (testResult) {
    if (testResult.ok) return "healthy";
    return isAuthError(testResult.error) ? "auth_required" : "error";
  }
  if (serverError) return isAuthError(serverError) ? "auth_required" : "error";
  if (serverStatus) {
    switch (serverStatus.toLowerCase()) {
      case "running":
      case "ok":
      case "connected":
      case "healthy":
        return "healthy";
      case "error":
      case "failed":
        return "error";
      default:
        return "unknown";
    }
  }
  return "unknown";
}

export function mcpHealthLabel(status: McpHealthStatus, fallback?: string | null): string {
  switch (status) {
    case "healthy": return "Healthy";
    case "auth_required": return "Needs auth";
    case "error": return "Error";
    case "testing": return "Testing";
    case "connecting": return "Connecting";
    case "disconnected": return "Disconnected";
    case "not_connected": return "Not connected";
    case "unknown": return fallback?.trim() || "Unknown";
  }
}
