import { readFile } from "node:fs/promises";

export interface UpstreamConfig {
  repository: string;
  baselineCommit: string;
  baselineTree: string;
  baselineVersion: string;
  baselineDate: string;
}

export interface UpstreamCommit {
  sha: string;
  commit: {
    message: string;
    author?: { date?: string };
  };
}

export interface ChangedFile {
  filename: string;
  status: "added" | "removed" | "modified" | "renamed" | "copied" | "changed" | "unchanged";
  additions: number;
  deletions: number;
  changes: number;
  previous_filename?: string;
}

export interface CompareResult {
  status: string;
  ahead_by: number;
  behind_by: number;
  total_commits: number;
  html_url: string;
  files?: ChangedFile[];
}

const configUrl = new URL("./upstream-config.json", import.meta.url);

export async function readUpstreamConfig(): Promise<UpstreamConfig> {
  return JSON.parse(await readFile(configUrl, "utf8")) as UpstreamConfig;
}

export async function githubJson<T>(apiPath: string): Promise<T> {
  const headers: Record<string, string> = {
    Accept: "application/vnd.github+json",
    "User-Agent": "hermes-web-upstream-tracker",
    "X-GitHub-Api-Version": "2022-11-28"
  };
  if (process.env.GITHUB_TOKEN) headers.Authorization = `Bearer ${process.env.GITHUB_TOKEN}`;

  const response = await fetch(`https://api.github.com${apiPath}`, { headers });
  if (!response.ok) {
    const detail = await response.text();
    throw new Error(`GitHub API request failed (${response.status}): ${detail.slice(0, 500)}`);
  }
  return await response.json() as T;
}

export async function getLatestUpstreamCommit(config: UpstreamConfig): Promise<UpstreamCommit> {
  return githubJson<UpstreamCommit>(`/repos/${config.repository}/commits/main`);
}

export async function compareUpstream(
  config: UpstreamConfig,
  head: string
): Promise<CompareResult> {
  return githubJson<CompareResult>(
    `/repos/${config.repository}/compare/${config.baselineCommit}...${head}`
  );
}

/** A routing hint from source path to likely web module; it is not semantic analysis. */
export function mapUpstreamPath(path: string): string {
  const prefix = "app/src/main/java/com/m57/hermescontrol/";
  if (path.startsWith(prefix)) {
    const relative = path.slice(prefix.length);
    const [area, feature] = relative.split("/");
    if (relative === "ui/achievements/AchievementIcon.kt") return "shared/src/types/achievements.ts";
    if (relative === "ui/billing/BillingPlanFormat.kt") return "shared/src/types/billing.ts";
    if (relative === "data/model/OAuthProvider.kt") return "shared/src/types/oauthProviders.ts";
    if (area === "ui") {
      return feature === "common" ? "client/src/components/" : `client/src/features/${feature ?? "root"}/`;
    }
    if (area === "data") {
      if (relative.startsWith("data/model/CronJob") || relative.startsWith("data/model/CronBlueprint")) {
        return "shared/src/types/cron.ts";
      }
      if (relative === "data/model/Webhook.kt" || relative === "data/model/MessagingPlatform.kt") {
        return "shared/src/types/webhooks.ts";
      }
      if (relative === "data/model/Profile.kt") return "shared/src/types/profiles.ts";
      if (relative === "data/model/AnalyticsResponses.kt" || relative === "data/model/AnalyticsSummary.kt") {
        return "shared/src/types/analytics.ts";
      }
      if (relative === "data/model/Achievement.kt") return "shared/src/types/achievements.ts";
      if (relative === "data/model/LogResponse.kt") return "shared/src/types/logs.ts";
      if (relative === "data/model/Pairing.kt") return "shared/src/types/pairing.ts";
      if (relative === "data/model/EnvVarConfig.kt") return "shared/src/types/envVars.ts";
      if (relative === "data/model/BillingModels.kt") return "shared/src/types/billing.ts";
      if (relative === "data/ws/BillingRepository.kt" || relative === "data/ws/contract/BillingVault.kt") return "client/src/services/billing/billingService.ts";
      if (relative === "data/remote/ProfileScopeInterceptor.kt") return "client/src/services/http/profileScope.ts";
      if (relative === "data/session/ProfileSwitchCoordinator.kt" || relative === "data/local/AuthManager.kt") {
        return "client/src/App.vue";
      }
      if (relative === "data/ws/WsProfileParams.kt" || relative === "data/ws/WsMethods.kt") {
        return "shared/src/gateway/profileScope.ts";
      }
      const targets: Record<string, string> = {
        model: "shared/src/types/",
        ws: "shared/src/gateway/ + client/src/services/gateway/",
        remote: "client/src/services/http/ + server/src/services/upstream/",
        local: "client/src/services/storage/",
        session: "client/src/services/sessions/",
        tunnel: "server/src/services/tunnel/",
        update: "server/src/services/updates/",
        config: "shared/types/ + client/src/features/settings/",
        repository: "client/src/services/repositories/"
      };
      return targets[feature ?? ""] ?? "client/src/services/";
    }
    if (area === "util" && relative === "util/CronExpressionFormatter.kt") {
      return "client/src/features/cron/cronExpression.ts";
    }
    const targets: Record<string, string> = {
      theme: "client/src/themes/",
      notification: "client/src/services/notifications/",
      applock: "client/src/services/security/",
      profilelock: "client/src/services/security/",
      assistant: "client/src/services/voice/",
      share: "client/src/services/share/",
      shortcuts: "client/src/services/pwa/",
      tile: "BLOCKED: no browser Quick Settings tile equivalent",
      util: "shared/src/utils/"
    };
    return targets[area ?? ""] ?? "review source area";
  }
  if (path.startsWith("app/src/main/res/")) return "client/public/resources/";
  if (path.startsWith("app/src/test/")) return "tests/upstream-contracts/";
  if (path.startsWith("gradle/") || path.endsWith(".gradle.kts")) return "root build tooling";
  if (path.startsWith("docs/") || path.endsWith(".md")) return "project documentation";
  return "review repository-level build/configuration";
}
