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
  const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
  if (!Array.isArray(value.providers)) throw new Error("Hermes returned an invalid model catalog response");
  const providers = value.providers.map(item => {
    const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
    const models = Array.isArray(row.models) ? row.models.filter((x): x is string => typeof x === "string") : [];
    const rawCapabilities = typeof row.capabilities === "object" && row.capabilities !== null ? row.capabilities as Record<string, unknown> : {};
    const capabilities = Object.fromEntries(Object.entries(rawCapabilities).map(([name, caps]) => {
      const cap = typeof caps === "object" && caps !== null ? caps as Record<string, unknown> : {};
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
    const usageRow = typeof row.usage === "object" && row.usage !== null ? row.usage as Record<string, unknown> : null;
    const windows = Array.isArray(usageRow?.windows) ? usageRow.windows.map(item => {
      const window = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
      return {
        label: typeof window.label === "string" ? window.label : null,
        used_percent: typeof window.used_percent === "number" ? window.used_percent : null,
        resets_at: typeof window.resets_at === "string" ? window.resets_at : null,
        scope: typeof window.scope === "string" ? window.scope : null
      };
    }) : null;
    const limitRow = typeof row.limit === "object" && row.limit !== null ? row.limit as Record<string, unknown> : null;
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
    return normalizeModelOptionsResponse(raw);
  }

  async getModelInfo(): Promise<ModelInfoResponse> {
    const raw = await this.client.request<unknown>("api/model/info");
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    const cap = typeof value.capabilities === "object" && value.capabilities !== null ? value.capabilities as Record<string, unknown> : null;
    return {
      model: typeof value.model === "string" ? value.model : null,
      provider: typeof value.provider === "string" ? value.provider : null,
      auto_context_length: typeof value.auto_context_length === "number" ? value.auto_context_length : null,
      config_context_length: typeof value.config_context_length === "number" ? value.config_context_length : null,
      effective_context_length: typeof value.effective_context_length === "number" ? value.effective_context_length : null,
      capabilities: cap ? {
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
      } : null
    };
  }

  async getAuxiliaryModels(): Promise<AuxiliaryModelsResponse> {
    const raw = await this.client.request<unknown>("api/model/auxiliary");
    const value = typeof raw === "object" && raw !== null ? raw as Record<string, unknown> : {};
    const main = typeof value.main === "object" && value.main !== null ? value.main as Record<string, unknown> : {};
    const tasks = Array.isArray(value.tasks) ? value.tasks.map(item => {
      const row = typeof item === "object" && item !== null ? item as Record<string, unknown> : {};
      return {
        task: String(row.task ?? ""),
        provider: String(row.provider ?? "auto"),
        model: String(row.model ?? "auto"),
        base_url: typeof row.base_url === "string" ? row.base_url : null
      };
    }) : [];
    return { tasks, main: { provider: String(main.provider ?? ""), model: String(main.model ?? "") } };
  }

  async getMoaConfig(): Promise<MoaConfigResponse> {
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
