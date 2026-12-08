import type { AddMcpServerRequest } from "@hermes-web/shared/types";

function primitive(value: unknown): string | null {
  if (typeof value === "string") return value;
  if (typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}
function sanitizeName(raw: string): string {
  return raw.replace(/\.(cjs|js|mjs|py|ts)$/i, "").replace(/^(mcp-server-|server-|mcp-)/, "").replace(/(-mcp-server|-mcp|-server)$/, "") || "server";
}
function inferName(value: Record<string, unknown>): string {
  const command = primitive(value.command)?.trim();
  const args = Array.isArray(value.args) ? value.args : [];
  if (command) {
    const firstArg = primitive(args[0]);
    if (firstArg && !firstArg.startsWith("-")) return sanitizeName(firstArg.split("/").pop() || firstArg);
    return sanitizeName(command.split("/").pop() || command);
  }
  const url = primitive(value.url)?.trim();
  if (url) {
    try { return new URL(url).hostname.split(".").find(part => !["api", "www", "mcp"].includes(part)) || "server"; }
    catch { return "server"; }
  }
  return "server";
}
function isServerObject(value: unknown): value is Record<string, unknown> {
  return !!value && typeof value === "object" && !Array.isArray(value) && ["command", "url", "transport"].some(key => key in value);
}
function parseServer(name: string, value: Record<string, unknown>): AddMcpServerRequest | null {
  const cleanName = name.trim();
  if (!cleanName) return null;
  const url = primitive(value.url)?.trim() || undefined;
  const command = primitive(value.command)?.trim() || undefined;
  if (!url && !command) return null;
  const args = Array.isArray(value.args) ? value.args.map(primitive).filter((v): v is string => v !== null) : undefined;
  const rawEnv = value.env;
  let env: Record<string, string> | undefined;
  if (rawEnv && typeof rawEnv === "object" && !Array.isArray(rawEnv)) {
    env = {};
    for (const [key, item] of Object.entries(rawEnv)) {
      const converted = primitive(item);
      if (converted !== null) env[key] = converted;
    }
  }
  let auth = primitive(value.auth)?.toLowerCase();
  let bearerToken = primitive(value.bearerToken) ?? undefined;
  const headers = value.headers;
  if (headers && typeof headers === "object" && !Array.isArray(headers)) {
    const headerMap = headers as Record<string, unknown>;
    const authHeader = primitive(headerMap.Authorization) ?? primitive(headerMap.authorization);
    if (authHeader !== null && authHeader !== undefined) {
      auth = "header";
      bearerToken = authHeader.toLowerCase().startsWith("bearer ") ? authHeader.slice(7).trim() : authHeader.trim();
    }
  }
  const finalAuth = auth === "oauth" ? "oauth" : auth === "header" ? "header" : "none";
  return {
    name: cleanName,
    ...(command ? { command } : { url }),
    ...(args?.length ? { args } : {}),
    ...(env && Object.keys(env).length ? { env } : {}),
    auth: finalAuth,
    ...(finalAuth === "header" && bearerToken ? { bearerToken } : {})
  };
}

/** Parses Claude Desktop/Cursor wrappers, name maps and single-server JSON. */
export function parseMcpImportJson(input: string): AddMcpServerRequest[] {
  if (!input.trim()) return [];
  let root: unknown;
  try { root = JSON.parse(input); } catch { return []; }
  if (!root || typeof root !== "object" || Array.isArray(root)) return [];
  const object = root as Record<string, unknown>;
  const wrapper = object.mcpServers ?? object.mcp_servers;
  if (wrapper && typeof wrapper === "object" && !Array.isArray(wrapper)) {
    return Object.entries(wrapper as Record<string, unknown>)
      .filter((entry): entry is [string, Record<string, unknown>] => isServerObject(entry[1]))
      .map(([name, value]) => parseServer(name, value))
      .filter((value): value is AddMcpServerRequest => value !== null);
  }
  if (isServerObject(object)) {
    const result = parseServer(primitive(object.name)?.trim() || inferName(object), object);
    return result ? [result] : [];
  }
  return Object.entries(object)
    .filter((entry): entry is [string, Record<string, unknown>] => isServerObject(entry[1]))
    .map(([name, value]) => parseServer(name, value))
    .filter((value): value is AddMcpServerRequest => value !== null);
}

export function formatMcpImportSummary(successCount: number, errors: string[]): string {
  const detail = errors.join("; ");
  if (!errors.length) return "Successfully imported " + successCount + " server(s)";
  if (successCount > 0) return "Imported " + successCount + " server(s), " + errors.length + " failed: " + detail;
  return "Failed to import: " + detail;
}
