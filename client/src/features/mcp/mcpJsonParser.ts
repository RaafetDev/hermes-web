import type { AddMcpServerRequest } from "@hermes-web/shared/types";

type JsonObject = Record<string, unknown>;

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
function stringValue(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}
function stringMap(value: unknown): Record<string, string> | undefined {
  if (!isObject(value)) return undefined;
  const result: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) if (typeof item === "string") result[key] = item;
  return Object.keys(result).length ? result : undefined;
}
function sanitizeName(raw: string): string {
  return raw.split("/").pop()?.replace(/\.(cjs|js|mjs|py|ts)$/i, "")
    .replace(/^(mcp-server-|server-|mcp-)/, "")
    .replace(/(-mcp-server|-mcp|-server)$/, "") || "server";
}
function inferName(obj: JsonObject): string {
  const command = stringValue(obj.command);
  if (command) {
    const args = Array.isArray(obj.args) ? obj.args : [];
    const first = typeof args[0] === "string" ? args[0] : null;
    if (first && !first.startsWith("-")) return sanitizeName(first);
    return sanitizeName(command);
  }
  const url = stringValue(obj.url);
  if (url) {
    try {
      const host = new URL(url).hostname;
      return host.split(".").find(part => !["api", "www", "mcp"].includes(part)) || "server";
    } catch { return "server"; }
  }
  return "server";
}
function parseServer(name: string, obj: JsonObject): AddMcpServerRequest | null {
  const cleanName = name.trim();
  if (!cleanName) return null;
  const url = stringValue(obj.url);
  const command = stringValue(obj.command);
  if (!url && !command) return null;
  const hasArgs = Array.isArray(obj.args);
  const args = hasArgs ? (obj.args as unknown[]).filter((item): item is string => typeof item === "string") : undefined;
  const env = stringMap(obj.env);
  let auth = stringValue(obj.auth)?.toLowerCase() ?? "none";
  let bearerToken = stringValue(obj.bearerToken) ?? undefined;
  if (isObject(obj.headers)) {
    const authHeader = stringValue(obj.headers.Authorization) ?? stringValue(obj.headers.authorization);
    if (authHeader) {
      auth = "header";
      bearerToken = /^Bearer /i.test(authHeader) ? authHeader.slice(7).trim() : authHeader;
    }
  }
  const finalAuth = auth === "oauth" ? "oauth" : auth === "header" ? "header" : "none";
  return {
    name: cleanName,
    ...(command ? { command } : { url: url ?? undefined }),
    ...(hasArgs ? { args: args ?? [] } : {}),
    ...(env ? { env } : {}),
    auth: finalAuth,
    ...(finalAuth === "header" && bearerToken ? { bearerToken } : {})
  };
}

/** Parses Claude Desktop/Cursor-style MCP JSON and a single server definition. */
export function parseMcpJson(text: string): AddMcpServerRequest[] {
  const trimmed = text.trim();
  if (!trimmed) return [];
  let root: unknown;
  try { root = JSON.parse(trimmed); } catch { return []; }
  if (!isObject(root)) return [];
  const wrapper = root.mcpServers ?? root.mcp_servers;
  if (isObject(wrapper)) {
    return Object.entries(wrapper).flatMap(([name, value]) => isObject(value) ? (parseServer(name, value) ?? []) : []);
  }
  if (stringValue(root.command) || stringValue(root.url) || stringValue(root.transport)) {
    const name = stringValue(root.name) ?? inferName(root);
    const parsed = parseServer(name, root);
    return parsed ? [parsed] : [];
  }
  return Object.entries(root).flatMap(([name, value]) => isObject(value) ? (parseServer(name, value) ?? []) : []);
}
