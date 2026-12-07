export interface ManagedFileEntry { name:string; path:string; is_directory:boolean; size?:number|null; mtime?:number|null; mime_type?:string|null; }
export interface ManagedFilesListResponse { path:string; parent?:string|null; entries:ManagedFileEntry[]; root?:string|null; locked_root?:string|null; can_change_path?:boolean; }
export interface ManagedFileRead { name:string; path:string; size:number; mime_type:string; data_url:string; root?:string|null; locked_root?:string|null; can_change_path?:boolean; }
export interface ManagedFileActionResponse { ok:boolean; path?:string|null; entry?:ManagedFileEntry|null; root?:string|null; locked_root?:string|null; can_change_path?:boolean; }
export interface ManagedDirectoryCreate { path:string; }
export interface ManagedFileDelete { path:string; recursive?:boolean; }
