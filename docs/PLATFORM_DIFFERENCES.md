export interface ProjectFolder { path:string; label?:string|null; is_primary?:boolean|number|null; }
export interface ProjectInfo { id:string; name:string; slug?:string|null; color?:string|null; icon?:string|null; description?:string|null; primary_path?:string|null; archived?:boolean|number|null; folders:ProjectFolder[]; }
export interface ProjectsListResponse { projects:ProjectInfo[]; activeId?:string|null; }
export interface DiscoveredRepo { root:string; label?:string; sessions?:number; }
export interface DiscoveredReposResponse { repos:DiscoveredRepo[]; }
export interface ProjectsCreateParams { name:string; folders?:string[]|null; description?:string|null; color?:string|null; }
export interface ProjectsUpdateParams { id:string; name?:string|null; description?:string|null; color?:string|null; }
export interface ProjectsArchiveParams { id:string; restore?:boolean|null; }
export interface ProjectIdParams { id:string; }
export interface ProjectsAddFolderParams { id:string; path:string; is_primary?:boolean|null; }
export interface ProjectFolderParams { id:string; path:string; }


## Projects and workspaces

- Project mutations and discovery use profile-scoped gateway RPC methods. The shared gateway decorator attaches the active profile to the `projects.*` allowlisted methods.
- The browser currently accepts a folder path as text instead of porting Android's remote folder picker. Repository suggestions come from `projects.discover_repos`; this is not a filesystem scan.
- The Projects view refreshes after mutations and guards list loads and mutations against a service/profile switch. Android's debounced `change` event refresh remains pending.
