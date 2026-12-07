import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import {
  normalizeAchievementsResponse,
  normalizeRecentUnlocks,
  type AchievementsResponse,
  type AchievementScanStatus,
  type RecentUnlock
} from "@hermes-web/shared/types";

export interface AchievementsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

const basePath = "api/plugins/hermes-achievements";

export class HermesAchievementsService {
  private readonly client: HermesHttpClient;

  constructor(options: AchievementsServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  getAchievements(): Promise<AchievementsResponse> {
    return this.client.request<unknown>(`${basePath}/achievements`).then(normalizeAchievementsResponse);
  }

  getScanStatus(): Promise<AchievementScanStatus> {
    return this.client.request<unknown>(`${basePath}/scan-status`).then(value => {
      const raw = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
      return {
        state: typeof raw.state === "string" ? raw.state : "idle",
        started_at: typeof raw.started_at === "number" ? raw.started_at : null,
        finished_at: typeof raw.finished_at === "number" ? raw.finished_at : null,
        last_error: typeof raw.last_error === "string" ? raw.last_error : null,
        last_duration_ms: typeof raw.last_duration_ms === "number" ? raw.last_duration_ms : null,
        run_count: typeof raw.run_count === "number" ? raw.run_count : 0
      };
    });
  }

  rescanAchievements(): Promise<AchievementsResponse> {
    return this.client.request<unknown>(`${basePath}/rescan`, { method: "POST" }).then(normalizeAchievementsResponse);
  }

  resetAchievementState(): Promise<void> {
    return this.client.request(`${basePath}/reset-state`, { method: "POST" });
  }

  getRecentUnlocks(): Promise<RecentUnlock[]> {
    return this.client.request<unknown>(`${basePath}/recent-unlocks`).then(normalizeRecentUnlocks);
  }
}
