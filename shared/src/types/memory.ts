export interface MemoryResponse {
  active: string | null;
  builtin_files: BuiltinFileSizes | null;
  providers: MemoryProviderStatusRow[];
}
export interface BuiltinFileSizes {
  memory: number | null;
  user: number | null;
}
export interface MemoryProviderStatusRow {
  name: string;
  description: string;
  available: boolean;
  configured: boolean;
  status: string;
  setup: MemoryProviderSetupInfo | null;
}
export interface MemoryProviderSetupInfo {
  pip_dependencies: string[];
  external_dependencies: MemoryProviderExternalDependency[];
  required_env: string[];
  dependencies_installed: boolean | null;
}
export interface MemoryProviderExternalDependency {
  name: string;
  install: string;
  check: string;
}
export interface MemoryProviderConfigResponse {
  name: string;
  label: string;
  docs_url: string;
  fields: MemoryProviderField[];
  setup: MemoryProviderSetupInfo | null;
}
export interface MemoryProviderField {
  description: string;
  group: string;
  info: string | null;
  inline: boolean;
  is_set: boolean;
  key: string;
  kind: string;
  label: string;
  options: MemoryProviderFieldOption[];
  placeholder: string;
  value: string;
}
export interface MemoryProviderFieldOption {
  description: string;
  label: string;
  value: string;
}
export interface MemoryProviderConfigUpdateRequest {
  values: Record<string, string>;
}
export interface MemoryProviderConfigUpdateResponse {
  ok: boolean;
  active: string | null;
}
export interface MemoryProviderSetupRequest {
  values: Record<string, string>;
}
export interface MemoryProviderSetupResult {
  kind: string;
  name: string;
  status: string;
  command: string;
  returncode: number | null;
  stdout: string;
  stderr: string;
}
export interface MemoryProviderSetupResponse {
  ok: boolean;
  provider: string;
  results: MemoryProviderSetupResult[];
  status: MemoryProviderStatusRow | null;
}
export interface MemoryResetRequest {
  target: "memory" | "user" | "all";
}
export interface MemoryResetResponse {
  ok: boolean;
  deleted: string[];
}
export interface LearningGraphNode {
  id: string;
  label: string;
  kind: string;
  timestamp: number | null;
  category: string | null;
  useCount: number;
  state: string | null;
  createdBy: string | null;
  pinned: boolean;
}
export interface LearningGraphEdge {
  source: string;
  target: string;
}
export interface LearningGraphMemoryCard {
  source: string;
  timestamp: number | null;
  title: string;
  body: string;
}
export interface LearningGraphResponse {
  nodes: LearningGraphNode[];
  edges: LearningGraphEdge[];
  memory: LearningGraphMemoryCard[];
}
