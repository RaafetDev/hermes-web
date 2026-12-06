# Feature parity matrix

**Baseline:** Hermes Mobile 4.5.1, commit `d6ebc909c5fd7f76fe6224970bf4ac0415594e36`.

Statuses: `NOT_ANALYZED`, `ANALYZED`, `IMPLEMENTATION_IN_PROGRESS`, `IMPLEMENTED`, `TESTED`, `VERIFIED`, `BLOCKED`.

No feature is marked implemented or verified in this initial commit. A screen existing is not sufficient evidence of functional parity.

| Feature area | Upstream source anchors | Web target | Status | Verification required |
|---|---|---|---|---|
| Authentication and connection | `ui/authlogin/*`, `ui/connect/*`, `data/remote/*` | `client/src/features/auth/` and `client/src/services/network/` | IMPLEMENTATION_IN_PROGRESS | Auth flows, cookies/tokens, custom headers, TLS limits, errors |
| Profiles and profile lock | `ui/profiles/*`, `profilelock/*`, `data/config/*` | `client/src/features/profiles/` | ANALYZED | Profile switching, scoping, lock enforcement |
| Chat and streaming | `ui/chat/*`, `data/ws/*`, `data/local/ChatMessage*` | `client/src/features/chat/` and `client/src/services/gateway/` | IMPLEMENTATION_IN_PROGRESS | Stream ordering, tool events, cancellation, recovery, attachments |
| Session history and search | `ui/sessions/*`, `data/session/*`, `data/model/Session*` | `client/src/features/sessions/` | ANALYZED | Pagination, search, mutations, archive/pin/read, live status |
| Models and providers | `ui/model/*`, `ui/providers/*`, `ui/localmodels/*` | `client/src/features/models/` | ANALYZED | Options, assignments, provider usage and local-model actions |
| Cron jobs | `ui/cron/*`, `notification/Cron*` | `client/src/features/cron/` | ANALYZED | CRUD, pause/resume, trigger/cancel, result semantics |
| Skills | `ui/skills/*`, `data/model/Skill*` | `client/src/features/skills/` | ANALYZED | Search, preview, install, uninstall, lock, toggle, editor |
| Plugins and memory providers | `ui/plugins/*`, `data/ws/PluginManage*` | `client/src/features/plugins/` | ANALYZED | Catalog, details, lifecycle and memory-provider configuration |
| Toolsets | `ui/toolsets/*` | `client/src/features/toolsets/` | ANALYZED | List, detail, configuration and mutations |
| Logs and system operations | `ui/logs/*`, `ui/system/*` | `client/src/features/system/` | ANALYZED | Live logs, action state, process and host operations |
| Environment keys | `ui/keys/*` | `client/src/features/keys/` | ANALYZED | Secret masking/reveal, updates and deletion |
| Webhooks | `ui/webhooks/*` | `client/src/features/webhooks/` | ANALYZED | CRUD and test delivery |
| MCP servers | `ui/mcp/*` | `client/src/features/mcp/` | ANALYZED | Add/import, catalog, test, OAuth, enable/disable |
| Messaging channels and connectors | `ui/channels/*`, `ui/connectors/*` | `client/src/features/integrations/` | ANALYZED | Platform config, tests, account connectors and OAuth |
| Kanban and tasks | `ui/kanban/*`, `data/repository/Kanban*` | `client/src/features/kanban/` | ANALYZED | Board/task CRUD, ordering, transitions, import/export, sync |
| Projects and workspaces | `ui/projects/*`, `data/ws/Projects*` | `client/src/features/projects/` | ANALYZED | Folder mapping, project mutations and discovery |
| Group bots and hosted rooms | `ui/bots/*` | `client/src/features/bots/` | ANALYZED | Room lifecycle, chat, delivery and relay |
| Files | `ui/files/*`, `data/remote/GatewayFileClient.kt` | `client/src/features/files/` | ANALYZED | Browse/read/write/upload/download and path safety |
| Memory | `ui/memory/*`, `data/model/Memory*` | `client/src/features/memory/` | ANALYZED | Read/update/reset and provider-specific behavior |
| Analytics and achievements | `ui/analytics/*`, `ui/achievements/*` | `client/src/features/analytics/` | ANALYZED | Metrics, filters and achievement state |
| Billing | `ui/billing/*`, `data/ws/BillingRepository.kt` | `client/src/features/billing/` | ANALYZED | Scope/step-up, charges, status and provider limitations |
| Settings and appearance | `ui/settings/*`, `theme/*` | `client/src/features/settings/` | ANALYZED | Persistent preferences, all seven presets, mode fallback |
| Vault and credentials | `data/ws/VaultRepository.kt`, settings vault UI | `client/src/features/vault/` | ANALYZED | Unlock/lock, source selection and secure secret handling |
| App lock | `applock/*` | Browser session lock design | BLOCKED | Browser threat model and secure server enforcement |
| Notifications/background connection | `notification/*` | Web Push + foreground-tab connection | BLOCKED | Browser support, permissions, service worker and server push |
| Voice assistant and voice input | `assistant/*`, chat voice UI | Web Speech / media capture | BLOCKED | Browser capability and privacy differences |
| Android share target and launcher shortcuts | `share/*`, `shortcuts/*` | Web Share API / PWA shortcuts | BLOCKED | Browser and installability support |
| Android Quick Settings tile | `tile/*` | No direct equivalent | BLOCKED | Document platform limitation |

## Verification policy

For each row, add exact upstream source paths, concrete web implementation paths, tests and platform differences. Progress the status only when evidence exists:
- `IMPLEMENTED`: all scoped behavior has a real implementation, not just visible controls.
- `TESTED`: relevant automated tests pass.
- `VERIFIED`: protocol and behavior are checked against the upstream contract or a real compatible Hermes dashboard, with manual evidence recorded.
