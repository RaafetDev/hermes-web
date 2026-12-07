import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { LockSkillResponse, Skill, SkillContentResponse } from "@hermes-web/shared/types";

export interface HermesSkillsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

export class HermesSkillsService {
  private readonly client: HermesHttpClient;
  private readonly profile: string | null;

  constructor(options: HermesSkillsServiceOptions) {
    this.client = new HermesHttpClient(options);
    this.profile = options.profile?.trim() || null;
  }

  async getSkills(): Promise<Skill[]> {
    const raw = await this.client.request<unknown>("api/skills");
    if (!Array.isArray(raw)) return [];
    return raw.map(item => {
      const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
      return {
        name: String(row.name ?? ""),
        description: typeof row.description === "string" ? row.description : null,
        category: typeof row.category === "string" ? row.category : null,
        enabled: row.enabled === true,
        content: typeof row.content === "string" ? row.content : null,
        source: typeof row.source === "string" ? row.source : null,
        pinned: typeof row.pinned === "boolean" ? row.pinned : null,
        linked_files: Array.isArray(row.linked_files) ? row.linked_files.filter((x): x is string => typeof x === "string") : null,
        locked: typeof row.locked === "boolean" ? row.locked : null
      };
    });
  }

  getSkillContent(name: string): Promise<SkillContentResponse> {
    const query = new URLSearchParams({ name });
    return this.client.request(`api/skills/content?${query.toString()}`);
  }

  saveSkillContent(name: string, content: string): Promise<void> {
    return this.client.request("api/skills/content", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, content })
    });
  }

  toggleSkill(name: string, enabled: boolean): Promise<void> {
    return this.client.request("api/skills/toggle", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, enabled })
    });
  }

  lockSkill(name: string, locked: boolean): Promise<LockSkillResponse> {
    return this.client.request("api/skills/lock", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name, locked, profile: this.profile })
    });
  }

  uninstallSkill(name: string): Promise<unknown> {
    return this.client.request("api/skills/hub/uninstall", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ name })
    });
  }
}
