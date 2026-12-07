import type { ServerEndpoint } from "../network/serverEndpoint";

export const PROFILE_SCOPED_REST_PREFIXES = [
  "/api/analytics",
  "/api/audio",
  "/api/curator",
  "/api/config",
  "/api/credentials/pool",
  "/api/cron",
  "/api/env",
  "/api/gateway",
  "/api/mcp",
  "/api/memory",
  "/api/messaging/platforms",
  "/api/messaging/catalog",
  "/api/messaging/telegram/onboarding",
  "/api/messaging/whatsapp/onboarding",
  "/api/model/info",
  "/api/model/set",
  "/api/model/auxiliary",
  "/api/model/moa",
  "/api/model/options",
  "/api/pairing",
  "/api/plugins",
  "/api/providers/oauth",
  "/api/sessions",
  "/api/skills",
  "/api/status",
  "/api/tools/toolsets",
  "/api/webhooks"
] as const;

export const PROFILE_SCOPED_REST_EXACT_PATHS = new Set([
  "/api/logs",
  "/api/portal",
  "/api/learning/graph",
  "/api/dashboard/plugins",
  "/api/dashboard/plugins/hub",
  "/api/dashboard/plugin-providers"
]);

const PROFILE_SCOPED_OPS_PREFIXES = [
  "/api/ops/backup",
  "/api/ops/checkpoints",
  "/api/ops/config-migrate",
  "/api/ops/debug-share",
  "/api/ops/doctor",
  "/api/ops/dump",
  "/api/ops/hooks",
  "/api/ops/import-upload",
  "/api/ops/prompt-size",
  "/api/ops/security-audit"
] as const;

function matchesPrefix(path: string, prefix: string): boolean {
  return path === prefix || path.startsWith(`${prefix}/`);
}

/** Exact route classification ported from ProfileScopeInterceptor.kt. */
export function isProfileScopedRestPath(path: string): boolean {
  return PROFILE_SCOPED_REST_EXACT_PATHS.has(path)
    || /^\/api\/dashboard\/plugins\/[^/]+\/visibility$/.test(path)
    || PROFILE_SCOPED_REST_PREFIXES.some(prefix => matchesPrefix(path, prefix))
    || PROFILE_SCOPED_OPS_PREFIXES.some(prefix => matchesPrefix(path, prefix));
}

/** Explicit query scope wins; only upstream-confirmed profile routes are decorated. */
export function applyProfileScope(
  url: URL,
  endpoint: ServerEndpoint,
  profile?: string | null
): URL {
  if (!profile || url.searchParams.has("profile")) return url;
  const basePath = endpoint.baseUrl.pathname;
  const relativePath = url.pathname.startsWith(basePath)
    ? `/${url.pathname.slice(basePath.length)}`
    : url.pathname;
  if (!isProfileScopedRestPath(relativePath)) return url;
  const scoped = new URL(url.toString());
  scoped.searchParams.set("profile", profile);
  return scoped;
}
