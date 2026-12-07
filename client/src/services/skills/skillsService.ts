import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  HubSkill,
  LockSkillResponse,
  Skill,
  SkillContentResponse,
  SkillHubPreviewResponse,
  SkillHubSearchResponse,
  SkillHubSourcesResponse,
  SkillScanResponse
} from "@hermes-web/shared/types";

export interface HermesSkillsServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}


function normalizeHubSkill(value: unknown): HubSkill {
  const row = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  return {
    name: String(row.name ?? ""),
    description: typeof row.description === "string" ? row.description : null,
    source: typeof row.source === "string" ? row.source : null,
    category: typeof row.category === "string" ? row.category : null,
    identifier: typeof row.identifier === "string" ? row.identifier : null,
    trust_level: typeof row.trust_level === "string" ? row.trust_level : null,
    repo: typeof row.repo === "string" ? row.repo : null,
    tags: Array.isArray(row.tags) ? row.tags.filter((x): x is string => typeof x === "string") : null
  };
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

  async searchHub(query: string): Promise<SkillHubSearchResponse> {
    const params = new URLSearchParams({ q: query });
    const raw = await this.client.request<unknown>(`api/skills/hub/search?${params.toString()}`);
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    return {
      results: Array.isArray(value.results) ? value.results.map(normalizeHubSkill) : [],
      source_counts: typeof value.source_counts === "object" && value.source_counts !== null ? value.source_counts as Record<string, number> : null,
      timed_out: Array.isArray(value.timed_out) ? value.timed_out.filter((x): x is string => typeof x === "string") : [],
      installed: typeof value.installed === "object" && value.installed !== null ? value.installed as SkillHubSearchResponse["installed"] : null
    };
  }

  async getHubSources(): Promise<SkillHubSourcesResponse> {
    const raw = await this.client.request<unknown>("api/skills/hub/sources");
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    return {
      sources: Array.isArray(value.sources) ? value.sources.map(item => {
        const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
        return {
          id: String(row.id ?? ""),
          label: typeof row.label === "string" ? row.label : null,
          rate_limited: typeof row.rate_limited === "boolean" ? row.rate_limited : null,
          available: typeof row.available === "boolean" ? row.available : null,
          searchable: typeof row.searchable === "boolean" ? row.searchable : null
        };
      }) : [],
      index_available: typeof value.index_available === "boolean" ? value.index_available : null,
      featured: Array.isArray(value.featured) ? value.featured.map(normalizeHubSkill) : [],
      installed: typeof value.installed === "object" && value.installed !== null ? value.installed as SkillHubSourcesResponse["installed"] : null
    };
  }

  async previewHubSkill(identifier: string): Promise<SkillHubPreviewResponse> {
    const params = new URLSearchParams({ identifier });
    const raw = await this.client.request<unknown>(`api/skills/hub/preview?${params.toString()}`);
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    return {
      name: String(value.name ?? ""),
      skill_md: String(value.skill_md ?? ""),
      description: String(value.description ?? ""),
      identifier: String(value.identifier ?? identifier),
      files: Array.isArray(value.files) ? value.files.filter((x): x is string => typeof x === "string") : []
    };
  }

  async scanHubSkill(identifier: string): Promise<SkillScanResponse> {
    const params = new URLSearchParams({ identifier });
    const raw = await this.client.request<unknown>(`api/skills/hub/scan?${params.toString()}`);
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    const findings = Array.isArray(value.findings) ? value.findings.map(item => {
      const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
      return {
        severity: String(row.severity ?? ""),
        category: String(row.category ?? ""),
        file: typeof row.file === "string" ? row.file : null,
        line: typeof row.line === "number" ? row.line : null,
        description: typeof row.description === "string" ? row.description : null
      };
    }) : [];
    return {
      identifier: String(value.identifier ?? identifier),
      name: typeof value.name === "string" ? value.name : null,
      source: typeof value.source === "string" ? value.source : null,
      trust_level: typeof value.trust_level === "string" ? value.trust_level : null,
      verdict: typeof value.verdict === "string" ? value.verdict : null,
      summary: typeof value.summary === "string" ? value.summary : null,
      policy: typeof value.policy === "string" ? value.policy : null,
      policy_reason: typeof value.policy_reason === "string" ? value.policy_reason : null,
      findings,
      severity_counts: typeof value.severity_counts === "object" && value.severity_counts !== null ? value.severity_counts as Record<string, number> : {}
    };
  }

  installHubSkill(name: string): Promise<unknown> {
    return this.client.request("api/skills/hub/install", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: name })
    });
  }

  updateSkillsFromHub(): Promise<unknown> {
    return this.client.request("api/skills/hub/update", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({})
    });
  }
}
