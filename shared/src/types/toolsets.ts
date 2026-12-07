export interface HermesToolset { name:string; label?:string|null; description?:string|null; enabled:boolean; available?:boolean|null; configured?:boolean|null; tools?:string[]|null; }
export interface ToolsetEnvVar { key:string; prompt?:string|null; url?:string|null; default?:string|null; is_set:boolean; }
export interface ToolsetProvider { name:string; badge?:string|null; tag?:string|null; env_vars?:ToolsetEnvVar[]; post_setup?:string|null; requires_nous_auth?:boolean; is_active?:boolean; status?:string|null; }
export interface ToolsetConfig { name:string; has_category?:boolean; providers:ToolsetProvider[]; active_provider?:string|null; active_search_backend?:string|null; active_extract_backend?:string|null; }
export interface ToolsetProviderSelectResponse { ok?:boolean; name?:string|null; provider?:string|null; needs_nous_auth?:boolean; feature?:string|null; }
export interface ToolsetEnvUpdateResponse { ok?:boolean; name?:string|null; saved?:string[]; skipped?:string[]; is_set?:Record<string,boolean>; }
export interface EnvVarRevealResponse { key:string; value:string; }
export interface ToolsetPostSetupResponse { ok?:boolean; pid?:number|null; name?:string|null; key?:string|null; }
export interface ToolsetActionStatus { exit_code?:number|null; lines?:string[]; name?:string|null; pid?:number|null; running?:boolean; }
