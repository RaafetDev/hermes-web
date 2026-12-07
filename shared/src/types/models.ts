export interface ModelOptionsResponse { providers: ModelProvider[] }
export interface ModelProvider {
  slug: string; name: string; is_current: boolean | null; is_user_defined: boolean | null; models: string[] | null;
  total_models: number | null; source: string | null; authenticated: boolean | null; auth_type: string | null;
  warning: string | null; capabilities: Record<string, ModelCapabilities> | null; usage: ProviderUsage | null; limit: ProviderLimit | null;
}
export interface ProviderUsage { windows: UsageWindow[] | null }
export interface UsageWindow { label: string | null; used_percent: number | null; resets_at: string | null; scope: string | null }
export interface ProviderLimit { resets_at: string | null; scope: string | null; models: Record<string, string> | null }
export interface ModelCapabilities {
  fast: boolean | null; reasoning: boolean | null; daybreak: boolean | null; can_disable_reasoning: boolean | null;
  supports_tools: boolean | null; supports_vision: boolean | null; supports_reasoning: boolean | null;
  context_window: number | null; max_output_tokens: number | null; model_family: string | null;
}
export interface ModelInfoResponse {
  model: string | null; provider: string | null; auto_context_length: number | null;
  config_context_length: number | null; effective_context_length: number | null; capabilities: ModelCapabilities | null;
}
export interface MainModelAssignment { provider: string; model: string }
export interface AuxiliaryTaskAssignment { task: string; provider: string; model: string; base_url: string | null }
export interface AuxiliaryModelsResponse { tasks: AuxiliaryTaskAssignment[]; main: MainModelAssignment }
export interface MoaModelSlot { provider: string; model: string; reasoning_effort: string | null; enabled: boolean }
export interface MoaConfigPreset {
  reference_models: MoaModelSlot[]; aggregator: MoaModelSlot; reference_temperature: number | null;
  aggregator_temperature: number | null; reference_timeout: number | null; degraded_reference_policy: string;
  fanout: string | null; max_tokens: number; enabled: boolean;
}
export interface MoaConfigResponse {
  default_preset: string; active_preset: string; presets: Record<string, MoaConfigPreset>;
  reference_models: MoaModelSlot[]; aggregator: MoaModelSlot; reference_temperature: number | null;
  aggregator_temperature: number | null; reference_timeout: number | null; degraded_reference_policy: string;
  fanout: string | null; max_tokens: number; enabled: boolean;
}
export interface ModelAssignmentRequest {
  confirm_expensive_model?: boolean; scope: string; provider: string; model: string; base_url?: string | null; task?: string | null;
}
export interface ModelAssignmentResponse {
  confirm_message: string | null; confirm_required: boolean | null; ok: boolean; scope: string | null;
  provider: string | null; model: string | null; tasks: string[] | null; reset: boolean | null;
}
export interface PinnedModel { providerSlug: string; modelName: string }

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => typeof v === "object" && v !== null && !Array.isArray(v) ? v as Rec : {};
const str = (v: unknown): string | null => typeof v === "string" ? v : null;
const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const bool = (v: unknown): boolean | null => typeof v === "boolean" ? v : null;
const strings = (v: unknown): string[] | null => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null;
export function normalizeModelCapabilities(value: unknown): ModelCapabilities {
  const r=rec(value);
  return {
    fast:bool(r.fast),reasoning:bool(r.reasoning),daybreak:bool(r.daybreak),can_disable_reasoning:bool(r.can_disable_reasoning),
    supports_tools:bool(r.supports_tools),supports_vision:bool(r.supports_vision),supports_reasoning:bool(r.supports_reasoning),
    context_window:num(r.context_window),max_output_tokens:num(r.max_output_tokens),model_family:str(r.model_family)
  };
}
export function normalizeModelOptions(value: unknown): ModelOptionsResponse {
  const r=rec(value);
  return {providers:Array.isArray(r.providers)?r.providers.map(item=>{
    const p=rec(item), capabilities=rec(p.capabilities), usage=rec(p.usage), limit=rec(p.limit);
    return {
      slug:str(p.slug)??"",name:str(p.name)??"",is_current:bool(p.is_current),is_user_defined:bool(p.is_user_defined),
      models:strings(p.models),total_models:num(p.total_models),source:str(p.source),authenticated:bool(p.authenticated),
      auth_type:str(p.auth_type),warning:str(p.warning),
      capabilities:p.capabilities==null?null:Object.fromEntries(Object.entries(capabilities).map(([k,v])=>[k,normalizeModelCapabilities(v)])),
      usage:p.usage==null?null:{windows:Array.isArray(usage.windows)?usage.windows.map(item=>{const w=rec(item);return {label:str(w.label),used_percent:num(w.used_percent),resets_at:str(w.resets_at),scope:str(w.scope)}}):null},
      limit:p.limit==null?null:{resets_at:str(limit.resets_at),scope:str(limit.scope),models:limit.models==null?null:Object.fromEntries(Object.entries(rec(limit.models)).filter((entry):entry is [string,string]=>typeof entry[1]==="string"))}
    };
  }).filter(p=>p.slug.length>0):[]};
}
export function normalizeModelInfo(value: unknown): ModelInfoResponse {
  const r=rec(value);
  return {model:str(r.model),provider:str(r.provider),auto_context_length:num(r.auto_context_length),config_context_length:num(r.config_context_length),effective_context_length:num(r.effective_context_length),capabilities:r.capabilities==null?null:normalizeModelCapabilities(r.capabilities)};
}
export function normalizeAuxiliaryModels(value: unknown): AuxiliaryModelsResponse {
  const r=rec(value), main=rec(r.main);
  return {
    main:{provider:str(main.provider)??"",model:str(main.model)??""},
    tasks:Array.isArray(r.tasks)?r.tasks.map(item=>{const t=rec(item);return {task:str(t.task)??"",provider:str(t.provider)??"auto",model:str(t.model)??"",base_url:str(t.base_url)}}):[]
  };
}
function normalizeMoaSlot(value: unknown): MoaModelSlot {
  const r=rec(value);return {provider:str(r.provider)??"",model:str(r.model)??"",reasoning_effort:str(r.reasoning_effort),enabled:typeof r.enabled==="boolean"?r.enabled:true};
}
function normalizeMoaPreset(value: unknown): MoaConfigPreset {
  const r=rec(value);
  return {
    reference_models:Array.isArray(r.reference_models)?r.reference_models.map(normalizeMoaSlot):[],aggregator:normalizeMoaSlot(r.aggregator),
    reference_temperature:num(r.reference_temperature),aggregator_temperature:num(r.aggregator_temperature),reference_timeout:num(r.reference_timeout),
    degraded_reference_policy:str(r.degraded_reference_policy)??"loud",fanout:str(r.fanout),max_tokens:num(r.max_tokens)??4096,
    enabled:typeof r.enabled==="boolean"?r.enabled:true
  };
}
export function normalizeMoaConfig(value: unknown): MoaConfigResponse {
  const r=rec(value),presets=rec(r.presets);
  return {
    default_preset:str(r.default_preset)??"",active_preset:str(r.active_preset)??"",
    presets:Object.fromEntries(Object.entries(presets).map(([k,v])=>[k,normalizeMoaPreset(v)])),
    ...normalizeMoaPreset(r)
  };
}
export function normalizeModelAssignment(value: unknown): ModelAssignmentResponse {
  const r=rec(value);
  return {confirm_message:str(r.confirm_message),confirm_required:bool(r.confirm_required),ok:bool(r.ok)??false,scope:str(r.scope),provider:str(r.provider),model:str(r.model),tasks:strings(r.tasks),reset:bool(r.reset)};
}
export function mergeModelInfoCapabilities(providers: ModelProvider[], info: ModelInfoResponse | null): ModelProvider[] {
  const providerSlug=info?.provider?.trim(), modelName=info?.model?.trim(), canonical=info?.capabilities;
  if(!providerSlug||!modelName||!canonical)return providers;
  let changed=false;
  const merged=providers.map(provider=>{
    if(provider.slug.toLowerCase()!==providerSlug.toLowerCase()||!provider.models?.includes(modelName))return provider;
    changed=true;
    const current=provider.capabilities?.[modelName];
    const capabilities:ModelCapabilities={
      fast:current?.fast??null,reasoning:current?.reasoning??null,daybreak:current?.daybreak??null,
      can_disable_reasoning:current?.can_disable_reasoning??null,
      supports_tools:canonical.supports_tools??current?.supports_tools??null,
      supports_vision:canonical.supports_vision??current?.supports_vision??null,
      supports_reasoning:canonical.supports_reasoning??current?.supports_reasoning??null,
      context_window:canonical.context_window??current?.context_window??null,
      max_output_tokens:canonical.max_output_tokens??current?.max_output_tokens??null,
      model_family:canonical.model_family??current?.model_family??null
    };
    return {...provider,capabilities:{...(provider.capabilities??{}),[modelName]:capabilities}};
  });
  return changed?merged:providers;
}

/** Mirrors kotlinx.serialization with encodeDefaults=false and explicitNulls=false for MOA writes. */
export function serializeMoaConfig(value: MoaConfigResponse): Record<string, unknown> {
  const slot = (item: MoaModelSlot): Record<string, unknown> => {
    const result: Record<string, unknown> = { provider: item.provider, model: item.model };
    if (item.reasoning_effort !== null) result.reasoning_effort = item.reasoning_effort;
    if (item.enabled !== true) result.enabled = item.enabled;
    return result;
  };
  const preset = (item: MoaConfigPreset): Record<string, unknown> => {
    const result: Record<string, unknown> = {
      reference_models: item.reference_models.map(slot),
      aggregator: slot(item.aggregator)
    };
    if (item.reference_temperature !== null) result.reference_temperature = item.reference_temperature;
    if (item.aggregator_temperature !== null) result.aggregator_temperature = item.aggregator_temperature;
    if (item.reference_timeout !== null) result.reference_timeout = item.reference_timeout;
    if (item.degraded_reference_policy !== "loud") result.degraded_reference_policy = item.degraded_reference_policy;
    if (item.fanout !== null) result.fanout = item.fanout;
    if (item.max_tokens !== 4096) result.max_tokens = item.max_tokens;
    if (item.enabled !== true) result.enabled = item.enabled;
    return result;
  };
  const result: Record<string, unknown> = {};
  if (value.default_preset !== "") result.default_preset = value.default_preset;
  if (value.active_preset !== "") result.active_preset = value.active_preset;
  if (Object.keys(value.presets).length) result.presets = Object.fromEntries(Object.entries(value.presets).map(([key, item]) => [key, preset(item)]));
  if (value.reference_models.length) result.reference_models = value.reference_models.map(slot);
  if (value.aggregator.provider !== "" || value.aggregator.model !== "" || value.aggregator.reasoning_effort !== null || value.aggregator.enabled !== true) {
    result.aggregator = slot(value.aggregator);
  }
  if (value.reference_temperature !== null) result.reference_temperature = value.reference_temperature;
  if (value.aggregator_temperature !== null) result.aggregator_temperature = value.aggregator_temperature;
  if (value.reference_timeout !== null) result.reference_timeout = value.reference_timeout;
  if (value.degraded_reference_policy !== "loud") result.degraded_reference_policy = value.degraded_reference_policy;
  if (value.fanout !== null) result.fanout = value.fanout;
  if (value.max_tokens !== 4096) result.max_tokens = value.max_tokens;
  if (value.enabled !== true) result.enabled = value.enabled;
  return result;
}
