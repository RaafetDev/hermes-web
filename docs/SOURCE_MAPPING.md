# Source mapping

| Upstream source | Responsibility | Planned web destination | Notes |
|---|---|---|---|
| `ui/**` | Screens, ViewModels and presentation | `client/src/features/**` | Map each screen/view model pair individually |
| `data/model/**` | REST and domain data models | `shared/types/**`, `shared/schemas/**` | Preserve serialization names/nullability |
| `data/remote/HermesApiService.kt`, `KanbanApiService.kt` | 219 REST operation declarations | `client/src/services/http/**`, `client/src/features/kanban/**` | 183 + 36 exact method signatures indexed in `REST_API_REFERENCE.md` |
| `data/remote/ApiClient.kt` | HTTP client construction | `client/src/services/http/**` and optional Node adapter | Browser constraints decide final split |
| `data/remote/ServerEndpoint.kt` | URL parsing and endpoint derivation | `client/src/services/network/serverEndpoint.ts` | Implemented and unit-tested; shared extraction can follow |
| `data/remote/ServerTrust.kt`, certificate classes | TLS trust and client certificates | Node security bridge or documented browser limitation | Never silently downgrade TLS |
| `data/ws/**` | Gateway transport, RPC, events and typed contracts | `client/src/services/gateway/**`, `shared/src/gateway/**`, `shared/src/schemas/**` | Keep REST and RPC distinct; reconnect/replay and feature event reducers pending |
| `data/local/**` | Local persistence/cache/drafts | Browser storage adapters | Review SQLCipher and encryption assumptions |
| `data/tunnel/**` | SSH tunnel support | Optional Node tunnel service | Requires explicit secure design |
| `theme/**` | Theme tokens and presets | `client/src/themes/**` | Exact values extracted from source |
| `notification/**` | Background lifecycle and alerts | Web Push/service worker/server | Browser lifecycle is not Android foreground service |
| `assistant/**` | Voice assistant integration | Browser speech APIs where available | No parity claim without browser test |
| `share/**` | Android share intents | Web Share API and upload UI | Feature detection required |
| `shortcuts/**`, `tile/**` | Launcher shortcuts and Quick Settings | PWA shortcuts where supported; tile blocked | Android-only behavior must be documented |

This is a mapping plan, not proof that any row has been implemented.


## Initial client implementation

| Web file | Upstream source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/network/serverEndpoint.ts` | `data/remote/ServerEndpoint.kt` | Canonical HTTP(S) URL validation, path-prefix preservation, cleartext warning, WebSocket URL derivation and query redaction | Unit tests |
| `client/src/services/http/httpClient.ts` | `data/remote/ApiClient.kt`, `ServerHeaders.kt` | Bearer-vs-cookie auth mode, credentials inclusion, raw error-body preservation, reserved custom-header rejection, no generic retry | Unit tests |
| `shared/src/gateway/methods.ts` | `data/ws/WsMethods.kt` | Exact 102 mobile RPC method constants | Source extraction; compile-time method union |
| `shared/src/gateway/jsonRpc.ts` | `data/ws/JsonRpcModels.kt`, `EventParser.kt` | JSON-RPC request shape and incoming response/server-request/notification classification | Unit tests |

These modules now provide basic dashboard authentication and a one-shot WebSocket JSON-RPC connection. They do not yet constitute the complete REST feature layer, reconnect/replay lifecycle, event reducer, server-request handlers or working chat screen.

| `client/src/features/auth/authService.ts` | `ui/authlogin/GatewayAuth.kt`, `AuthProviders.kt`, `AuthLoginViewModel.kt`, `data/remote/NativeLogin.kt` | Status/provider probe, token extraction, token validation, password login and WS-ticket minting | Unit tests; browser PKCE intentionally blocked |
| `client/src/App.vue` | `ui/authlogin/*`, `theme/*` | Dashboard endpoint/auth-mode form and theme settings | CI typecheck/build; browser integration test pending |

| `client/src/services/gateway/gatewaySocket.ts` | `data/ws/WsTransport.kt`, `HermesWsClient.kt`, `EventParser.kt` | Direct browser WebSocket, JSON-RPC correlation, 120-second RPC timeout and gateway.ready identity hello | Unit tests; reconnect/replay intentionally pending |

| `shared/src/schemas/gateway.openrpc.json` | `app/src/test/resources/gateway-contract/openrpc.json` | Exact pinned OpenRPC 1.3.2 gateway contract (265 methods, 926 schemas) | Vendored; contract count check |
| `docs/REST_API_REFERENCE.md` | `HermesApiService.kt`, `KanbanApiService.kt` | 219 REST method annotations and Kotlin signatures with upstream line links | Extracted index; request DTO behavior review remains |

| `ui/sessions/SessionsViewModel.kt`, `SessionsScreen.kt`, paging and branch helpers | Session history, search, paging and lineage behavior | `client/src/features/sessions/SessionHistoryView.vue`, `shared/src/types/sessionBranchTree.ts` | Partial source review; list/search/transcript foundations implemented; advanced live/project/grouping/undo behaviors pending |
| `data/model/SessionListResponse.kt`, `SessionMessagesResponse.kt`, session DTOs | Session list/message/timeline/search and mutation wire models | `shared/src/types/sessions.ts`, `shared/src/types/serialization.ts` | Typed wire models and serializer helpers implemented; remaining model files not yet reviewed |
| `data/session/SessionMutationFence.kt` | Snapshot revision/generation fence | `client/src/services/sessions/sessionService.ts` | Revision required; generation optional; writes fail closed if revision is missing |


## Cron jobs module mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/cron/CronJobsScreen.kt` | `client/src/features/cron/CronJobsView.vue` | IMPLEMENTATION_IN_PROGRESS | List, empty/loading/error states, status badges, details, editor and server-backed actions; component visual regression pending |
| `ui/cron/CronJobsViewModel.kt` | `client/src/features/cron/CronJobsView.vue`, `client/src/features/cron/CronJobEditor.vue`, `client/src/services/cron/cronService.ts` | PARTIAL | Load, CRUD, pause/resume, trigger, stop/cancel, blueprint workflow and monitor rollback; profile-scope SWR/event refresh and background notifications remain |
| `ui/cron/CronJobDisplayState.kt` | `shared/src/types/cron.ts` | IMPLEMENTED; unit-tested | Exact active/completed/error mapping and unknown-state fallback to paused |
| `data/model/CronJob.kt`, `CronJobRequests.kt`, `CronBlueprint.kt` | `shared/src/types/cron.ts` | IMPLEMENTED; contract tests | DTO fields and request envelopes mapped from kotlinx.serialization source |
| `data/remote/HermesApiService.kt` cron declarations | `client/src/services/cron/cronService.ts` | IMPLEMENTED; endpoint tests | Exact REST paths, verbs, profile query and JSON request envelope |


## Cron editor and schedule formatter mapping

| Upstream source | Web equivalent | Port status | Evidence / remaining |
|---|---|---|---|
| `ui/cron/CronJobsScreen.kt` (`CronJobEditorDialog`, `BlueprintSlotField`, `DeliverField`, `MonitorModeSection`) | `client/src/features/cron/CronJobEditor.vue` | IMPLEMENTATION_IN_PROGRESS | Create/edit form, blueprint slots, delivery targets, no-agent/monitor mutual exclusion, run continuity, validation and save rollback; component-level UI tests and visual comparison pending |
| `ui/cron/CronJobsViewModel.kt` (`saveEditor`, `createNewJobWithMonitor`, `mapCronSaveError`) | `client/src/features/cron/CronJobEditor.vue`, `client/src/services/cron/cronService.ts` | PARTIAL | Source payload shape and monitor follow-up update/rollback ported; profile scope/cache and event invalidation pending |
| `util/CronExpressionFormatter.kt` | `client/src/features/cron/cronExpression.ts` | IMPLEMENTED; unit-tested | Parser and human-readable output behavior ported; source test cases copied into `cronExpression.test.ts` |


## Webhooks module mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/webhooks/WebhooksScreen.kt` | `client/src/features/webhooks/WebhooksView.vue` | IMPLEMENTATION_IN_PROGRESS | Global status, search, subscription cards, detail, create and delete dialogs, per-subscription toggle; visual regression pending |
| `ui/webhooks/WebhooksViewModel.kt` | `client/src/features/webhooks/WebhooksView.vue` | PARTIAL | Profile-fenced global toggle, cache partition by profile, create/toggle/delete and reload; profile context currently defaults to Android's `default` because web profile picker is not ported |
| `data/model/Webhook.kt`, `MessagingPlatform.kt` | `shared/src/types/webhooks.ts` | IMPLEMENTED; type and request contract tests | Subscription DTO, create/delete/toggle DTOs and profile-aware platform update response |
| `data/remote/HermesApiService.kt` webhook declarations | `client/src/services/webhooks/webhookService.ts` | IMPLEMENTED; endpoint tests | Exact GET/POST/PUT/DELETE paths and request payloads; global toggle deliberately uses configurePlatform rather than legacy enable endpoint |


## Profiles and profile-scope mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/profiles/ProfilesScreen.kt`, `ProfilesViewModel.kt` | `client/src/features/profiles/ProfilesView.vue` | IMPLEMENTATION_IN_PROGRESS | Profile list, create/clone, rename/delete, description/model/soul edit, auto-description and setup command; five-step builder, profile locks and remote bot metadata editor pending |
| `data/model/Profile.kt` | `shared/src/types/profiles.ts` | IMPLEMENTED; helper tests | Profile DTOs, Hermes bot metadata, effective title/description, hidden state and exact name validation |
| `data/session/ProfileSwitchCoordinator.kt`, `data/local/AuthManager.kt` | `client/src/App.vue` | PARTIAL | Active profile stored locally and switch re-dials the gateway; connection DataScope generation fencing and cross-view refresh orchestration pending |
| `data/remote/ProfileScopeInterceptor.kt` | `client/src/services/http/profileScope.ts`, `client/src/services/http/httpClient.ts` | IMPLEMENTED; allowlist tests | Exact REST prefixes/exact paths and explicit query override behavior ported |
| `data/ws/WsProfileParams.kt`, `data/ws/WsMethods.kt` | `shared/src/gateway/profileScope.ts`, `client/src/services/gateway/gatewaySocket.ts` | IMPLEMENTED; method allowlist tests | Exact profile-scoped RPC allowlist; only allowlisted methods receive active profile, explicit profile wins |
| `data/remote/HermesApiService.kt` profile methods | `client/src/services/profiles/profileService.ts` | IMPLEMENTED; endpoint tests | Profile CRUD basics, soul/model/description updates, auto-description and setup command |


## Analytics module mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/analytics/AnalyticsScreen.kt`, `AnalyticsViewModel.kt` | `client/src/features/analytics/AnalyticsView.vue` | IMPLEMENTATION_IN_PROGRESS | Overview, Models, Skills and Tools tabs; 7/30/90-day selection, per-section stale cache and independent refresh; Android visual regression pending |
| `data/model/AnalyticsResponses.kt` | `shared/src/types/analytics.ts` | IMPLEMENTED; typed DTOs | Usage, daily, model, auxiliary, skills, tools and detailed model capability response schemas |
| `data/model/AnalyticsSummary.kt` | `shared/src/types/analytics.ts` | IMPLEMENTED; source-parity tests | Distinct valid active days, calendar gap fill bounded to 365 days, positive-only estimated/actual cost, input/output-only token total |
| `data/remote/HermesApiService.kt` analytics methods | `client/src/services/analytics/analyticsService.ts` | IMPLEMENTED; endpoint tests | GET usage and model analytics with selected days; active profile query injected by the exact REST scope allowlist |


## Achievements module mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/achievements/AchievementsScreen.kt`, `AchievementsViewModel.kt` | `client/src/features/achievements/AchievementsView.vue` | IMPLEMENTATION_IN_PROGRESS | Stats, filters, search, recent unlocks, rescan/reset, scan polling and expandable criteria; Android visual regression pending |
| `ui/achievements/AchievementIcon.kt` | `shared/src/types/achievements.ts` | IMPLEMENTED; mapping tests | Exact mobile Lucide-name-to-emoji mapping is retained because Android itself renders these achievement icons as emoji |
| `data/model/Achievement.kt` | `shared/src/types/achievements.ts` | IMPLEMENTED; normalization tests | Achievements, recent unlocks, scan metadata and Kotlin default values |
| Achievement methods in `data/remote/HermesApiService.kt` | `client/src/services/achievements/achievementsService.ts` | IMPLEMENTED; endpoint tests | Plugin achievements, scan status, rescan, reset-state and recent-unlocks endpoints |


## Logs module mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/logs/LogsScreen.kt`, `LogsViewModel.kt` | `client/src/features/logs/LogsView.vue` | IMPLEMENTATION_IN_PROGRESS | Desktop-mirror filters, local search, 5-second visible-page polling, per-filter SWR cache, pause/resume auto-scroll, jump-to-bottom and share/export; Android visual parity pending |
| `data/model/LogResponse.kt` | `shared/src/types/logs.ts` | IMPLEMENTED; fallback tests | Supports `lines` and legacy `logs` response fields with Kotlin null fallback semantics |
| `getLogs` in `data/remote/HermesApiService.kt` | `client/src/services/logs/logsService.ts` | IMPLEMENTED; endpoint tests | GET `/api/logs` with file/lines/level/component and profile query injected by the REST allowlist |


## Pairing module mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/pairing/PairingScreen.kt`, `PairingViewModel.kt` | `client/src/features/pairing/PairingView.vue` | IMPLEMENTATION_IN_PROGRESS | Pending/approved sections, approve/revoke/clear actions, action state and gateway change-event refresh; Android visual comparison pending |
| `data/model/Pairing.kt` | `shared/src/types/pairing.ts` | IMPLEMENTED; normalization tests | Pairing request/response DTOs, stable item keys and age formatting |
| `ChangeEvents.PAIRING` and pairing methods in `data/remote/HermesApiService.kt` | `client/src/services/pairing/pairingService.ts`, `client/src/App.vue` | IMPLEMENTED; endpoint/event tests | GET pairing, POST approve/revoke/clear-pending; `pairing.changed` silently refreshes the screen |

## Environment keys module mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/keys/KeysScreen.kt` | `client/src/features/keys/KeysView.vue` | IMPLEMENTATION_IN_PROGRESS | Categorized key cards, search/category filters, reveal/hide/copy, add/edit/delete dialogs and restart-required banner; visual comparison pending |
| `ui/keys/KeysViewModel.kt` | `client/src/features/keys/KeysView.vue`, `client/src/services/keys/keysService.ts` | PARTIAL | SWR snapshot, category order, mutations and restart flow ported; full Android DataScope fencing pending |
| `data/model/EnvVarConfig.kt` | `shared/src/types/envVars.ts` | IMPLEMENTED; normalization tests | is_set, redacted_value, description, url, category and is_password wire fields |
| Environment-key methods in `data/remote/HermesApiService.kt` | `client/src/services/keys/keysService.ts` | IMPLEMENTED; endpoint tests | GET/PUT/DELETE `/api/env`, POST `/api/env/reveal`, POST `/api/gateway/restart`; active profile is injected only by the upstream route allowlist |
## Billing and subscription module mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/billing/BillingScreen.kt` | `client/src/features/billing/BillingView.vue` | IMPLEMENTATION_IN_PROGRESS | Current plan, logged-out/free state, paid-plan cancellation, plan/top-up usage bars and unknown-method state; visual regression pending |
| `ui/billing/BillingViewModel.kt` | `client/src/features/billing/BillingView.vue`, `client/src/services/billing/billingService.ts` | PARTIAL | Concurrent state/usage loading and cancellation workflow; preview/resume/upgrade RPC methods available but not shown by the pinned screen UI |
| `ui/billing/BillingPlanFormat.kt` | `shared/src/types/billing.ts` | IMPLEMENTED; helper tests | Opaque tier ID paid-plan detection, catalog price fallback and localized ISO cycle-end date |
| `data/model/BillingModels.kt` | `shared/src/types/billing.ts` | IMPLEMENTED; DTO normalization tests | Subscription state, current plan, tiers, usage bars and mutation result shapes |
| `data/ws/BillingRepository.kt`, `data/ws/contract/BillingVault.kt`, `data/ws/WsMethods.kt` | `client/src/services/billing/billingService.ts`, `shared/src/gateway/methods.ts` | IMPLEMENTED; RPC contract tests | Exact `subscription.state`, `usage.bars`, `subscription.preview`, `subscription.change`, `subscription.resume`, `subscription.upgrade`; legacy `credits.view` is excluded |
## OAuth providers module mapping

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/providers/ProvidersScreen.kt` | `client/src/features/providers/ProvidersView.vue` | IMPLEMENTATION_IN_PROGRESS | Connected/not-connected/external provider cards, PKCE dialog, device-code dialog, CLI instructions and disconnect; visual regression pending |
| `ui/providers/ProvidersViewModel.kt` | `client/src/features/providers/ProvidersView.vue`, `client/src/services/providers/providersService.ts` | PARTIAL | SWR catalog, flow phase state, PKCE submit, device polling, cancellation and success refresh |
| `data/model/OAuthProvider.kt` | `shared/src/types/oauthProviders.ts` | IMPLEMENTED; normalization tests | Includes lenient number/string timestamp decoding and defaults for missing status fields |
| OAuth endpoints in `data/remote/HermesApiService.kt` | `client/src/services/providers/providersService.ts` | IMPLEMENTED; REST contract tests | GET catalog; DELETE disconnect; POST start/submit; GET poll; DELETE session cancel; all routes profile-scoped by exact REST allowlist |

## System operations — read-only host and gateway slice

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/system/SystemScreen.kt` | `client/src/features/system/SystemView.vue` | IMPLEMENTATION_IN_PROGRESS | Incremental System screen: host/gateway, portal, curator, credential pool, migration preflight/start and shared action tracking. Remaining operations are called out in the porting record. |
| `ui/system/SystemViewModel.kt` (`loadAll`, `checkForUpdate`) | `client/src/services/system/systemService.ts`, `SystemView.vue` | PARTIAL | Parallel host/status/update reads; Android progressive hydration and action-generation fencing still need parity. |
| `ui/system/components/HostSection.kt` | `client/src/features/system/SystemView.vue` | PARTIAL | OS, architecture, hostname, Python/Hermes versions, CPU/memory/disk, uptime, load average and psutil warning. |
| `ui/system/components/GatewaySection.kt` | `client/src/features/system/SystemView.vue` | PARTIAL | Gateway liveness, version, sessions, PID, auth requirement, platforms and advisory pressure. Gateway start/stop/restart, migration preflight/trigger and shared action-status polling are implemented with exact upstream routes. |
| `data/model/SystemStatsResponse.kt` | `shared/src/types/system.ts` | IMPLEMENTED; normalized | Nullable host fields and nested memory/disk/process DTOs. |
| `data/model/StatusResponse.kt` | `shared/src/types/system.ts` | IMPLEMENTED; normalized | Nullable gateway/platform fields; unknown pressure strings remain unknown and are not treated as healthy. |
| `data/model/UpdateCheckResponse.kt` | `shared/src/types/system.ts` | IMPLEMENTED; normalized | Update availability and install metadata. |
| `data/remote/HermesApiService.kt` (`getSystemStats`, `getStatus`, `checkHermesUpdate`) | `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | Exact GET paths `api/system/stats`, `api/status`, and `api/hermes/update/check?force={boolean}`; the upstream profile allowlist scopes `/api/status` only; host stats and update checks remain unscoped. |

| `ui/system/components/PortalSection.kt`, `data/model/PortalResponse.kt` | `client/src/features/system/SystemView.vue`, `shared/src/types/system.ts` | IMPLEMENTED; normalized | Login status, provider, feature routing and safe HTTP(S) subscription link. |
| `ui/system/components/CuratorSection.kt`, `ui/system/SystemViewModel.kt` (`toggleCuratorPaused`) and `data/model/CuratorResponse.kt` | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | PARTIAL | Curator status, source-compatible fractional `min_idle_hours`, pause/resume and run-now with shared action-progress polling. |
| `data/remote/HermesApiService.kt` (`getPortal`, `getCurator`, `setCuratorPaused`) | `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | GET `api/portal`, GET `api/curator`, PUT `api/curator/paused` with `{paused}`; routes receive profile only via the existing source-derived allowlist. |

| `ui/system/SystemViewModel.kt` (`startGateway`, `stopGateway`, `restartGateway`) and `data/remote/HermesApiService.kt` | `client/src/services/system/systemService.ts`, `client/src/features/system/SystemView.vue` | IMPLEMENTED; REST contract tests | POST `api/gateway/start`, `api/gateway/stop`, `api/gateway/restart`; the existing REST allowlist supplies the active profile. |

| `ui/system/components/GatewaySection.kt` (`GatewayMigrationCard`), `ui/system/SystemViewModel.kt` (`loadMigrationPlan`, `startMigration`), `data/model/GatewayMigration.kt` | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | PARTIAL | Preflight plan, blockers/notices, profile names, confirmation, start response and shared async action polling with completion refresh. |
| `data/remote/HermesApiService.kt` (`getGatewayMigrationPlan`, `startGatewayMigration`) | `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | GET `api/gateway/migrate/plan` and POST `api/gateway/migrate`; 404/405 preflight is treated as unsupported capability only. |

| `ui/system/components/CredentialsSection.kt`, `CredentialEntryRow.kt`, `data/model/CredentialPoolResponse.kt`, `CredentialPoolAddRequest.kt` | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | IMPLEMENTED; REST contract tests | Provider/entry list, masked preview only, password input for new key, add and confirmed remove; no secret value is echoed back into the UI. |
| `data/remote/HermesApiService.kt` (`getCredentialPool`, `addCredentialPoolEntry`, `removeCredentialPoolEntry`) | `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | GET/POST `api/credentials/pool`; DELETE `api/credentials/pool/{provider}/{index}`; active profile is added by the existing allowlist. |

| `ui/system/SystemViewModel.kt` (`runCuratorNow`, `pollActionStatus`) and `ui/common/ActionProgressController.kt` | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts` | PARTIAL | Curator run-now and generic 1.5s action log polling with five consecutive failure limit, success/failure state and refresh on successful completion. Durable update receipt handling is still pending. |
| `data/model/ActionStatusResponse.kt`, `data/remote/HermesApiService.kt` (`getActionStatus`, `runCurator`) | `shared/src/types/system.ts`, `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | POST `api/curator/run`; GET `api/actions/{name}/status?lines=200`. Action-status polling is not profile-scoped in the upstream allowlist. |

| `ui/system/components/OperationsSection.kt`, `ui/system/SystemViewModel.kt` (`runDoctor`, `runSecurityAudit`, `runPromptSize`, `runDump`, `runConfigMigrate`, `runUpdateSkills`) | `client/src/features/system/SystemView.vue` | PARTIAL | Six source-backed diagnostics/maintenance actions are exposed and routed into the shared action tracker; backup/restore and debug-share workflows remain pending. |
| `data/model/DoctorResponse.kt`, `data/model/ActionResponse.kt`, operations/Skills Hub endpoints in `data/remote/HermesApiService.kt` | `shared/src/types/system.ts`, `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | POST `api/ops/doctor`, `api/ops/security-audit`, `api/ops/prompt-size`, `api/ops/dump`, `api/ops/config-migrate`, and `api/skills/hub/update`; all follow the upstream profile allowlist. |

| `ui/system/components/CheckpointsSection.kt`, `data/model/CheckpointsResponse.kt` | `client/src/features/system/SystemView.vue`, `shared/src/types/system.ts` | PARTIAL | Checkpoint summary and destructive prune confirmation; prune action uses shared async tracker. |
| `ui/system/components/ShellHooksSection.kt`, `ui/system/SystemViewModel.kt` (hook create/delete), `data/model/HookResponse.kt` | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | PARTIAL | Valid-event selector, create form, explicit approve/consent toggle, hook list and confirmed delete; event refresh/persistence verified by API contract tests. |
| `data/model/CheckpointsResponse.kt`, `data/model/HookResponse.kt`, operations routes in `data/remote/HermesApiService.kt` | `shared/src/types/system.ts`, `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | GET/prune checkpoints; GET/POST/DELETE shell hooks; DELETE uses a JSON body as required by Retrofit contract; routes are profile-scoped. |

| `ui/system/components/OperationsSection.kt` (debug-share controls), `ui/system/SystemViewModel.kt` (`runDebugShare`, redaction state), `data/model/DebugShareResponse.kt` | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | PARTIAL | Redaction preference, POST request, result URLs/failures and expiry are ported; external service behavior is not live-verified. |
| `data/remote/HermesApiService.kt` (`runDebugShare`) | `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | POST `api/ops/debug-share` with source-defined `{redact}` body and active profile. |

| `ui/system/components/OperationsSection.kt` (backup controls), `ui/system/SystemViewModel.kt` (`triggerBackup`, `downloadBackup`) and `data/model/ActionResponse.kt`, `BackupTriggerRequest` | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | PARTIAL | Empty JSON trigger body, archive path, 404 retry loop (36 × 5s) and streaming save picker where supported; Blob fallback is documented for browsers without streaming file writes. |
| `data/remote/HermesApiService.kt` (`triggerBackup`, `downloadBackup`) | `client/src/services/system/systemService.ts`, `client/src/services/http/httpClient.ts` | IMPLEMENTED; REST contract tests | POST `api/ops/backup` with `{}`; GET `api/ops/backup/download?archive=...`; raw authenticated response preserves the binary stream and profile scope. |

| `ui/system/SystemViewModel.kt` (`importArchive`), `data/remote/HermesApiService.kt` (`importUpload`) | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `client/src/services/http/httpClient.ts` | PARTIAL | Multipart `force=false` + `file` upload, 100 MiB upstream size ceiling and action polling; browser upload progress, abort/cancel and Android DataScope fencing remain pending. |

| `ui/system/SystemViewModel.kt` (`applyUpdate`, `onActionFinished`, `fetchUpdateReceiptLines`), `ui/system/UpdateReceiptFormatting.kt`, `data/model/UpdateReceiptResponse.kt` | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | PARTIAL | Confirmed update trigger, shared action log polling, durable receipt fetch and source-equivalent summary lines; Android visual regression pending. |
| `data/remote/HermesApiService.kt` (`updateHermes`, `getUpdateReceipt`) | `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | POST `api/hermes/update`; GET `api/hermes/update/receipt`; no profile query is added by the upstream allowlist. |

| `ui/system/SystemViewModel.kt` (`applyUpdate`, `onActionFinished`, `fetchUpdateReceiptLines`), `ui/system/UpdateReceiptFormatting.kt`, `data/model/UpdateReceiptResponse.kt` | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | PARTIAL | Confirmed update trigger, shared action log polling, durable receipt fetch and source-equivalent summary lines; Android visual regression pending. |
| `data/remote/HermesApiService.kt` (`updateHermes`, `getUpdateReceipt`) | `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests | POST `api/hermes/update`; GET `api/hermes/update/receipt`; no profile query is added by the upstream allowlist. |

## Local models

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/localmodels/LocalModelsScreen.kt`, `ui/localmodels/LocalModelsViewModel.kt` | `client/src/features/localmodels/LocalModelsView.vue` | PARTIAL | Engine, hardware, staged models, active/recent jobs, pause/resume, 3-second visible-page polling and 404 unsupported-state handling. |
| `data/model/LocalModels.kt` | `shared/src/types/localModels.ts` | IMPLEMENTED; normalized | Preserves camelCase wire fields, nullable hardware/job values and Android's running/paused active-job classification. |
| `data/remote/HermesApiService.kt` (`getLocalModelsStatus`, `getLocalModelsHardware`, `getLocalModelJobs`, `pauseLocalModelDownload`, `resumeLocalModelDownload`) | `client/src/services/localmodels/localModelsService.ts` | IMPLEMENTED; REST contract tests | GET status/hardware/jobs; POST pause/resume with JSON `{jobId}`; routes are gateway-global and not profile-scoped. |

## Model catalog and assignments

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/model/ModelScreen.kt`, `ui/model/ModelViewModel.kt` | `client/src/features/models/ModelsView.vue` | PARTIAL | Main model, profile model, auxiliary tasks, pinned models, provider cards/search, usage/capabilities, expensive-model confirmation and MOA JSON editor. |
| `data/ws/ModelOptionsRepository.kt`, `data/ws/ModelCatalogStore.kt`, `data/ws/contract/ModelOptionsParams.kt` | `client/src/services/models/modelsService.ts` | PARTIAL | Profile-scoped `model.options` WebSocket RPC, REST fallback, 60-second in-memory cache and request deduplication; cache is service-local rather than shared across all screens. |
| `data/model/ModelOption.kt`, `ModelInfoResponse.kt`, `ModelAssignment.kt` | `shared/src/types/models.ts` | IMPLEMENTED; normalization tests | Provider catalog, capability map, usage/limits, model-info enrichment, auxiliary assignments, MOA config and expensive-model confirmation DTOs. |
| Model endpoints in `data/remote/HermesApiService.kt` | `client/src/services/models/modelsService.ts`, `client/src/services/profiles/profileService.ts` | IMPLEMENTED; REST/RPC contract tests | GET options/info/auxiliary/MOA; POST model assignment; PUT MOA; profile default model uses existing profile service PUT route. |
| `data/model/PinnedModel.kt`, `AuthManager.getPinnedModels/savePinnedModels` | `client/src/features/models/ModelsView.vue` | PARTIAL | Max 15 pins; localStorage namespace includes dashboard URL and active profile rather than Android encrypted preferences. |

## Skills and Skills Hub

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/skills/SkillsScreen.kt`, `SkillsViewModel.kt`, `components/InstalledSkillsView.kt`, `SkillCard.kt`, `SkillDetailDialog.kt`, `SkillEditorDialog.kt` | `client/src/features/skills/SkillsView.vue` | PARTIAL | Installed list, filters, optimistic enable/disable, lock against agent edits, editor with discard confirmation and Hub uninstall. |
| `ui/skills/components/HubBrowseView.kt`, `HubSkillCard.kt`, `SkillScanViews.kt`, `ui/skills/SkillScanPresentation.kt` | `client/src/features/skills/SkillsView.vue` | PARTIAL | Sources/featured/search, full preview, security scan verdict/policy/severity/finding presentation and install. |
| `data/model/Skill.kt`, `SkillHub*Response.kt`, `SkillScanResponse.kt`, `LockSkillRequest.kt`, `ToggleSkillRequest.kt`, `SaveSkillContentRequest.kt` | `shared/src/types/skills.ts` | IMPLEMENTED; normalization tests | Installed skill, Hub, preview, scan, content and lock DTOs. |
| Skills methods in `data/remote/HermesApiService.kt` | `client/src/services/skills/skillsService.ts` | IMPLEMENTED; REST contract tests | Profile-scoped GET/POST/PUT routes, lock request carries explicit profile, Hub update sends empty JSON object. |
| `data/local/SwrCache.kt` and skills cache use | `client/src/services/skills/skillsService.ts`, `SkillsView.vue` | PARTIAL | Five-minute service-local cache with stale display + background revalidation; component generation guards replace coroutine cancellation. |

## Plugins and memory providers

| Upstream source | Web equivalent | Port status | Notes |
|---|---|---|---|
| `ui/plugins/PluginsScreen.kt`, `PluginsViewModel.kt` | `client/src/features/plugins/PluginsView.vue` | PARTIAL | Installed/catalog tabs, lifecycle actions, consent/update-all flows, auto-update, provider selection and orphan dashboard plugins. |
| `ui/plugins/components/CatalogPluginsView.kt`, `PluginDetailDialog.kt` | `client/src/features/plugins/PluginsView.vue` | PARTIAL | Catalog filters/cards/details, gateway plugin settings, secret env writes and server diagnostics. |
| `data/model/PluginInfo.kt`, `data/ws/PluginManageModels.kt` | `shared/src/types/plugins.ts` | IMPLEMENTED; Node tests | Plugin catalog, install/update results, settings schema, server states, update-all, auto-update and removal DTOs. |
| `data/ws/PluginManageRepository.kt`, `PluginRemovalRepository.kt`, `data/ws/contract/PluginsManageParams.kt` | `client/src/services/plugins/pluginsService.ts` | IMPLEMENTED; RPC contract tests | `plugins.manage` actions list/settings/update_all/auto_update/remove with explicit active profile where Android supplies it. |
| Plugin routes in `data/remote/HermesApiService.kt` | `client/src/services/plugins/pluginsService.ts` | IMPLEMENTED; REST contract tests | Dashboard plugin hub/catalog, agent plugin install/update/enable/disable, visibility, provider selection and environment variable writes. |
