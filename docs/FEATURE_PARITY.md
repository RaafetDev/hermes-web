# Feature parity matrix

**Baseline:** Hermes Mobile 4.5.1, commit `d6ebc909c5fd7f76fe6224970bf4ac0415594e36`.

Statuses: `NOT_ANALYZED`, `ANALYZED`, `IMPLEMENTATION_IN_PROGRESS`, `IMPLEMENTED`, `TESTED`, `VERIFIED`, `BLOCKED`.

No feature is yet marked IMPLEMENTED, TESTED or VERIFIED at the feature level. Individual transport and theme modules have unit tests, but that is not full feature parity. A screen existing is not sufficient evidence of functional parity.

| Feature area | Upstream source anchors | Web target | Status | Verification required |
|---|---|---|---|---|
| Authentication and connection | `ui/authlogin/*`, `ui/connect/*`, `data/remote/*` | `client/src/features/auth/` and `client/src/services/network/` | IMPLEMENTATION_IN_PROGRESS | Auth flows, cookies/tokens, custom headers, TLS limits, errors |
| Profiles and profile lock | `ui/profiles/ProfilesScreen.kt`, `ui/profiles/ProfilesViewModel.kt`, `data/model/Profile.kt`, `data/session/ProfileSwitchCoordinator.kt`, `data/remote/ProfileScopeInterceptor.kt`, `data/ws/WsProfileParams.kt`, `data/ws/WsMethods.kt` | `client/src/features/profiles/ProfilesView.vue`, `client/src/services/profiles/profileService.ts`, `client/src/services/http/profileScope.ts`, `shared/src/gateway/profileScope.ts`, `shared/src/types/profiles.ts`, `client/src/App.vue` | IMPLEMENTATION_IN_PROGRESS | Profile list, basic create/clone/rename/delete, description/model/soul edits, auto-description and setup command are ported; active profile is persisted locally and gateway re-dials. REST/RPC scope allowlists are ported. Five-step builder, MCP/Hub skills, profile lock enforcement, remote bot metadata, avatar/group management and full DataScope fencing remain pending |
| Chat and streaming | `ui/chat/*`, `data/ws/*`, `data/local/ChatMessage*` | `client/src/features/chat/` and `client/src/services/gateway/` | IMPLEMENTATION_IN_PROGRESS | Stream ordering, tool events, cancellation, recovery, attachments |
| Session history and search | `ui/sessions/*`, `data/session/*`, `data/model/Session*` | `client/src/features/sessions/`, `client/src/services/sessions/` | IMPLEMENTATION_IN_PROGRESS | List/search paging, archived filter, branch lineage, read-only transcript and revision-fenced pin/archive/delete implemented; project grouping, live status, bulk/prune/undo and profile scope pending |
| Models and providers | `ui/model/*`, `ui/providers/*`, `ui/localmodels/*` | `client/src/features/models/` | NOT_ANALYZED | Options, assignments, provider usage and local-model actions |
| Cron jobs | `ui/cron/CronJobsScreen.kt`, `ui/cron/CronJobsViewModel.kt`, `ui/cron/CronJobDisplayState.kt`, `data/model/CronJob.kt`, `data/model/CronJobRequests.kt`, `data/model/CronBlueprint.kt`, `data/remote/HermesApiService.kt` | `client/src/features/cron/CronJobsView.vue`, `client/src/services/cron/cronService.ts`, `shared/src/types/cron.ts` | IMPLEMENTATION_IN_PROGRESS | List, status classification, details, pause/resume/trigger/cancel/delete, create/edit form, blueprint selection/fields, grace validation, no-agent/monitor invariants and cron-expression descriptions are ported; profile-scope SWR cache, cron.changed refresh and Android background completion notifications remain pending |
| Skills | `ui/skills/*`, `data/model/Skill*` | `client/src/features/skills/` | NOT_ANALYZED | Search, preview, install, uninstall, lock, toggle, editor |
| Plugins and memory providers | `ui/plugins/*`, `data/ws/PluginManage*` | `client/src/features/plugins/` | NOT_ANALYZED | Catalog, details, lifecycle and memory-provider configuration |
| Toolsets | `ui/toolsets/*` | `client/src/features/toolsets/` | NOT_ANALYZED | List, detail, configuration and mutations |
| Logs | `ui/logs/LogsScreen.kt`, `LogsViewModel.kt`, `data/model/LogResponse.kt`, `getLogs` in `data/remote/HermesApiService.kt` | `client/src/features/logs/LogsView.vue`, `client/src/services/logs/logsService.ts`, `shared/src/types/logs.ts`, `client/src/services/http/profileScope.ts` | IMPLEMENTATION_IN_PROGRESS | File/level/component/line server filters, local search, 5-second visible-page polling, SWR cache per service/profile and filter, pause/resume auto-scroll, jump-to-bottom, clipboard/share export; Android visual parity pending |
| System operations | `ui/system/*` | `client/src/features/system/` | NOT_ANALYZED | Host status, diagnostics and process operations |
| Environment keys | `ui/keys/KeysScreen.kt`, `KeysViewModel.kt`, `data/model/EnvVarConfig.kt`, `data/remote/HermesApiService.kt` (`getEnvVars`, `updateEnvVar`, `revealEnvVar`, `deleteEnvVar`, `restartGateway`) | `client/src/features/keys/KeysView.vue`, `client/src/services/keys/keysService.ts`, `shared/src/types/envVars.ts` | IMPLEMENTATION_IN_PROGRESS | Profile-scoped GET/PUT/POST/DELETE `/api/env`, POST `/api/gateway/restart`, categorized search/filter, secret reveal/hide/copy, add/edit/delete and restart-required state; Android visual/RTL regression pending |
| Webhooks | `ui/webhooks/WebhooksScreen.kt`, `ui/webhooks/WebhooksViewModel.kt`, `data/model/Webhook.kt`, `data/model/MessagingPlatform.kt`, `data/remote/HermesApiService.kt` | `client/src/features/webhooks/WebhooksView.vue`, `client/src/services/webhooks/webhookService.ts`, `shared/src/types/webhooks.ts` | IMPLEMENTATION_IN_PROGRESS | List/search/details, global profile-aware toggle, create, per-subscription toggle and delete are ported with contract tests; event-driven refresh, exact Android component styling and UI regression tests remain pending |
| MCP servers | `ui/mcp/*` | `client/src/features/mcp/` | NOT_ANALYZED | Add/import, catalog, test, OAuth, enable/disable |
| Messaging channels and connectors | `ui/channels/*`, `ui/connectors/*` | `client/src/features/integrations/` | NOT_ANALYZED | Platform config, tests, account connectors and OAuth |
| Kanban and tasks | `ui/kanban/*`, `data/repository/Kanban*` | `client/src/features/kanban/` | NOT_ANALYZED | Board/task CRUD, ordering, transitions, import/export, sync |
| Projects and workspaces | `ui/projects/*`, `data/ws/Projects*` | `client/src/features/projects/` | NOT_ANALYZED | Folder mapping, project mutations and discovery |
| Group bots and hosted rooms | `ui/bots/*` | `client/src/features/bots/` | NOT_ANALYZED | Room lifecycle, chat, delivery and relay |
| Files | `ui/files/*`, `data/remote/GatewayFileClient.kt` | `client/src/features/files/` | NOT_ANALYZED | Browse/read/write/upload/download and path safety |
| Memory | `ui/memory/*`, `data/model/Memory*` | `client/src/features/memory/` | NOT_ANALYZED | Read/update/reset and provider-specific behavior |
| Analytics | `ui/analytics/AnalyticsScreen.kt`, `ui/analytics/AnalyticsViewModel.kt`, `data/model/AnalyticsResponses.kt`, `data/model/AnalyticsSummary.kt`, `data/remote/ProfileScopeInterceptor.kt` | `client/src/features/analytics/AnalyticsView.vue`, `client/src/services/analytics/analyticsService.ts`, `shared/src/types/analytics.ts`, `client/src/services/http/profileScope.ts` | IMPLEMENTATION_IN_PROGRESS | Usage overview, daily calendar/token/cost trends, detailed/fallback models, skills, tools, auxiliary usage, 7/30/90-day windows and independent section refresh are ported; Android layout parity and screenshot tests pending |
| Achievements | `ui/achievements/AchievementsScreen.kt`, `AchievementsViewModel.kt`, `AchievementIcon.kt`, `data/model/Achievement.kt`, achievement methods in `data/remote/HermesApiService.kt` | `client/src/features/achievements/AchievementsView.vue`, `client/src/services/achievements/achievementsService.ts`, `shared/src/types/achievements.ts` | IMPLEMENTATION_IN_PROGRESS | Stats, search, category/state filters, recent unlocks, emoji mapping, criteria/progress cards, rescan/reset, stale scan status and 3-second polling for up to 20 attempts; Android visual parity pending |
| Billing / subscription | `ui/billing/BillingScreen.kt`, `BillingViewModel.kt`, `BillingPlanFormat.kt`, `data/model/BillingModels.kt`, `data/ws/BillingRepository.kt`, `data/ws/contract/BillingVault.kt` | `client/src/features/billing/BillingView.vue`, `client/src/services/billing/billingService.ts`, `shared/src/types/billing.ts` | IMPLEMENTATION_IN_PROGRESS | `subscription.state`, `usage.bars`, `subscription.change` (cancel) plus exact preview/resume/upgrade RPC service contracts; Android visual comparison and gateway error/access-scope regression pending |
| Settings and appearance | `ui/settings/*`, `theme/*` | `client/src/features/settings/` and `client/src/themes/` | IMPLEMENTATION_IN_PROGRESS | Persistent preferences, all seven presets, mode fallback |
| Vault and credentials | `data/ws/VaultRepository.kt`, settings vault UI | `client/src/features/vault/` | NOT_ANALYZED | Unlock/lock, source selection and secure secret handling |
| App lock | `applock/*` | Browser session lock design | BLOCKED | Browser threat model and secure server enforcement |
| Notifications/background connection | `notification/*` | Web Push + foreground-tab connection | NOT_ANALYZED | Browser support, permissions, service worker and server push |
| Voice assistant and voice input | `assistant/*`, chat voice UI | Web Speech / media capture | NOT_ANALYZED | Browser capability and privacy differences |
| Android share target and launcher shortcuts | `share/*`, `shortcuts/*` | Web Share API / PWA shortcuts | NOT_ANALYZED | Browser and installability support |
| Android Quick Settings tile | `tile/*` | No direct equivalent | BLOCKED | Document platform limitation |

## Additional upstream UI packages

| Feature area | Upstream source anchors | Web target | Status | Verification required |
|---|---|---|---|---|
| Gateway connection settings | `ui/gateway/*` | `client/src/features/gateway/` | IMPLEMENTATION_IN_PROGRESS | Connection settings, profile association and reconnect policy |
| Pairing | `ui/pairing/PairingScreen.kt`, `PairingViewModel.kt`, `data/model/Pairing.kt`, `ChangeEvents.PAIRING`, pairing methods in `data/remote/HermesApiService.kt` | `client/src/features/pairing/PairingView.vue`, `client/src/services/pairing/pairingService.ts`, `shared/src/types/pairing.ts`, `client/src/App.vue` | IMPLEMENTATION_IN_PROGRESS | Pending/approved request management, approve/revoke/clear actions, profile-scoped REST and request bodies, SWR cache, action-generation fencing and live refresh on `pairing.changed`; Android visual parity pending |
| Landing / onboarding | `ui/landing/*` | `client/src/features/onboarding/` | NOT_ANALYZED | Initial route, first-run states and navigation |
| Configuration | `ui/config/*` | `client/src/features/settings/` | NOT_ANALYZED | Configuration models, validation and persistence |
| Shared UI components | `ui/common/*` | `client/src/components/` | PARTIAL | Component-by-component behavior and accessibility |

## Verification policy

For each row, add exact upstream source paths, concrete web implementation paths, tests and platform differences. Progress the status only when evidence exists:
- `IMPLEMENTED`: all scoped behavior has a real implementation, not just visible controls.
- `TESTED`: relevant automated tests pass.
- `VERIFIED`: protocol and behavior are checked against the upstream contract or a real compatible Hermes dashboard, with manual evidence recorded.
