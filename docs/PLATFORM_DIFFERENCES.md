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


## Hosted rooms

- The web port currently supports read-only hosted-room capability negotiation, room listing, room snapshots, member roster and event-log reads over the Gateway WebSocket. Every RPC carries the active profile explicitly, matching the Android hosted-room source.
- The view now listens for `groups.changed`, deduplicates broadcast IDs (bounded to 64), refreshes only the selected room when room IDs are supplied, and uses Android's adaptive 2-second/15-second polling backstop while the page is visible.
- Sending messages, idempotent pending-send recovery, stopping, retrying, resolving approvals and editing room context are intentionally unavailable until their controller state machine and exact confirmation flows are ported.


## Bot roster

- The web Bots view reuses the profile REST API for profile listing/create/delete and uses the Gateway `profiles.configure` RPC for the `hermes-bots` UI metadata and optional Soul write.
- Avatar shape/color, title and description are editable. Group create/disband updates each selected bot's `hermes-bots` metadata and the default profile's `hermes-bots-groups` snapshot, including deletion tombstones. The web view derives groups from both sources and filters tombstoned/deleted rooms.
- Local hidden-bot state uses browser localStorage, while Android stores it through its local AuthManager. This state is device-local on both platforms, but the storage mechanism differs.
