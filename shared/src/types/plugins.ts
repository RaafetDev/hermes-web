export type PluginSettingFieldType = "string" | "number" | "boolean" | "enum" | "secret" | "json";
export type PluginServerState = "connected" | "app_not_running" | "endpoint_unavailable" | "no_interactive_session" | "version_too_old" | "missing_app" | "unknown";

export interface PluginSettingField {
  key: string; type: PluginSettingFieldType; label: string; description: string; required: boolean;
  value: unknown | null; default: unknown | null; choices: string[] | null; env: string | null; has_value: boolean | null;
}
export interface PluginServerRow { name: string; state: PluginServerState; sentence: string }
export interface AgentPluginRow {
  name: string; key: string | null; version: string; description: string; source: string; status: string;
  portable: boolean; install_dir: string; has_desktop_half: boolean; servers: PluginServerRow[];
  settings_schema: PluginSettingField[] | null; catalog_name: string | null; catalog_tier: string | null;
  installed_sha: string | null; catalog_sha: string | null; catalog_version: string | null;
  update_available: boolean | null; pinned_sha: string | null;
}
export interface PluginsManageSettingsResult { ok: boolean; name: string | null; written: string[] | null; plugin: AgentPluginRow | null; error: string | null }
export interface PluginUpdateAllRow { name: string; status: string; detail: string; isNeedsReview: boolean }
export interface PluginUpdateAllSkip { name: string; reason: string }
export interface PluginUpdateAllResult { results: PluginUpdateAllRow[]; skipped: PluginUpdateAllSkip[]; current: number }
export interface PluginAutoUpdateState { auto_apply: boolean; check_hours: number }
export interface PluginRemovalResult { ok: boolean; name: string | null; error: string | null }

export interface PluginTabInfo { path: string | null; position: string | null; override: string | null; hidden: boolean }
export interface PluginManifestData {
  name: string | null; label: string | null; description: string | null; icon: string | null; version: string | null;
  tab: PluginTabInfo | null; slots: string[] | null; entry: string | null; css: string | null; has_api: boolean; source: string | null;
}
export interface PluginInfo {
  name: string; description: string | null; version: string | null; source: string | null; runtime_status: string | null;
  has_dashboard_manifest: boolean; dashboard_manifest: PluginManifestData | null; can_remove: boolean; can_update_git: boolean;
  auth_required: boolean; auth_command: string | null; user_hidden: boolean;
  enabled: boolean; installed: boolean; removable: boolean;
}
export interface DashboardPluginMeta { name: string | null; label: string | null; description: string | null; tab: PluginTabInfo | null }
export interface ProviderOption { name: string; description: string | null }
export interface PluginsHubProviders { memory_provider: string | null; memory_options: ProviderOption[]; context_engine: string | null; context_options: ProviderOption[] }
export interface PluginsHubResponse { plugins: PluginInfo[]; orphan_dashboard_plugins: DashboardPluginMeta[]; providers: PluginsHubProviders | null }
export interface PluginUpdateRequest { accept_capabilities: boolean }
export interface PluginUpdateResult {
  ok: boolean; unchanged: boolean; consent_required: boolean; delta: Record<string, string[]> | null;
  delta_lines: string[] | null; error: string | null; capability_delta: string[];
}
export interface AgentPluginInstallBody { identifier: string; force: boolean; enable: boolean; catalog_name: string | null; ref: string | null }
export interface PluginCatalogCapabilities { provides_tools: string[]; provides_hooks: string[]; provides_middleware: string[]; requires_env: string[] }
export interface PluginCatalogRemovedEntry { name: string | null; repo: string | null; reason: string | null; date: string | null }
export interface PluginCatalogEntry {
  name: string; catalog_name: string | null; repo: string | null; sha: string | null; sha_short: string | null;
  description: string | null; maintainer: string | null; tier: string | null; category: string | null;
  requires_hermes: string | null; subdir: string | null; docs_url: string | null; platforms: string[];
  capabilities: PluginCatalogCapabilities | null; capability_summary: string | null; installed: boolean;
  installed_sha: string | null; update_available: boolean; runtime_status: string | null;
  display_name: string; is_official: boolean;
}
export interface PluginCatalogResponse { entries: PluginCatalogEntry[]; removed: PluginCatalogRemovedEntry[]; generated_at: string | null }
export interface PluginProvidersPutRequest { memory_provider: string | null; context_engine: string | null }

type Rec = Record<string, unknown>;
const rec = (value: unknown): Rec => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Rec : {};
const str = (value: unknown): string | null => typeof value === "string" ? value : null;
const bool = (value: unknown): boolean | null => typeof value === "boolean" ? value : null;
const strings = (value: unknown): string[] => Array.isArray(value) ? value.filter((item): item is string => typeof item === "string") : [];
function settingType(value: unknown): PluginSettingFieldType {
  return value === "number" || value === "boolean" || value === "enum" || value === "secret" || value === "json" ? value : "string";
}
function normalizeTab(value: unknown): PluginTabInfo | null {
  if (value == null) return null;
  const r=rec(value);return {path:str(r.path),position:str(r.position),override:str(r.override),hidden:bool(r.hidden)??false};
}
function normalizeManifest(value: unknown): PluginManifestData | null {
  if (value == null) return null;
  const r=rec(value);return {name:str(r.name),label:str(r.label),description:str(r.description),icon:str(r.icon),version:str(r.version),
    tab:normalizeTab(r.tab),slots:Array.isArray(r.slots)?strings(r.slots):null,entry:str(r.entry),css:str(r.css),
    has_api:bool(r.has_api)??false,source:str(r.source)};
}
export function normalizePluginInfo(value: unknown): PluginInfo {
  const r=rec(value), runtime=str(r.runtime_status), source=str(r.source);
  const enabled=runtime?.toLowerCase()==="enabled";
  const installed=enabled || runtime?.toLowerCase()==="disabled";
  const canRemove=bool(r.can_remove)??false;
  return {name:str(r.name)??"",description:str(r.description),version:str(r.version),source,runtime_status:runtime,
    has_dashboard_manifest:bool(r.has_dashboard_manifest)??false,dashboard_manifest:normalizeManifest(r.dashboard_manifest),
    can_remove:canRemove,can_update_git:bool(r.can_update_git)??false,auth_required:bool(r.auth_required)??false,
    auth_command:str(r.auth_command),user_hidden:bool(r.user_hidden)??false,enabled,installed,
    removable:canRemove && (source==="user" || source==="git")};
}
function normalizeProviderOption(value: unknown): ProviderOption {
  const r=rec(value);return {name:str(r.name)??"",description:str(r.description)};
}
function normalizeDashboardMeta(value: unknown): DashboardPluginMeta {
  const r=rec(value);return {name:str(r.name),label:str(r.label),description:str(r.description),tab:normalizeTab(r.tab)};
}
export function normalizePluginsHub(value: unknown): PluginsHubResponse {
  const r=rec(value), providers=rec(r.providers);
  return {plugins:Array.isArray(r.plugins)?r.plugins.map(normalizePluginInfo):[],
    orphan_dashboard_plugins:Array.isArray(r.orphan_dashboard_plugins)?r.orphan_dashboard_plugins.map(normalizeDashboardMeta):[],
    providers:r.providers==null?null:{memory_provider:str(providers.memory_provider),
      memory_options:Array.isArray(providers.memory_options)?providers.memory_options.map(normalizeProviderOption):[],
      context_engine:str(providers.context_engine),context_options:Array.isArray(providers.context_options)?providers.context_options.map(normalizeProviderOption):[]}};
}
function normalizeCatalogCapabilities(value: unknown): PluginCatalogCapabilities | null {
  if(value==null)return null;const r=rec(value);
  return {provides_tools:strings(r.provides_tools),provides_hooks:strings(r.provides_hooks),
    provides_middleware:strings(r.provides_middleware),requires_env:strings(r.requires_env)};
}
export function normalizePluginCatalogEntry(value: unknown): PluginCatalogEntry {
  const r=rec(value), name=str(r.name)??"", tier=str(r.tier), catalogName=str(r.catalog_name);
  return {name,catalog_name:catalogName,repo:str(r.repo),sha:str(r.sha),sha_short:str(r.sha_short),description:str(r.description),
    maintainer:str(r.maintainer),tier,category:str(r.category),requires_hermes:str(r.requires_hermes),subdir:str(r.subdir),
    docs_url:str(r.docs_url),platforms:strings(r.platforms),capabilities:normalizeCatalogCapabilities(r.capabilities),
    capability_summary:str(r.capability_summary),installed:bool(r.installed)??false,installed_sha:str(r.installed_sha),
    update_available:bool(r.update_available)??false,runtime_status:str(r.runtime_status),
    display_name:catalogName?.trim()?catalogName:name,is_official:tier?.toLowerCase()==="official"};
}
export function normalizePluginCatalog(value: unknown): PluginCatalogResponse {
  const r=rec(value);
  return {entries:Array.isArray(r.entries)?r.entries.map(normalizePluginCatalogEntry):[],
    removed:Array.isArray(r.removed)?r.removed.map(item=>{const x=rec(item);return {name:str(x.name),repo:str(x.repo),reason:str(x.reason),date:str(x.date)}}):[],
    generated_at:str(r.generated_at)};
}
function normalizeSetting(value: unknown): PluginSettingField {
  const r=rec(value);return {key:str(r.key)??"",type:settingType(r.type),label:str(r.label)??"",description:str(r.description)??"",
    required:bool(r.required)??false,value:r.value??null,default:r.default??null,choices:Array.isArray(r.choices)?strings(r.choices):null,
    env:str(r.env),has_value:bool(r.has_value)};
}
function normalizeServer(value: unknown): PluginServerRow {
  const r=rec(value), state=str(r.state);
  const states: PluginServerState[]=["connected","app_not_running","endpoint_unavailable","no_interactive_session","version_too_old","missing_app","unknown"];
  return {name:str(r.name)??"",state:states.includes(state as PluginServerState)?state as PluginServerState:"unknown",sentence:str(r.sentence)??""};
}
export function normalizeAgentPluginRow(value: unknown): AgentPluginRow {
  const r=rec(value);
  return {name:str(r.name)??"",key:str(r.key),version:str(r.version)??"",description:str(r.description)??"",source:str(r.source)??"",
    status:str(r.status)??"",portable:bool(r.portable)??false,install_dir:str(r.install_dir)??"",has_desktop_half:bool(r.has_desktop_half)??false,
    servers:Array.isArray(r.servers)?r.servers.map(normalizeServer):[],settings_schema:Array.isArray(r.settings_schema)?r.settings_schema.map(normalizeSetting):null,
    catalog_name:str(r.catalog_name),catalog_tier:str(r.catalog_tier),installed_sha:str(r.installed_sha),catalog_sha:str(r.catalog_sha),
    catalog_version:str(r.catalog_version),update_available:bool(r.update_available),pinned_sha:str(r.pinned_sha)};
}
export function normalizePluginManageSettingsResult(value: unknown): PluginsManageSettingsResult {
  const r=rec(value);return {ok:bool(r.ok)??false,name:str(r.name),written:Array.isArray(r.written)?strings(r.written):null,
    plugin:r.plugin==null?null:normalizeAgentPluginRow(r.plugin),error:str(r.error)};
}
export function normalizePluginUpdateAll(value: unknown): PluginUpdateAllResult {
  const r=rec(value);
  return {results:Array.isArray(r.results)?r.results.map(item=>{const x=rec(item),status=str(x.status)??"";return {name:str(x.name)??"",status,detail:str(x.detail)??"",isNeedsReview:status==="needs_review"}}):[],
    skipped:Array.isArray(r.skipped)?r.skipped.map(item=>{const x=rec(item);return {name:str(x.name)??"",reason:str(x.reason)??""}}):[],
    current:typeof r.current==="number"?r.current:0};
}
export function normalizePluginAutoUpdate(value: unknown): PluginAutoUpdateState {
  const r=rec(value);return {auto_apply:bool(r.auto_apply)??false,check_hours:typeof r.check_hours==="number"?r.check_hours:24};
}
export function normalizePluginRemoval(value: unknown): PluginRemovalResult {
  const r=rec(value);return {ok:bool(r.ok)??false,name:str(r.name),error:str(r.error)};
}
export function normalizePluginUpdate(value: unknown): PluginUpdateResult {
  const r=rec(value), delta=rec(r.delta);
  const deltaMap=Object.fromEntries(Object.entries(delta).map(([key,item])=>[key,strings(item)]));
  const lines=Array.isArray(r.delta_lines)?strings(r.delta_lines):null;
  const capabilityDelta=lines?.length?lines:Object.entries(deltaMap).map(([surface,items])=>surface+": "+items.join(", "));
  return {ok:bool(r.ok)??false,unchanged:bool(r.unchanged)??false,consent_required:bool(r.consent_required)??false,
    delta:Object.keys(deltaMap).length?deltaMap:null,delta_lines:lines,error:str(r.error),capability_delta:capabilityDelta};
}
