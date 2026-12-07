# Upstream source inventory

**Baseline:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

The upstream recursive tree contains 1,540 files. Of these, 756 are Kotlin files under `app/src/main/java/com/m57/hermescontrol/`. This inventory records the major implementation boundaries discovered during the initial pass. The full recursive path list is in [UPSTREAM_FILE_INDEX.md](UPSTREAM_FILE_INDEX.md): 1,540 files, including all 756 Kotlin files under the app source subtree. Only 12 files are fully content-reviewed and 44 partially reviewed in this pass; all remaining files are explicitly marked NOT_ANALYZED. Package counts are not equivalent to file-by-file analysis.

## Application source areas

| Upstream area | Files | Responsibility | Target area | Status |
|---|---:|---|---|---|
| `ui/` | 439 | Compose screens, view models, screen components and presentation state | `client/src/features/` | NOT_ANALYZED at file level; 33 UI subpackages inventoried |
| `data/` | 230 | Configuration, persistence, models, HTTP, WebSocket, repositories, sessions, tunnels and updates | `shared/`, `server/src/`, `client/src/services/` | PARTIAL; selected networking/model files reviewed |
| `notification/` | 28 | Background connection, notification delivery, approvals and cron alerts | Browser notifications + server coordination where possible | NOT_ANALYZED; platform differences documented |
| `theme/` | 18 | Theme presets, Material color mapping, semantic status colors, typography, spacing, shapes and motion | `client/src/themes/` | PARTIAL; seven palette constructors extracted, supporting tokens partly reviewed |
| `applock/` | 8 | App lock lifecycle, policy and persistence | Web session lock/security design | BLOCKED pending threat-model mapping |
| `util/` | 7 | Formatting, bidi, locale and upload helpers | `shared/`, client utilities | NOT_ANALYZED at file level |
| `shortcuts/` | 6 | Android launcher shortcuts and navigation | Browser/PWA equivalents where available | NOT_ANALYZED; PWA mapping pending |
| `assistant/` | 4 | Android voice-assistant integration | Browser speech capabilities where available | NOT_ANALYZED; browser capability mapping pending |
| `profilelock/` | 3 | Profile lock behavior | Client/server security boundary | NOT_ANALYZED; security analysis pending |
| `share/` | 3 | Android share intents | Web Share API / upload flow | NOT_ANALYZED; browser capability mapping pending |
| `tile/` | 1 | Android Quick Settings tile | No direct browser equivalent | BLOCKED |
| Root app classes | 8 | App startup, activity, navigation, screen registry and startup LAN state | Client bootstrap/router | ANALYZED at entry-point level |

Counts are from the recursive upstream tree and are source-file counts, not feature counts.

## High-priority source files

| Upstream file | Responsibility | Target mapping | Status |
|---|---|---|---|
| `README.md` | Product overview, setup and feature summary | `README.md`, feature inventory | ANALYZED |
| `AGENTS.md` | Architecture, lifecycle, typed RPC and contribution constraints | `docs/ARCHITECTURE.md`, `docs/PROTOCOLS.md` | ANALYZED (initial pass) |
| `DESIGN.md` | Visual and interaction requirements | `docs/DESIGN_SYSTEM.md` | ANALYZED (initial pass) |
| `app/src/main/AndroidManifest.xml` | Android permissions, services, activities, share and voice integrations | `docs/PLATFORM_DIFFERENCES.md` | PARTIAL |
| `app/src/main/java/com/m57/hermescontrol/Navigation.kt` | Navigation destinations and scaffold composition | `client/src/router/` | PARTIAL |
| `data/remote/HermesApiService.kt` | Retrofit REST endpoint contract | `client/src/services/http/` and server proxy only if required | PARTIAL; 183 signatures indexed |
| `data/remote/ApiClient.kt` | HTTP client construction and interceptors | HTTP transport/auth modules | PARTIAL |
| `data/remote/ServerEndpoint.kt` | Dashboard endpoint and URL derivation | Shared endpoint parser | ANALYZED |
| `data/ws/HermesWsClient.kt` | JSON-RPC client facade and request lifecycle | `client/src/services/gateway/` | PARTIAL |
| `data/ws/WsTransport.kt` | Socket lifecycle, handshake, ticketing and transport behavior | Gateway transport | PARTIAL |
| `data/ws/WsMethods.kt` | Gateway method names | Shared typed RPC contract | ANALYZED; 102 constants extracted |
| `app/src/test/resources/gateway-contract/openrpc.json` | OpenRPC 1.3.2 gateway contract | `shared/src/schemas/gateway.openrpc.json` | ANALYZED; full contract vendored and count-checked |
| `theme/ThemeRegistry.kt` | Seven-preset registry | `client/src/themes/registry.ts` | PARTIAL |
| `theme/PaletteTemplate.kt` | Semantic Material palette model and mode fallback | Theme token schema | PARTIAL |
| `theme/presets/*Scheme.kt` | Seven original palettes | Theme preset modules | ANALYZED; 43 Material slots + 13 status roles extracted per mode |
| `theme/Type.kt`, `Spacing.kt`, `Shapes.kt`, `Motion.kt` | Typography and design tokens | CSS token modules | PARTIAL |

## Inventory completion rule

A source file is not considered fully inventoried merely because it appears in the tree. For every relevant implementation file, record its dependencies, behavior, protocol usage, target file, implementation status and test evidence. The package-level table above is an initial index, not a claim that all 756 Kotlin files have been individually ported.


| `data/remote/KanbanApiService.kt` | Inherited Kanban Retrofit operations | `client/src/services/http/` and `client/src/features/kanban/` | PARTIAL; 36 signatures indexed |

## Newly ported protocol foundations

| Web file | Upstream source | Responsibility | Status |
|---|---|---|---|
| `client/src/services/network/serverEndpoint.ts` | `data/remote/ServerEndpoint.kt` | URL normalization, proxy-prefix-safe paths and WebSocket URL derivation | IMPLEMENTED; unit-tested |
| `client/src/services/http/httpClient.ts` | `data/remote/ApiClient.kt`, `ServerHeaders.kt` | REST auth mode selection, cookies, custom-header validation and error transport | IMPLEMENTED; unit-tested |
| `shared/src/gateway/methods.ts` | `data/ws/WsMethods.kt` | 102 upstream mobile gateway method constants | IMPLEMENTED; extracted from source |
| `shared/src/gateway/jsonRpc.ts` | `data/ws/JsonRpcModels.kt`, `EventParser.kt` | JSON-RPC request and incoming-frame classification | IMPLEMENTED; unit-tested |
| `client/src/themes/palettes.ts` | `theme/presets/*Scheme.kt`, `PaletteTemplate.kt` | Seven exact presets and semantic color roles | IMPLEMENTED; contract and contrast tests |

| `client/src/services/gateway/gatewaySocket.ts` | `data/ws/WsTransport.kt`, `HermesWsClient.kt` | Browser WebSocket and JSON-RPC lifecycle foundation | IMPLEMENTED; unit-tested; reconnect/replay pending |
| `client/src/features/auth/authService.ts` | `ui/authlogin/GatewayAuth.kt`, `AuthProviders.kt`, `AuthLoginViewModel.kt` | Auth discovery, token validation, password login and ticket minting | IMPLEMENTED; unit-tested |
| `shared/src/schemas/gateway.openrpc.json` | `app/src/test/resources/gateway-contract/openrpc.json` | Pinned OpenRPC 1.3.2 contract | VENDORED; contract count check |


## UI subpackage inventory (439 files)

The following 33 directories are present under `ui/`. Counts are source-file counts from the pinned recursive tree; the presence of a package does not imply that its screen behavior has been analyzed.

| UI package | Files | Content review |
|---|---:|---|
| chat | 189 | NOT_ANALYZED |
| common | 38 | PARTIAL |
| sessions | 25 | PARTIAL; list/search/paging/edit flow inspected |
| settings | 23 | NOT_ANALYZED |
| kanban | 21 | NOT_ANALYZED |
| bots | 20 | NOT_ANALYZED |
| system | 16 | NOT_ANALYZED |
| skills | 14 | NOT_ANALYZED |
| authlogin | 10 | PARTIAL |
| mcp | 9 | NOT_ANALYZED |
| channels | 7 | NOT_ANALYZED |
| model | 6 | NOT_ANALYZED |
| plugins | 6 | NOT_ANALYZED |
| profiles | 5 | NOT_ANALYZED |
| achievements | 4 | NOT_ANALYZED |
| analytics | 4 | NOT_ANALYZED |
| billing | 4 | NOT_ANALYZED |
| toolsets | 4 | NOT_ANALYZED |
| config | 3 | NOT_ANALYZED |
| connectors | 3 | NOT_ANALYZED |
| cron | 3 | NOT_ANALYZED |
| projects | 3 | NOT_ANALYZED |
| connect | 2 | NOT_ANALYZED |
| files | 2 | NOT_ANALYZED |
| gateway | 2 | PARTIAL |
| keys | 2 | NOT_ANALYZED |
| landing | 2 | NOT_ANALYZED |
| localmodels | 2 | NOT_ANALYZED |
| logs | 2 | NOT_ANALYZED |
| memory | 2 | NOT_ANALYZED |
| pairing | 2 | NOT_ANALYZED |
| providers | 2 | NOT_ANALYZED |
| webhooks | 2 | NOT_ANALYZED |

## Data subpackage inventory (230 files)

| Data package | Files | Content review |
|---|---:|---|
| model | 79 | PARTIAL |
| ws | 64 | PARTIAL |
| remote | 39 | PARTIAL |
| local | 15 | NOT_ANALYZED |
| session | 9 | NOT_ANALYZED |
| tunnel | 7 | NOT_ANALYZED |
| update | 7 | NOT_ANALYZED |
| config | 6 | NOT_ANALYZED |
| repository | 4 | NOT_ANALYZED |

| `client/src/services/sessions/sessionService.ts` | `HermesApiService.kt`, `SessionMutationFence.kt` | Session list/search/messages/timeline/detail and revision-fenced mutations | IMPLEMENTED; unit-tested |
| `shared/src/types/sessions.ts` | `SessionListResponse.kt`, `SessionMessagesResponse.kt`, session model files | Session REST DTOs and branch metadata | IMPLEMENTED; source review partial |
| `shared/src/types/sessionBranchTree.ts` | `SessionListResponse.kt`, upstream branch-tree logic | Branch lineage and group recency ordering | IMPLEMENTED; unit-tested |
| `client/src/features/sessions/SessionHistoryView.vue` | `SessionsScreen.kt`, `SessionsViewModel.kt` | Searchable history, archived filter, branch list, read-only transcript and fenced pin/archive/delete actions | IMPLEMENTATION_IN_PROGRESS |


## Cron source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/cron/CronJobsScreen.kt` | Scheduled job list, details, actions and editor entry point | `client/src/features/cron/CronJobsView.vue`, `client/src/features/cron/CronJobEditor.vue` | PARTIAL; list/detail/editor and server-backed actions implemented; UI regression and visual comparison pending |
| `ui/cron/CronJobsViewModel.kt` | Cron state, SWR load, scoped mutations, editor, blueprints and event refresh | `client/src/features/cron/CronJobsView.vue`, `client/src/features/cron/CronJobEditor.vue`, `client/src/services/cron/cronService.ts` | PARTIAL; CRUD and editor ported, profile cache/event refresh/background notification parity pending |
| `ui/cron/CronJobDisplayState.kt` | Backend-state to UI-state classification | `shared/src/types/cron.ts` | IMPLEMENTED; unit-tested |
| `data/model/CronJob.kt`, `CronJobRequests.kt`, `CronBlueprint.kt` | Cron job, execution, cancel, blueprint and request DTOs | `shared/src/types/cron.ts` | IMPLEMENTED; type and behavior contract tests |
| `data/remote/HermesApiService.kt` (cron methods) | Cron REST contract | `client/src/services/cron/cronService.ts` | IMPLEMENTED; request-path and method tests |


## Cron editor and schedule formatter source review

| Upstream file | Responsibility | Web target | Status |
|---|---|---|---|
| `ui/cron/CronJobsScreen.kt` | Cron list, details, editor, blueprint fields, delivery and monitor controls | `client/src/features/cron/CronJobsView.vue`, `client/src/features/cron/CronJobEditor.vue` | PARTIAL; form workflows ported; UI regression and visual comparison pending |
| `util/CronExpressionFormatter.kt` | Cron expression to human-readable schedule description | `client/src/features/cron/cronExpression.ts` | IMPLEMENTED; upstream example, malformed input, interval boundary and out-of-range fallback tests |


## Webhooks source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/webhooks/WebhooksScreen.kt` | Global status, searchable subscriptions, cards, create/delete/detail dialogs | `client/src/features/webhooks/WebhooksView.vue` | PARTIAL; primary screen interactions ported, visual comparison pending |
| `ui/webhooks/WebhooksViewModel.kt` | Profile-fenced global toggle, SWR cache, create, per-subscription toggle and delete | `client/src/features/webhooks/WebhooksView.vue` | PARTIAL; CRUD/toggles and profile-aware state implemented; full data-scope identity and live event refresh pending |
| `data/model/Webhook.kt`, `MessagingPlatform.kt` | Webhook subscription and platform update wire DTOs | `shared/src/types/webhooks.ts` | IMPLEMENTED; contract-tested |
| `data/remote/HermesApiService.kt` (webhook methods) | Webhook REST paths and payloads | `client/src/services/webhooks/webhookService.ts` | IMPLEMENTED; endpoint and payload tests |


## Profiles and profile-scope source review

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/profiles/ProfilesScreen.kt`, `ProfilesViewModel.kt` | Profile management, actions and active profile selection | `client/src/features/profiles/ProfilesView.vue` | PARTIAL; core profile actions ported, advanced builder and profile lock flows pending |
| `data/model/Profile.kt` | Profile and UI metadata wire model | `shared/src/types/profiles.ts` | IMPLEMENTED; helper and name validation tests |
| `data/session/ProfileSwitchCoordinator.kt`, `data/local/AuthManager.kt` | Local active profile state and switch lifecycle | `client/src/App.vue` | PARTIAL; persistence and gateway re-dial ported, full DataScope orchestration pending |
| `data/remote/ProfileScopeInterceptor.kt` | REST profile query allowlist | `client/src/services/http/profileScope.ts` | IMPLEMENTED; exact route tests |
| `data/ws/WsProfileParams.kt`, `data/ws/WsMethods.kt` | WebSocket RPC profile params allowlist | `shared/src/gateway/profileScope.ts` | IMPLEMENTED; exact method allowlist tests |
| `data/remote/HermesApiService.kt` (profile methods) | Profile REST endpoints | `client/src/services/profiles/profileService.ts` | IMPLEMENTED; request-path and payload tests |


## Analytics source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/analytics/AnalyticsScreen.kt`, `AnalyticsViewModel.kt` | Analytics overview and Models/Skills/Tools tabs | `client/src/features/analytics/AnalyticsView.vue` | PARTIAL; primary tabs and data workflows ported; Android visual parity pending |
| `data/model/AnalyticsResponses.kt` | Usage, daily, model, auxiliary, skills, tools and capabilities DTOs | `shared/src/types/analytics.ts` | IMPLEMENTED; source-shaped DTOs |
| `data/model/AnalyticsSummary.kt` | Summary, calendar series and positive-cost semantics | `shared/src/types/analytics.ts` | IMPLEMENTED; tests ported from AnalyticsSummaryTest.kt |
| `data/remote/HermesApiService.kt` analytics methods | Usage and per-model analytics REST requests | `client/src/services/analytics/analyticsService.ts` | IMPLEMENTED; profile-scoped endpoint tests |


## Achievements source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/achievements/AchievementsScreen.kt`, `AchievementsViewModel.kt` | Achievement discovery, filters, scan state and reset/rescan actions | `client/src/features/achievements/AchievementsView.vue` | PARTIAL; core interactions and scan polling ported; visual regression pending |
| `ui/achievements/AchievementIcon.kt` | Exact icon-name to emoji mapping | `shared/src/types/achievements.ts` | IMPLEMENTED; mapping tests |
| `data/model/Achievement.kt` | Achievement, recent unlock and scan response models | `shared/src/types/achievements.ts` | IMPLEMENTED; default-value normalization tests |
| Achievement methods in `data/remote/HermesApiService.kt` | Plugin achievement REST calls | `client/src/services/achievements/achievementsService.ts` | IMPLEMENTED; profile-scoped endpoint tests |


## Logs source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/logs/LogsScreen.kt`, `LogsViewModel.kt` | Filtered server logs, local search, polling, export and auto-scroll | `client/src/features/logs/LogsView.vue` | PARTIAL; core behavior ported; Android visual comparison pending |
| `data/model/LogResponse.kt` | Current and legacy log line response fields | `shared/src/types/logs.ts` | IMPLEMENTED; fallback tests |
| `getLogs` in `data/remote/HermesApiService.kt` | Server-side log filters | `client/src/services/logs/logsService.ts` | IMPLEMENTED; profile-scoped endpoint tests |


## Pairing source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/pairing/PairingScreen.kt`, `PairingViewModel.kt` | Pending and approved pairing requests and management actions | `client/src/features/pairing/PairingView.vue` | PARTIAL; core request management and change-event refresh ported; visual parity pending |
| `data/model/Pairing.kt` | Pairing request/response and action payloads | `shared/src/types/pairing.ts` | IMPLEMENTED; normalization and key tests |
| Pairing endpoints in `data/remote/HermesApiService.kt`, `ChangeEvents.PAIRING` | Pairing REST actions and live change notification | `client/src/services/pairing/pairingService.ts`, `client/src/App.vue` | IMPLEMENTED; profile-scoped contract tests and event wiring |

## Environment keys source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/keys/KeysScreen.kt` | Categorized environment-key list, search/filter chips, add/delete dialogs, secret visibility/copy/edit controls, documentation links and restart banner | `client/src/features/keys/KeysView.vue` | PARTIAL; primary interactions and responsive states ported; Android visual comparison and accessibility regression pending |
| `ui/keys/KeysViewModel.kt` | SWR loading, category ordering, add/update/delete/reveal/hide and gateway restart state | `client/src/features/keys/KeysView.vue`, `client/src/services/keys/keysService.ts` | PARTIAL; request workflows and local secret visibility ported; Android DataScope lifecycle parity and UI comparison pending |
| `data/model/EnvVarConfig.kt` | Environment key configuration and reveal/update/delete request/response DTOs | `shared/src/types/envVars.ts` | IMPLEMENTED; snake_case wire fields and null defaults normalized |
| `data/remote/HermesApiService.kt` (`getEnvVars`, `updateEnvVar`, `revealEnvVar`, `deleteEnvVar`, `restartGateway`) | Exact environment-key and gateway restart REST contracts | `client/src/services/keys/keysService.ts` | IMPLEMENTED; exact paths, methods, payloads and active-profile query tested |
## Billing and subscription source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/billing/BillingScreen.kt` | Subscription/current-plan state, free/logged-out state, paid-plan cancellation and plan/top-up usage bars | `client/src/features/billing/BillingView.vue` | PARTIAL; current plan, usage, unavailable/loading/error states and cancellation action ported; Android visual comparison pending |
| `ui/billing/BillingViewModel.kt` | Concurrent subscription/usage loading, unknown-RPC handling, preview/change/resume/upgrade action states | `client/src/features/billing/BillingView.vue`, `client/src/services/billing/billingService.ts` | PARTIAL; load and cancel screen workflow ported; preview/resume/upgrade transport methods are available but not exposed because the pinned screen does not render those actions |
| `ui/billing/BillingPlanFormat.kt` | Paid-tier detection from opaque tier IDs/catalog price and localized renewal-date formatting | `shared/src/types/billing.ts` | IMPLEMENTED; helper behavior ported and covered by type/service contract tests |
| `data/model/BillingModels.kt` | Subscription state/current/tier, usage bars, preview/change/resume/upgrade wire DTOs | `shared/src/types/billing.ts` | IMPLEMENTED; snake_case fields and nullable response shapes represented |
| `data/ws/BillingRepository.kt`, `data/ws/contract/BillingVault.kt`, `data/ws/WsMethods.kt` | JSON-RPC billing method names, parameter envelopes and typed result decoding | `client/src/services/billing/billingService.ts`, `shared/src/gateway/methods.ts` | IMPLEMENTED; exact six methods and parameter names tested; legacy `credits.view` is not used |
## OAuth providers source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/providers/ProvidersScreen.kt` | Provider status cards, connect/disconnect actions and PKCE/device-code/external-flow dialog | `client/src/features/providers/ProvidersView.vue` | PARTIAL; catalog, status, actions and all three flow presentations ported; Android visual and accessibility regression pending |
| `ui/providers/ProvidersViewModel.kt` | SWR catalog, disconnect, PKCE submit, device-code polling, cancellation and flow lifecycle | `client/src/features/providers/ProvidersView.vue`, `client/src/services/providers/providersService.ts` | PARTIAL; scoped request flow, cancellation fencing and transient-poll retry semantics ported; backend OAuth end-to-end verification pending |
| `data/model/OAuthProvider.kt` | Provider/status/start/submit/poll/cancel wire DTOs and lenient string-or-number timestamps | `shared/src/types/oauthProviders.ts` | IMPLEMENTED; snake_case fields, defaults and lenient timestamps normalized |
| OAuth methods in `data/remote/HermesApiService.kt` | Provider catalog, disconnect, start, submit, poll and cancel REST contracts | `client/src/services/providers/providersService.ts` | IMPLEMENTED; exact paths, verbs, payload and active-profile query tested |

## System source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/system/SystemScreen.kt`, `SystemViewModel.kt` | System section orchestration, loading, gateway lifecycle, migration, curator, credentials and operation state | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts` | PARTIAL; host/gateway, portal, curator, credentials, migration, diagnostics, backup/restore, debug share, checkpoints, shell hooks, update application and receipt formatting ported; upload progress/cancellation and full DataScope parity tracked in SYSTEM_PORTING.md |
| `ui/system/components/HostSection.kt`, `GatewaySection.kt`, `PortalSection.kt`, `CuratorSection.kt`, `CredentialsSection.kt`, `CredentialEntryRow.kt` | Host, gateway, portal, curator and credential-pool UI behavior | `client/src/features/system/SystemView.vue` | PARTIAL; core workflows ported; Android visual regression pending |
| `ui/common/ActionProgressController.kt`, `data/model/ActionStatusResponse.kt` | Background action log polling and terminal status classification | `client/src/features/system/SystemView.vue`, `shared/src/types/system.ts` | PARTIAL; 1.5-second polling, five-consecutive-failure limit and durable update receipt tail ported |
| System response/request models in `data/model/*` | Nullable host, gateway, portal, curator, credentials, migration and action DTOs | `shared/src/types/system.ts` | IMPLEMENTED for the currently ported slice; remaining browser upload progress/cancellation and Android DataScope behavior are pending |
| System endpoints in `data/remote/HermesApiService.kt` | System stats/status, gateway actions/migration, portal, curator, credentials and action status | `client/src/services/system/systemService.ts` | IMPLEMENTED for the currently ported slice; exact route/method/body/profile scope tests included |

| `ui/system/components/OperationsSection.kt` | Diagnostics/maintenance action controls, backup/restore and import UI | `client/src/features/system/SystemView.vue` | PARTIAL; six operations, backup/download/restore upload, debug share and action tracking ported; upload progress/cancellation pending |
| Operations endpoints in `data/remote/HermesApiService.kt`, `data/model/DoctorResponse.kt`, `ActionResponse.kt` | Doctor, security audit, prompt-size, dump, config migration and Skills Hub update contracts | `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | IMPLEMENTED for the six current operations; exact endpoint/profile contract tests |

| `ui/system/components/CheckpointsSection.kt` | Checkpoint store summary and prune confirmation | `client/src/features/system/SystemView.vue` | PARTIAL; summary and confirmed prune action ported |
| `ui/system/components/ShellHooksSection.kt` and hook card/form components | Shell-hook event/command management and approval state | `client/src/features/system/SystemView.vue` | PARTIAL; list/create/delete and approval semantics ported |
| `data/model/CheckpointsResponse.kt`, `HookResponse.kt`, and related API methods | Checkpoint and shell-hook response/request contracts | `shared/src/types/system.ts`, `client/src/services/system/systemService.ts` | IMPLEMENTED; REST contract tests cover DELETE body and profile scope |

| `ui/system/UpdateReceiptFormatting.kt`, `data/model/UpdateReceiptResponse.kt` | Durable update outcome, version, fleet, follow-up and user-action receipt formatting | `shared/src/types/system.ts`, `client/src/features/system/SystemView.vue` | IMPLEMENTED; formatter behavior covered by tests |
| `data/model/DebugShareResponse.kt`, debug-share methods in `HermesApiService.kt` | Debug share response links, failures, redaction and expiry | `shared/src/types/system.ts`, `client/src/services/system/systemService.ts`, `client/src/features/system/SystemView.vue` | IMPLEMENTED; redaction preference and response contract tested |
| `data/model/ActionResponse.kt`, `BackupTriggerRequest`, backup/import methods in `HermesApiService.kt` | Backup trigger, archive path, binary download and multipart restore upload | `shared/src/types/system.ts`, `client/src/services/http/httpClient.ts`, `client/src/services/system/systemService.ts` | PARTIAL; binary download and multipart upload ported; browser upload progress/cancellation pending |

## Local models

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/localmodels/LocalModelsScreen.kt`, `LocalModelsViewModel.kt` | Local runtime/hardware overview, background job list and pause/resume | `client/src/features/localmodels/LocalModelsView.vue` | IMPLEMENTED for the current screen behavior; visual parity pending |
| `data/model/LocalModels.kt` | Status, hardware, staged model and job DTOs | `shared/src/types/localModels.ts` | IMPLEMENTED; normalization tests included |
| Local-model REST methods in `data/remote/HermesApiService.kt` | Status/hardware/jobs and job pause/resume | `client/src/services/localmodels/localModelsService.ts` | IMPLEMENTED; exact route/body tests included |

## Model catalog

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/model/ModelScreen.kt`, `ModelViewModel.kt` | Provider/model browsing, profile/main model selection, auxiliary task routing, pinned models and MOA configuration | `client/src/features/models/ModelsView.vue` | PARTIAL; workflows ported, MOA JSON editor differs from Android form |
| `data/ws/ModelOptionsRepository.kt`, `ModelCatalogStore.kt` | WebSocket model.options RPC, REST fallback, scope-partitioned cache, TTL and in-flight deduplication | `client/src/services/models/modelsService.ts` | PARTIAL; RPC/REST/cache implemented in per-service cache, not shared cross-screen store |
| `data/model/ModelOption.kt`, `ModelInfoResponse.kt`, `ModelAssignment.kt` | Provider catalog, capabilities, model info, auxiliary and MOA DTOs | `shared/src/types/models.ts` | IMPLEMENTED; normalization and capability merge tests |
| Model-related routes in `data/remote/HermesApiService.kt` and profile update route | Model options/info/assignment/MOA and profile model update | `client/src/services/models/modelsService.ts`, `client/src/services/profiles/profileService.ts` | IMPLEMENTED; exact route and profile-scope tests |

## Skills

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/skills/SkillsScreen.kt`, `SkillsViewModel.kt` | Installed/Hub view state, cache, filtering, mutations, previews, scans and editor state | `client/src/features/skills/SkillsView.vue` | PARTIAL; workflows ported, UI/accessibility parity pending |
| `ui/skills/components/InstalledSkillsView.kt`, `SkillCard.kt`, `SkillDetailDialog.kt`, `SkillEditorDialog.kt` | Installed skill cards, detail/lock and content editing | `client/src/features/skills/SkillsView.vue` | IMPLEMENTED; web dialogs differ in layout |
| `ui/skills/components/HubBrowseView.kt`, `HubSkillCard.kt`, `SkillScanViews.kt`, `SkillScanPresentation.kt` | Hub discovery, preview, scan and scan-result presentation | `client/src/features/skills/SkillsView.vue` | IMPLEMENTED; responsive web composition |
| `data/model/Skill.kt` and related skill DTOs | Installed skill, Hub, scan, content and lock payloads | `shared/src/types/skills.ts` | IMPLEMENTED; normalizer tests |
| Skill endpoints in `data/remote/HermesApiService.kt` | Skills actions, Hub search/install/update and content APIs | `client/src/services/skills/skillsService.ts` | IMPLEMENTED; exact route/body/profile tests |
| `data/local/SwrCache.kt` | DataScope-keyed stale-while-revalidate cache | `client/src/services/skills/skillsService.ts` | PARTIAL; five-minute cache is scoped to the authenticated profile service instance |

## Plugins and memory providers

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/plugins/PluginsScreen.kt`, `PluginsViewModel.kt` | Installed/catalog tabs, plugin lifecycle, update consent, update-all, provider selection and UI state | `client/src/features/plugins/PluginsView.vue` | PARTIAL; workflows ported, memory-provider detail navigation and visual parity pending |
| `ui/plugins/components/CatalogPluginsView.kt`, `PluginDetailDialog.kt` | Catalog discovery, plugin settings, server diagnostics and dynamic setting fields | `client/src/features/plugins/PluginsView.vue` | IMPLEMENTED; responsive web modal composition |
| `data/model/PluginInfo.kt`, `data/ws/PluginManageModels.kt` | Plugin metadata, catalog, settings schema, diagnostics and gateway result DTOs | `shared/src/types/plugins.ts` | IMPLEMENTED; normalization tests |
| `data/ws/PluginManageRepository.kt`, `PluginRemovalRepository.kt`, `PluginsManageParams.kt` | Canonical `plugins.manage` gateway actions | `client/src/services/plugins/pluginsService.ts` | IMPLEMENTED; RPC parameter tests |
| Plugin endpoints in `data/remote/HermesApiService.kt` | Install/update/enable/disable, visibility, catalog, provider and env operations | `client/src/services/plugins/pluginsService.ts` | IMPLEMENTED; REST path/body/profile tests |
