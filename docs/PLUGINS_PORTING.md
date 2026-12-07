# Plugins and memory-provider porting record

**Pinned source:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

## Implemented

### Installed plugins

- Profile-scoped plugin hub list with a five-minute stale-while-revalidate cache.
- Enabled/disabled filtering and search by name/description.
- Enable/disable with optimistic state and rollback.
- Sidebar visibility toggle for plugins that expose a dashboard manifest.
- Update for Git-managed plugins, including explicit capability-delta consent.
- Uninstall through the canonical gateway `plugins.manage` remove action, followed by a refreshed-list verification.
- Enable action for plugins not currently installed.
- Orphan dashboard-plugin list and detail inspection.
- Profile plugin provider selection for memory provider and context engine.

### Updates

- `plugins.manage` `update_all` sweep and result summary.
- `needs_review` results are not silently applied; the Review action enters the plugin's individual update/consent flow.
- Profile auto-update state read/write through `plugins.manage` `auto_update`.
- The auto-update switch stays hidden when the backend cannot provide the state.

### Catalog and installation

- Catalog list with name/description/maintainer/tool search and official/community tier filters.
- Catalog detail metadata and capability lists.
- Install from a repository URL/identifier with force and enable options.
- Catalog install/update using the catalog repository, catalog name and force flag.

### Plugin detail

- Metadata rows.
- Gateway `plugins.manage` list RPC for plugin settings schema and server diagnostics.
- Dynamic setting fields for string, number, boolean, enum, secret and JSON types.
- Secret values are never loaded into the form; only `has_value` and the environment variable name are displayed. A newly entered secret is written through `PUT /api/env`.
- Server diagnostic states and backend-provided explanatory sentences.

## REST contracts

| Method | Path | Request |
|---|---|---|
| GET | `/api/dashboard/plugins/hub` | —; profile query injected by the HTTP profile-scope layer |
| GET | `/api/dashboard/plugins/catalog` | —; intentionally not profile-scoped by Android |
| POST | `/api/dashboard/agent-plugins/install` | `identifier`; non-default `force`, `enable`, `catalog_name`, `ref` only |
| POST | `/api/dashboard/agent-plugins/{name}/update` | `{ "accept_capabilities": false }` |
| POST | `/api/dashboard/agent-plugins/{name}/enable` | — |
| POST | `/api/dashboard/agent-plugins/{name}/disable` | — |
| GET | `/api/dashboard/plugins/rescan` | — |
| PUT | `/api/dashboard/plugin-providers` | `{ "memory_provider": "...", "context_engine": "..." }` |
| POST | `/api/dashboard/plugins/{name}/visibility` | `{ "hidden": true }`; profile query injected |
| PUT | `/api/env` | `{ "key": "ENV_NAME", "value": "..." }`; profile query injected |

The HTTP profile-scope layer mirrors Android's exact allowlist: the plugin hub, provider selection, visibility and environment routes receive a profile query. Catalog and `agent-plugins` install/update/enable/disable routes do not.

## Gateway RPC contracts

Method: `plugins.manage`

| Action | Params |
|---|---|
| `list` | `{ action: "list", profile }` |
| `settings` | `{ action: "settings", key, values, profile }` |
| `update_all` | `{ action: "update_all", profile }` |
| `auto_update` read | `{ action: "auto_update", profile }` |
| `auto_update` write | `{ action: "auto_update", enable, profile }` |
| `remove` | `{ action: "remove", name }`; gateway profile decorator supplies active profile |

## Upstream sources

- `ui/plugins/PluginsScreen.kt`
- `ui/plugins/PluginsViewModel.kt`
- `ui/plugins/components/CatalogPluginsView.kt`
- `ui/plugins/components/PluginDetailDialog.kt`
- `data/model/PluginInfo.kt`
- `data/ws/PluginManageModels.kt`
- `data/ws/PluginManageRepository.kt`
- `data/ws/PluginRemovalRepository.kt`
- `data/ws/contract/PluginsManageParams.kt`
- Plugin routes in `data/remote/HermesApiService.kt`
- `data/remote/ProfileScopeInterceptor.kt`

## Web sources

- `shared/src/types/plugins.ts`
- `client/src/services/plugins/pluginsService.ts`
- `client/src/features/plugins/PluginsView.vue`
- `client/src/services/gateway/gatewaySocket.ts`
- `client/src/services/http/profileScope.ts`
- `client/src/App.vue`

## Remaining differences

- The dedicated Android Memory Provider detail navigation target is not yet ported; provider selection itself is implemented.
- Android cache is keyed by complete `DataScope`; the web cache is scoped to the authenticated profile service instance and recreated on server/auth/profile changes.
- Compose sheets/dialogs are adapted to responsive Vue dialogs; no screenshot-based parity or accessibility audit has been completed.
- `rescanPlugins` is implemented in the service but is not exposed as a separate button because the inspected Plugins screen does not expose that ViewModel action.
- No live plugin install/update/remove, provider save, or gateway settings write was exercised against a connected Hermes backend.

## Verification boundary

Node tests cover plugin DTO normalization. Vitest covers dashboard REST routes, profile-scope behavior, install default omission, update consent payloads and all `plugins.manage` action parameters. CI is responsible for TypeScript, production build, Docker smoke test and the full suite.
