export interface ModelCapabilities {
  fast?: boolean | null;
  reasoning?: boolean | null;
  daybreak?: boolean | null;
  can_disable_reasoning?: boolean | null;
  supports_tools?: boolean | null;
  supports_vision?: boolean | null;
  supports_reasoning?: boolean | null;
  context_window?: number | null;
  max_output_tokens?: number | null;
  model_family?: string | null;
}
export interface ModelUsageWindow {
  label: string | null;
  used_percent: number | null;
  resets_at: string | null;
  scope: string | null;
}
export interface ModelProviderUsage { windows: ModelUsageWindow[] | null; }
export interface ModelProviderLimit {
  resets_at: string | null;
  scope: string | null;
  models: Record<string, string> | null;
}
export interface ModelProvider {
  slug: string;
  name: string;
  is_current: boolean | null;
  is_user_defined: boolean | null;
  models: string[];
  total_models: number | null;
  source: string | null;
  authenticated: boolean | null;
  auth_type: string | null;
  warning: string | null;
  capabilities: Record<string, ModelCapabilities> | null;
  usage: ModelProviderUsage | null;
  limit: ModelProviderLimit | null;
}
export interface ModelOptionsResponse { providers: ModelProvider[]; }
export interface ModelInfoResponse {
  model: string | null;
  provider: string | null;
  auto_context_length: number | null;
  config_context_length: number | null;
  effective_context_length: number | null;
  capabilities: ModelCapabilities | null;
}
export interface MainModelAssignment { provider: string; model: string; }
export interface AuxiliaryTaskAssignment {
  task: string;
  provider: string;
  model: string;
  base_url: string | null;
}
export interface AuxiliaryModelsResponse {
  tasks: AuxiliaryTaskAssignment[];
  main: MainModelAssignment;
}
export interface MoaModelSlot {
  provider: string;
  model: string;
  reasoning_effort: string | null;
  enabled: boolean;
}
export interface MoaConfigPreset {
  reference_models: MoaModelSlot[];
  aggregator: MoaModelSlot;
  reference_temperature: number | null;
  aggregator_temperature: number | null;
  reference_timeout: number | null;
  degraded_reference_policy: string;
  fanout: string | null;
  max_tokens: number;
  enabled: boolean;
}
export interface MoaConfigResponse {
  default_preset: string;
  active_preset: string;
  presets: Record<string, MoaConfigPreset>;
  reference_models: MoaModelSlot[];
  aggregator: MoaModelSlot;
  reference_temperature: number | null;
  aggregator_temperature: number | null;
  reference_timeout: number | null;
  degraded_reference_policy: string;
  fanout: string | null;
  max_tokens: number;
  enabled: boolean;
}
export interface ModelAssignmentRequest {
  confirm_expensive_model?: boolean;
  scope: "main" | "auxiliary";
  provider: string;
  model: string;
  base_url?: string | null;
  task?: string | null;
}
export interface ModelAssignmentResponse {
  confirm_message: string | null;
  confirm_required: boolean | null;
  ok: boolean;
  scope: string | null;
  provider: string | null;
  model: string | null;
  tasks: string[] | null;
  reset: boolean | null;
}
