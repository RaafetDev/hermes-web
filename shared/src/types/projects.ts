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
