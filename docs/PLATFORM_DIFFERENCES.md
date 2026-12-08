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

- The web port supports hosted-room capability negotiation, room listing, snapshots, member roster and event-log reads over Gateway WebSocket. Every RPC carries the active profile explicitly.
- The view listens for `groups.changed`, deduplicates broadcast IDs (bounded to 64), refreshes only the selected room when room IDs are supplied, and uses the adaptive 2-second/15-second polling backstop while visible.
- Sending uses a client UUID hashed to the Android `user:<sha256>` wire event ID. Unconfirmed sends are retained only in the current page scope and are never retransmitted automatically; the user can explicitly retry the exact event ID/payload or discard the local pending copy. Selecting another room is blocked while a send or context save is uncertain.
- Stop, exact pending-task retry, `once`/`deny` approval, and context save use the Android `groups.*` RPC contracts. Context retries reuse the same event ID and payload, and the browser validates the returned `room.context_set` receipt identity before accepting the save.
- Pending operation state is cleared when the authenticated service/profile owner changes. This is in-memory UI state like the Android controller, not durable across a full page reload.


## Bot roster

- The web Bots view reuses the profile REST API for profile listing/create/delete and uses the Gateway `profiles.configure` RPC for the `hermes-bots` UI metadata and optional Soul write.
- Avatar shape/color, title and description are editable. Group create/disband updates each selected bot's `hermes-bots` metadata and the default profile's `hermes-bots-groups` snapshot, including deletion tombstones. The web view derives groups from both sources and filters tombstoned/deleted rooms.
- Local hidden-bot state uses browser localStorage, while Android stores it through its local AuthManager. This state is device-local on both platforms, but the storage mechanism differs.


## Chat slash commands

- `/undo` is routed to the dedicated `command.dispatch` RPC with `name=undo`, the argument tail, and the active runtime session ID. It is not sent through `slash.exec` or submitted as prompt text.
- Multi-turn undo asks for explicit browser confirmation before the server mutation. After the response, the client refreshes the authoritative transcript and session list.
- `/fork` and `/branch` use `session.branch_whole`; only JSON-RPC `-32601` triggers the legacy `session.branch` fallback. The client keeps `session_id` (runtime) separate from `stored_session_id` (REST transcript key) and switches to the new branch.
- Dedicated `/model`, `/reasoning`, `/update`, `/btw`, and `/compress` handlers remain unported and are still blocked from generic slash dispatch.


## Chat reasoning command

- `/reasoning` without arguments calls `config.get` for the active runtime session and displays the current value and display mode.
- Scope flags `--global`/`-g`/`global` and `--session`/`-s`/`session` are parsed in any order, matching Android.
- Effort values use the session scope by default. The browser checks current model capabilities and rejects only explicit negatives: unsupported reasoning or a model that cannot disable reasoning. Global effort changes bypass current-model capability checks, matching Android.
- Display controls and future backend values are sent to `config.set` for canonical server validation. The browser does not maintain a client-side allowlist for display values.
- The web port awaits the Gateway config response and displays the acknowledged value. Android's dedicated model-switch delegate pending state and context-usage refresh are not yet mirrored.
