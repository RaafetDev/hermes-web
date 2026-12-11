import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { HermesGatewaySocket } from "../gateway/gatewaySocket";
import { mobileGatewayMethods } from "../gateway/methods";
import { ModelCatalogStore } from "./modelCatalogStore";
import type {
  AuxiliaryModelsResponse,
  ModelAssignmentRequest,
  ModelAssignmentResponse,
  ModelInfoResponse,
  ModelOptionsResponse,
  MoaConfigResponse
} from "@hermes-web/shared/types";

export interface HermesModelServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
  gateway?: () => HermesGatewaySocket | null;
  clock?: () => number;
  catalogTtlMs?: number;
}

function normalizeModelOptionsResponse(raw: unknown): ModelOptionsResponse {
  const value = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  if (!Array.isArray(value.providers)) throw new Error("Hermes returned an invalid model catalog response");
  const providers = value.providers.map(item => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) {
      throw new Error("Hermes returned an invalid model provider");
    }
    const row = item as Record<string, unknown>;
    if (typeof row.slug !== "string" || typeof row.name !== "string") {
      throw new Error("Hermes returned a model provider without its required identity");
    }
    if (row.models != null && (!Array.isArray(row.models) || row.models.some(model => typeof model !== "string"))) {
      throw new Error("Hermes returned an invalid model list");
    }
    const models = Array.isArray(row.models) ? row.models as string[] : [];
    if (row.capabilities != null && (typeof row.capabilities !== "object" || Array.isArray(row.capabilities))) {
      throw new Error("Hermes returned invalid model capabilities");
    }
    const rawCapabilities = row.capabilities == null ? {} : row.capabilities as Record<string, unknown>;
    const capabilities = Object.fromEntries(Object.entries(rawCapabilities).map(([name, caps]) => {
      if (typeof caps !== "object" || caps === null || Array.isArray(caps)) {
        throw new Error("Hermes returned invalid capabilities for model " + name);
      }
      const cap = caps as Record<string, unknown>;
      return [name, {
        fast: typeof cap.fast === "boolean" ? cap.fast : null,
        reasoning: typeof cap.reasoning === "boolean" ? cap.reasoning : null,
        daybreak: typeof cap.daybreak === "boolean" ? cap.daybreak : null,
        can_disable_reasoning: typeof cap.can_disable_reasoning === "boolean" ? cap.can_disable_reasoning : null,
        supports_tools: typeof cap.supports_tools === "boolean" ? cap.supports_tools : null,
        supports_vision: typeof cap.supports_vision === "boolean" ? cap.supports_vision : null,
        supports_reasoning: typeof cap.supports_reasoning === "boolean" ? cap.supports_reasoning : null,
        context_window: typeof cap.context_window === "number" ? cap.context_window : null,
        max_output_tokens: typeof cap.max_output_tokens === "number" ? cap.max_output_tokens : null,
        model_family: typeof cap.model_family === "string" ? cap.model_family : null
      }];
    }));
    if (row.usage != null && (typeof row.usage !== "object" || Array.isArray(row.usage))) {
      throw new Error("Hermes returned invalid provider usage");
    }
    const usageRow = row.usage == null ? null : row.usage as Record<string, unknown>;
    if (usageRow?.windows != null && !Array.isArray(usageRow.windows)) {
      throw new Error("Hermes returned invalid provider usage windows");
    }
    const windows = Array.isArray(usageRow?.windows) ? usageRow.windows.map(item => {
      if (typeof item !== "object" || item === null || Array.isArray(item)) {
        throw new Error("Hermes returned an invalid provider usage window");
      }
      const window = item as Record<string, unknown>;
      return {
        label: typeof window.label === "string" ? window.label : null,
        used_percent: typeof window.used_percent === "number" ? window.used_percent : null,
        resets_at: typeof window.resets_at === "string" ? window.resets_at : null,
        scope: typeof window.scope === "string" ? window.scope : null
      };
    }) : null;
    if (row.limit != null && (typeof row.limit !== "object" || Array.isArray(row.limit))) {
      throw new Error("Hermes returned an invalid provider limit");
    }
    const limitRow = row.limit == null ? null : row.limit as Record<string, unknown>;
    if (limitRow?.models != null && (typeof limitRow.models !== "object" || Array.isArray(limitRow.models))) {
      throw new Error("Hermes returned an invalid provider model limit map");
    }
    return {
      slug: String(row.slug ?? ""),
      name: String(row.name ?? row.slug ?? ""),
      is_current: typeof row.is_current === "boolean" ? row.is_current : null,
      is_user_defined: typeof row.is_user_defined === "boolean" ? row.is_user_defined : null,
      models,
      total_models: typeof row.total_models === "number" ? row.total_models : null,
      source: typeof row.source === "string" ? row.source : null,
      authenticated: typeof row.authenticated === "boolean" ? row.authenticated : null,
      auth_type: typeof row.auth_type === "string" ? row.auth_type : null,
      warning: typeof row.warning === "string" ? row.warning : null,
      capabilities,
      usage: usageRow ? { windows } : null,
      limit: limitRow ? {
        resets_at: typeof limitRow.resets_at === "string" ? limitRow.resets_at : null,
        scope: typeof limitRow.scope === "string" ? limitRow.scope : null,
        models: typeof limitRow.models === "object" && limitRow.models !== null ? limitRow.models as Record<string, string> : null
      } : null
    };
  });
  return { providers };
}

function normalizeMoaConfigResponse(raw: unknown): MoaConfigResponse {
  const value = typeof raw === "object" && raw !== null && !Array.isArray(raw) ? raw as Record<string, unknown> : {};
  const normalizeSlot = (slot: unknown) => {
    const row = typeof slot === "object" && slot !== null && !Array.isArray(slot) ? slot as Record<string, unknown> : {};
    return {
      provider: String(row.provider ?? ""),
      model: String(row.model ?? ""),
      reasoning_effort: typeof row.reasoning_effort === "string" ? row.reasoning_effort : null,
      enabled: row.enabled !== false
    };
  };
  const normalizePreset = (preset: unknown) => {
    const row = typeof preset === "object" && preset !== null && !Array.isArray(preset) ? preset as Record<string, unknown> : {};
    return {
      reference_models: Array.isArray(row.reference_models) ? row.reference_models.map(normalizeSlot) : [],
      aggregator: normalizeSlot(row.aggregator),
      reference_temperature: typeof row.reference_temperature === "number" ? row.reference_temperature : null,
      aggregator_temperature: typeof row.aggregator_temperature === "number" ? row.aggregator_temperature : null,
      reference_timeout: typeof row.reference_timeout === "number" ? row.reference_timeout : null,
      degraded_reference_policy: String(row.degraded_reference_policy ?? "loud"),
      fanout: typeof row.fanout === "string" ? row.fanout : null,
      max_tokens: typeof row.max_tokens === "number" ? row.max_tokens : 4096,
      enabled: row.enabled !== false
    };
  };
  const presetsRaw = typeof value.presets === "object" && value.presets !== null && !Array.isArray(value.presets)
    ? value.presets as Record<string, unknown>
    : {};
  return {
    default_preset: String(value.default_preset ?? ""),
    active_preset: String(value.active_preset ?? ""),
    presets: Object.fromEntries(Object.entries(presetsRaw).map(([key, item]) => [key, normalizePreset(item)])),
    reference_models: Array.isArray(value.reference_models) ? value.reference_models.map(normalizeSlot) : [],
    aggregator: normalizeSlot(value.aggregator),
    reference_temperature: typeof value.reference_temperature === "number" ? value.reference_temperature : null,
    aggregator_temperature: typeof value.aggregator_temperature === "number" ? value.aggregator_temperature : null,
    reference_timeout: typeof value.reference_timeout === "number" ? value.reference_timeout : null,
    degraded_reference_policy: String(value.degraded_reference_policy ?? "loud"),
    fanout: typeof value.fanout === "string" ? value.fanout : null,
    max_tokens: typeof value.max_tokens === "number" ? value.max_tokens : 4096,
    enabled: value.enabled !== false
  };
}

export class HermesModelService {
  private readonly client: HermesHttpClient;
  private readonly gateway: () => HermesGatewaySocket | null;
  private readonly catalog: ModelCatalogStore;

  constructor(options: HermesModelServiceOptions) {
    this.client = new HermesHttpClient(options);
    this.gateway = options.gateway ?? (() => null);
    this.catalog = new ModelCatalogStore(
      refresh => this.loadModelOptions(refresh),
      options.clock,
      options.catalogTtlMs
    );
  }

  getModelOptions(refresh = false): Promise<ModelOptionsResponse> {
    return this.catalog.ensureLoaded(refresh);
  }

  invalidateModelCatalog(): void {
    this.catalog.invalidate();
  }

  private async loadModelOptions(refresh: boolean): Promise<ModelOptionsResponse> {
    const gateway = this.gateway();
    if (gateway?.status === "ready") {
      try {
        const raw = await gateway.sendRpc<unknown>(mobileGatewayMethods.MODEL_OPTIONS, {
          refresh,
          include_unconfigured: false
        });
        return normalizeModelOptionsResponse(raw);
      } catch {
        // Match Android ModelOptionsRepository: older gateways and malformed/failing RPC use REST.
      }
    }
    const query = new URLSearchParams({ refresh: String(refresh), include_unconfigured: "false" });
    const raw = await this.client.request<unknown>(`api/model/options?${query.toString()}`);
    return normalizeModelOptionsResponse(  async getMoaConfig(): Promise<MoaConfigResponse> {
    const raw = await this.client.request<unknown>("api/model/moa");
    return normalizeMoaConfigResponse(raw);
  }

  async saveMoaConfig(config: MoaConfigResponse): Promise<MoaConfigResponse> {
    const raw = await this.client.request<unknown>("api/model/moa", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(config)
    });
    return normalizeMoaConfigResponse(raw);
  }
nfig(): Promise<MoaConfigResponse> {
    const raw = await this.client.request<unknown>("api/model/moa");
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    const normalizeSlot = (slot: unknown) => {
      const row = typeof slot === "object" && slot !== null ? slot as Record<string, unknown> : {};
      return {
        provider: String(row.provider ?? ""),
        model: String(row.model ?? ""),
        reasoning_effort: typeof row.reasoning_effort === "string" ? row.reasoning_effort : null,
        enabled: row.enabled !== false
      };
    };
    const normalizePreset = (preset: unknown) => {
      const row = typeof preset === "object" && preset !== null ? preset as Record<string, unknown> : {};
      return {
        reference_models: Array.isArray(row.reference_models) ? row.reference_models.map(normalizeSlot) : [],
        aggregator: normalizeSlot(row.aggregator),
        reference_temperature: typeof row.reference_temperature === "number" ? row.reference_temperature : null,
        aggregator_temperature: typeof row.aggregator_temperature === "number" ? row.aggregator_temperature : null,
        reference_timeout: typeof row.reference_timeout === "number" ? row.reference_timeout : null,
        degraded_reference_policy: String(row.degraded_reference_policy ?? "loud"),
        fanout: typeof row.fanout === "string" ? row.fanout : null,
        max_tokens: typeof row.max_tokens === "number" ? row.max_tokens : 4096,
        enabled: row.enabled !== false
      };
    };
    const presetsRaw = typeof value.presets === "object" && value.presets !== null ? value.presets as Record<string, unknown> : {};
    return {
      default_preset: String(value.default_preset ?? ""),
      active_preset: String(value.active_preset ?? ""),
      presets: Object.fromEntries(Object.entries(presetsRaw).map(([key, item]) => [key, normalizePreset(item)])),
      reference_models: Array.isArray(value.reference_models) ? value.reference_models.map(normalizeSlot) : [],
      aggregator: normalizeSlot(value.aggregator),
      reference_temperature: typeof value.reference_temperature === "number" ? value.reference_temperature : null,
      aggregator_temperature: typeof value.aggregator_temperature === "number" ? value.aggregator_temperature : null,
      reference_timeout: typeof value.reference_timeout === "number" ? value.reference_timeout : null,
      degraded_reference_policy: String(value.degraded_reference_policy ?? "loud"),
      fanout: typeof value.fanout === "string" ? value.fanout : null,
      max_tokens: typeof value.max_tokens === "number" ? value.max_tokens : 4096,
      enabled: value.enabled !== false
    };
  }

  setModelAssignment(body: ModelAssignmentRequest): Promise<ModelAssignmentResponse> {
    return this.client.request("api/model/set", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }
}
