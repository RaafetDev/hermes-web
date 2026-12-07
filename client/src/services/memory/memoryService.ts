import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  LearningGraphResponse,
  MemoryProviderConfigResponse,
  MemoryProviderConfigUpdateRequest,
  MemoryProviderConfigUpdateResponse,
  MemoryProviderSetupRequest,
  MemoryProviderSetupResponse,
  MemoryResetRequest,
  MemoryResetResponse,
  MemoryResponse
} from "@hermes-web/shared/types";

export interface HermesMemoryServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}


function normalizeSetupInfo(value: unknown): MemoryProviderConfigResponse["setup"] {
  if (typeof value !== "object" || value === null) return null;
  const setup = value as Record<string, unknown>;
  return {
    pip_dependencies: Array.isArray(setup.pip_dependencies) ? setup.pip_dependencies.filter((x): x is string => typeof x === "string") : [],
    external_dependencies: Array.isArray(setup.external_dependencies) ? setup.external_dependencies.map(item => {
      const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
      return { name: String(row.name ?? ""), install: String(row.install ?? ""), check: String(row.check ?? "") };
    }) : [],
    required_env: Array.isArray(setup.required_env) ? setup.required_env.filter((x): x is string => typeof x === "string") : [],
    dependencies_installed: typeof setup.dependencies_installed === "boolean" ? setup.dependencies_installed : null
  };
}

function normalizeProviderRow(value: unknown) {
  const row = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  return {
    name: String(row.name ?? ""),
    description: String(row.description ?? ""),
    available: row.available === true,
    configured: row.configured === true,
    status: String(row.status ?? ""),
    setup: normalizeSetupInfo(row.setup)
  };
}

function normalizeMemory(value: unknown): MemoryResponse {
  const raw = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const files = typeof raw.builtin_files === "object" && raw.builtin_files !== null ? raw.builtin_files as Record<string, unknown> : null;
  return {
    active: typeof raw.active === "string" ? raw.active : null,
    builtin_files: files ? {
      memory: typeof files.memory === "number" ? files.memory : null,
      user: typeof files.user === "number" ? files.user : null
    } : null,
    providers: Array.isArray(raw.providers) ? raw.providers.map(normalizeProviderRow) : []
  };
}

function normalizeLearningGraph(value: unknown): LearningGraphResponse {
  const raw = typeof value === "object" && value !== null ? value as Record<string, unknown> : {};
  const nodes = Array.isArray(raw.nodes) ? raw.nodes.map(item => {
    const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
    return {
      id: String(row.id ?? ""),
      label: String(row.label ?? ""),
      kind: String(row.kind ?? ""),
      timestamp: typeof row.timestamp === "number" ? row.timestamp : null,
      category: typeof row.category === "string" ? row.category : null,
      useCount: typeof row.useCount === "number" ? row.useCount : 0,
      state: typeof row.state === "string" ? row.state : null,
      createdBy: typeof row.createdBy === "string" ? row.createdBy : null,
      pinned: row.pinned === true
    };
  }) : [];
  const edges = Array.isArray(raw.edges) ? raw.edges.map(item => {
    const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
    return { source: String(row.source ?? ""), target: String(row.target ?? "") };
  }) : [];
  const cards = Array.isArray(raw.memory) ? raw.memory.map(item => {
    const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
    return {
      source: String(row.source ?? ""),
      timestamp: typeof row.timestamp === "number" ? row.timestamp : null,
      title: String(row.title ?? ""),
      body: String(row.body ?? "")
    };
  }) : [];
  return { nodes, edges, memory: cards };
}

export class HermesMemoryService {
  private readonly client: HermesHttpClient;

  constructor(options: HermesMemoryServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  async getMemory(): Promise<MemoryResponse> {
    return normalizeMemory(await this.client.request<unknown>("api/memory"));
  }

  async getLearningGraph(): Promise<LearningGraphResponse> {
    return normalizeLearningGraph(await this.client.request<unknown>("api/learning/graph"));
  }

  async getProviderConfig(name: string): Promise<MemoryProviderConfigResponse> {
    const raw = await this.client.request<unknown>(`api/memory/providers/${encodeURIComponent(name)}/config`);
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    const fields = Array.isArray(value.fields) ? value.fields.map(item => {
      const field = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
      return {
        description: String(field.description ?? ""),
        group: String(field.group ?? ""),
        info: typeof field.info === "string" ? field.info : null,
        inline: field.inline === true,
        is_set: field.is_set === true,
        key: String(field.key ?? ""),
        kind: String(field.kind ?? "text"),
        label: String(field.label ?? ""),
        options: Array.isArray(field.options) ? field.options.map(option => {
          const row = typeof option === "object" && option !== null ? option as Record<string, unknown> : {};
          return { description: String(row.description ?? ""), label: String(row.label ?? ""), value: String(row.value ?? "") };
        }) : [],
        placeholder: String(field.placeholder ?? ""),
        value: String(field.value ?? "")
      };
    }) : [];
    return {
      name: String(value.name ?? name),
      label: String(value.label ?? ""),
      docs_url: String(value.docs_url ?? ""),
      fields,
      setup: normalizeSetupInfo(value.setup)
    };
  }

  updateProviderConfig(name: string, body: MemoryProviderConfigUpdateRequest): Promise<MemoryProviderConfigUpdateResponse> {
    return this.client.request(`api/memory/providers/${encodeURIComponent(name)}/config`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  async setupProvider(name: string, body: MemoryProviderSetupRequest = { values: {} }): Promise<MemoryProviderSetupResponse> {
    const raw = await this.client.request<unknown>(`api/memory/providers/${encodeURIComponent(name)}/setup`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    const results = Array.isArray(value.results) ? value.results.map(item => {
      const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
      return {
        kind: String(row.kind ?? ""), name: String(row.name ?? ""), status: String(row.status ?? ""),
        command: String(row.command ?? ""), returncode: typeof row.returncode === "number" ? row.returncode : null,
        stdout: String(row.stdout ?? ""), stderr: String(row.stderr ?? "")
      };
    }) : [];
    return {
      ok: value.ok === true, provider: String(value.provider ?? name), results,
      status: value.status ? normalizeProviderRow(value.status) : null
    };
  }

  async resetMemory(body: MemoryResetRequest): Promise<MemoryResetResponse> {
    const raw = await this.client.request<unknown>("api/memory/reset", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    return {
      ok: value.ok === true,
      deleted: Array.isArray(value.deleted) ? value.deleted.filter((x): x is string => typeof x === "string") : []
    };
  }
}
