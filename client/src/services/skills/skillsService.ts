import { HermesHttpClient, type HermesHttpClientOptions } from "../http/httpClient";
import {
  normalizeSkills, normalizeSkillHubSearch, normalizeSkillHubSources, normalizeSkillScan,
  normalizeSkillHubPreview, normalizeSkillContent, normalizeLockSkill,
  type Skill, type SkillHubSearchResponse, type SkillHubSourcesResponse, type SkillScanResponse,
  type SkillHubPreviewResponse, type SkillContentResponse, type LockSkillResponse
} from "@hermes-web/shared/types";

export interface HermesSkillsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: HermesHttpClientOptions["authentication"];
  profile: string;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

interface CachedSkills { loadedAt: number; skills: Skill[] }

/** Profile-scoped skills and Skills Hub endpoints. */
export class HermesSkillsService {
  private readonly client: HermesHttpClient;
  readonly profile: string;
  private cachedSkills: CachedSkills | null = null;
  private readonly cacheTtlMs = 5 * 60 * 1000;

  constructor(options: HermesSkillsServiceOptions) {
    this.client = new HermesHttpClient(options);
    this.profile = options.profile;
  }

  getCachedSkills(): Skill[] | null {
    if (!this.cachedSkills) return null;
    if (Date.now() - this.cachedSkills.loadedAt > this.cacheTtlMs) {
      this.cachedSkills = null;
      return null;
    }
    return this.cachedSkills.skills;
  }
  cacheSkills(skills: Skill[]): void { this.cachedSkills = { loadedAt: Date.now(), skills }; }
  clearSkillsCache(): void { this.cachedSkills = null; }

  async fetchSkills(): Promise<Skill[]> {
    const skills = normalizeSkills(await this.client.request<unknown>("api/skills"));
    this.cacheSkills(skills);
    return skills;
  }
  async searchHub(query: string): Promise<SkillHubSearchResponse> {
    if (!query.trim()) return { results: [], source_counts: null, timed_out: null, installed: null };
    const params = new URLSearchParams({ q: query });
    return normalizeSkillHubSearch(await this.client.request<unknown>(`api/skills/hub/search?${params.toString()}`));
  }
  async getHubSources(): Promise<SkillHubSourcesResponse> {
    return normalizeSkillHubSources(await this.client.request<unknown>("api/skills/hub/sources"));
  }
  async previewHubSkill(identifier: string): Promise<SkillHubPreviewResponse> {
    if (!identifier.trim()) throw new TypeError("Hub skill identifier is required");
    const params = new URLSearchParams({ identifier });
    return normalizeSkillHubPreview(await this.client.request<unknown>(`api/skills/hub/preview?${params.toString()}`));
  }
  async scanHubSkill(identifier: string): Promise<SkillScanResponse> {
    if (!identifier.trim()) throw new TypeError("Hub skill identifier is required");
    const params = new URLSearchParams({ identifier });
    return normalizeSkillScan(await this.client.request<unknown>(`api/skills/hub/scan?${params.toString()}`));
  }
  async installSkill(identifier: string): Promise<void> {
    if (!identifier.trim()) throw new TypeError("Hub skill identifier is required");
    await this.client.request<unknown>("api/skills/hub/install", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier })
    });
  }
  async uninstallSkill(name: string): Promise<void> {
    if (!name.trim()) throw new TypeError("Skill name is required");
    await this.client.request<unknown>("api/skills/hub/uninstall", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name })
    });
  }
  async toggleSkill(name: string, enabled: boolean): Promise<void> {
    await this.client.request<void>("api/skills/toggle", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, enabled })
    });
  }
  async lockSkill(name: string, locked: boolean): Promise<LockSkillResponse> {
    return normalizeLockSkill(await this.client.request<unknown>("api/skills/lock", {
      method: "PUT", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, locked, profile: this.profile || null })
    }));
  }
  async getSkillContent(name: string): Promise<SkillContentResponse> {
    if (!name.trim()) throw new TypeError("Skill name is required");
    const params = new URLSearchParams({ name });
    return normalizeSkillContent(await this.client.request<unknown>(`api/skills/content?${params.toString()}`));
  }
  async saveSkillContent(name: string, content: string): Promise<void> {
    await this.client.request<void>("api/skills/content", {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, content })
    });
  }
  async updateSkillsFromHub(): Promise<void> {
    await this.client.request<unknown>("api/skills/hub/update", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
    });
  }
}
