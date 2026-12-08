# Upstream source inventory

**Baseline:** `Hy4ri/hermes-mobile@e08fedf5532fecc3ffda0dad072de21c646caefb`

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
| skills | 14 | IMPLEMENTATION_IN_PROGRESS |
| authlogin | 10 | PARTIAL |
| mcp | 9 | NOT_ANALYZED |
| channels | 7 | NOT_ANALYZED |
| model | 6 | IMPLEMENTATION_IN_PROGRESS |
| plugins | 6 | PARTIAL; installed/catalog screens, plugin management RPC models and REST contracts reviewed |
| profiles | 5 | NOT_ANALYZED |
| achievements | 4 | NOT_ANALYZED |
| analytics | 4 | NOT_ANALYZED |
| billing | 4 | NOT_ANALYZED |
| toolsets | 4 | PARTIAL; list/detail UI and provider lifecycle contracts reviewed and mapped |
| config | 3 | NOT_ANALYZED |
| connectors | 3 | NOT_ANALYZED |
| cron | 3 | NOT_ANALYZED |
| projects | 3 | NOT_ANALYZED |
| connect | 2 | NOT_ANALYZED |
| files | 2 | PARTIAL; FilesScreen, FilesViewModel, managed-file DTOs and upload/download API paths reviewed and mapped |
| gateway | 2 | PARTIAL |
| keys | 2 | NOT_ANALYZED |
| landing | 2 | NOT_ANALYZED |
| localmodels | 2 | IMPLEMENTATION_IN_PROGRESS |
| logs | 2 | NOT_ANALYZED |
| memory | 2 | IMPLEMENTATION_IN_PROGRESS |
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

## Chat attachment source review

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/chat/ChatAttachmentStager.kt` | Stream large images/files to gateway-managed paths and clean temporary directories | `client/src/services/sessions/sessionService.ts` | PARTIAL; source HTTP routes and cleanup contract ported; browser large-image staging uses a data URL in memory rather than Okio streaming |
| `ui/chat/ChatAttachmentsDelegate.kt` | Own pending attachment selection/removal state | `client/src/features/chat/ChatView.vue` | PARTIAL; browser File picker, multiple selection and removal ported; durable bytes, photo optimization and transcript hydration pending |

## Verified icon implementation additions

| Upstream source | Responsibility | Web target | Status |
|---|---|---|---|
| `ui/common/NeurologyIcon.kt` | Custom outlined Material Symbols Neurology path used by Memory navigation | `client/src/icons/neurology.ts`, `client/src/components/HermesNeurologyIcon.vue` | IMPLEMENTED; exact path, 960×960 viewport and +960 Y translation preserved; guarded by `neurology.test.ts` |
| `res/drawable/ic_launcher_background.xml`, `ic_launcher_foreground.xml`, `ic_launcher_monochrome.xml`, `mipmap-anydpi-v26/ic_launcher.xml` | Adaptive launcher icon layers | `client/public/hermes-icon.svg` and browser favicon | IMPLEMENTED; source geometry and colors ported; screenshot comparison pending |


## Local models source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/localmodels/LocalModelsScreen.kt` | Managed llama.cpp runtime, host hardware, staged models, active/recent jobs and download controls | `client/src/features/localModels/LocalModelsView.vue` | PARTIAL; runtime/hardware/model/job display and pause/resume UI ported; visual comparison pending |
| `ui/localmodels/LocalModelsViewModel.kt` | Concurrent status/hardware/job reads, HTTP 404 availability handling, 3-second visible-screen polling and pause/resume actions | `client/src/features/localModels/LocalModelsView.vue`, `client/src/services/localModels/localModelsService.ts` | PARTIAL; source routes and polling cadence ported; host integration verification pending |
| `data/model/LocalModels.kt` | Local runtime, hardware, staged model, job and job-action wire DTOs | `shared/src/types/localModels.ts` | IMPLEMENTED; types mirror source defaults and nullable fields |
| `data/remote/HermesApiService.kt` (local-model methods) | Status/hardware/jobs GET and download pause/resume POST contracts | `client/src/services/localModels/localModelsService.ts` | IMPLEMENTED; route and JSON-body contract tests |


## Memory management source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/memory/MemoryScreen.kt`, `MemoryViewModel.kt` | Active provider, built-in file sizes, provider list, reset confirmation and learning activity | `client/src/features/memory/MemoryView.vue` | PARTIAL; home, reset and graph summary interactions ported; visual parity and live backend verification pending |
| `ui/plugins/MemoryProviderDetailScreen.kt`, `MemoryProviderDetailViewModel.kt` | Provider schema fields, write-only secrets, config save and synchronous setup results | `client/src/features/memory/MemoryView.vue` | PARTIAL; dynamic select/bool/text/secret fields, save and setup result display ported; provider-specific integration cases pending |
| `data/model/MemoryResponse.kt`, `MemoryProvider.kt`, `LearningGraphModels.kt` | Memory, provider config/setup and learning graph wire DTOs | `shared/src/types/memory.ts` | IMPLEMENTED; defaults normalized to match Kotlin serialization behavior |
| `data/remote/HermesApiService.kt` (memory methods) | GET memory/learning graph/provider config, PUT config, POST setup/reset | `client/src/services/memory/memoryService.ts` | IMPLEMENTED; method, route, body, profile-scope and default-normalization tests |


## Installed skills source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/skills/SkillsScreen.kt`, installed-skill portions of `SkillsViewModel.kt` | Installed skills mode, loading, toggle, lock, edit and uninstall actions | `client/src/features/skills/SkillsView.vue`, `client/src/services/skills/skillsService.ts` | PARTIAL; installed workflow ported; Hub browse/search/install remains pending |
| `ui/skills/SkillListFilter.kt` | Case-insensitive name/description search and status/category/source filters | `client/src/features/skills/skillFilters.ts` | IMPLEMENTED; unit tests cover combined filters and unique sorted facets |
| `ui/skills/components/InstalledSkillsView.kt`, `SkillCard.kt`, `SkillDetailDialog.kt`, `SkillEditorDialog.kt` | Installed skill cards, detail/lock view and SKILL.md editor | `client/src/features/skills/SkillsView.vue` | PARTIAL; details, editing, discard confirmation and uninstall confirmation ported; visual parity pending |
| `data/model/Skill.kt`, `SkillContentResponse.kt`, `SaveSkillContentRequest.kt`, `ToggleSkillRequest.kt`, `LockSkillRequest.kt` | Installed skill and mutation wire DTOs | `shared/src/types/skills.ts` | IMPLEMENTED; optional Kotlin defaults normalized by the service |
| `data/remote/HermesApiService.kt` skill methods | GET skills/content, PUT content/toggle/lock, POST hub uninstall | `client/src/services/skills/skillsService.ts` | IMPLEMENTED; route/body/profile contract tests |


## Model management source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/model/ModelScreen.kt`, installed model settings and picker portions of `ModelViewModel.kt` | Main model, provider catalog, auxiliary task assignments, model info and MOA summary | `client/src/features/models/ModelsView.vue` | PARTIAL; catalog, main/aux assignment and read-only MOA summary ported; pinned model and MOA editor remain pending |
| `data/model/ModelOption.kt`, `ModelInfoResponse.kt`, `ModelAssignment.kt` | Provider, usage, capability, model info, auxiliary assignment and MOA DTOs | `shared/src/types/models.ts` | IMPLEMENTED; Kotlin default/nullable values normalized in service |
| `data/ws/ModelOptionsRepository.kt`, `ModelCatalogStore.kt` | WS-first catalog load, REST fallback, shared in-flight requests and DataScope cache | `client/src/services/models/modelService.ts` | PARTIAL; REST fallback route is ported; WS-first shared cache and DataScope fencing remain pending |
| `data/remote/HermesApiService.kt` model methods | Model options/info, auxiliary/MOA config and model assignment | `client/src/services/models/modelService.ts` | IMPLEMENTED for inspected REST contracts; route/profile/body tests |


## Skills Hub source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/skills/components/HubBrowseView.kt`, `HubSkillCard.kt` | Hub source landing, featured skills, query search, preview and install actions | `client/src/features/skills/SkillsView.vue` | PARTIAL; sources/featured/search/cards/preview/install ported; exact source-chip/landing presentation pending |
| `ui/skills/SkillScanPresentation.kt`, `ui/skills/components/SkillScanViews.kt` | Verdict, policy, severity mapping and finding presentation | `client/src/features/skills/SkillsView.vue` | PARTIAL; verdict/policy/severity/findings displayed; exact status color and copy parity pending |
| `data/model/Skill.kt`, `SkillHubPreviewResponse.kt` | Hub search/source/preview/scan DTOs | `shared/src/types/skills.ts` | IMPLEMENTED; defaults normalized by service |
| `data/remote/HermesApiService.kt` Hub methods | Search/sources/preview/scan/install/uninstall/update requests | `client/src/services/skills/skillsService.ts` | IMPLEMENTED; route/body/profile contract tests |


## System screen source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/system/SystemScreen.kt` | System page composition, refresh/loading/error states, section ordering and dialogs | `client/src/features/system/SystemView.vue` | PARTIAL; host, portal, curator and gateway sections ported; remaining System sections pending |
| `ui/system/SystemViewModel.kt` | Parallel system data loading, gateway lifecycle, curator actions, update/migration, credentials, operations, backup/restore, checkpoints, hooks and action progress | `client/src/services/system/systemService.ts`, `client/src/features/system/SystemView.vue` | PARTIAL; verified host/portal/curator/gateway REST slice ported; other operations pending |
| `ui/system/components/HostSection.kt`, `GatewaySection.kt`, `PortalSection.kt`, `CuratorSection.kt` | Host metrics, gateway status and lifecycle controls, portal state/features, curator state and actions | `client/src/features/system/SystemView.vue` | PARTIAL; responsive semantic cards and source-backed controls; detailed Android visual comparison pending |
| `data/model/SystemStatsResponse.kt`, `StatusResponse.kt`, `PortalResponse.kt`, `CuratorResponse.kt` | System host/status/portal/curator response DTOs | `shared/src/types/system.ts` | IMPLEMENTED for fields used by the port; source-nullable fields retained |
| `data/remote/HermesApiService.kt` (System endpoints) | GET system stats/status/portal/curator; POST gateway lifecycle and curator run; PUT curator pause | `client/src/services/system/systemService.ts` | IMPLEMENTED; route, method and pause-body tests added |


| `ui/system/components/CredentialsSection.kt`, `CredentialEntryRow.kt` | Credential-pool add form, provider-grouped entries, redacted token previews and remove confirmation | `client/src/features/system/SystemView.vue` | PARTIAL; add/list/remove flows ported; secret handling and live backend verification pending |
| `ui/system/components/CheckpointsSection.kt` | Checkpoint count/size summary and destructive prune confirmation | `client/src/features/system/SystemView.vue` | PARTIAL; summary and confirmation ported; async completion uses the source action-status endpoint |
| `ui/system/components/ShellHooksSection.kt`, `HookCreateDialog.kt`, `HookCard.kt` | Hook list, valid-event suggestions, command/matcher/timeout/approval form, executable/approval state and delete action | `client/src/features/system/SystemView.vue` | PARTIAL; list/create/delete and host-command warning ported; detailed Material 3/RTL parity pending |
| `data/model/CredentialPoolResponse.kt`, `CredentialPoolAddRequest.kt` | Provider credential entries and add request (`apiKey` serialized as `api_key`) | `shared/src/types/system.ts`, `client/src/services/system/systemService.ts` | IMPLEMENTED; secret is sent only on add and displayed entries use upstream token previews |
| `data/model/CheckpointsResponse.kt`, `HookResponse.kt`, `ActionStatusResponse.kt` | Checkpoint/session totals, hook metadata/valid events and async action output/status | `shared/src/types/system.ts`, `client/src/services/system/systemService.ts` | IMPLEMENTED for fields used; request contracts covered by service tests |
| `data/remote/HermesApiService.kt` (credential/checkpoint/hook methods) | Credential pool GET/POST/DELETE; checkpoint GET/prune POST; hooks GET/POST/DELETE with JSON DELETE body; action status GET | `client/src/services/system/systemService.ts` | IMPLEMENTED; exact routes, methods, bodies and action-status query tested |


| `ui/system/components/HostSection.kt`, `SystemViewModel.kt`, `data/model/UpdateCheckResponse.kt` | Update availability presentation, force-refresh check, apply confirmation and update action launch | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts` | PARTIAL; check/apply and tracked action ported; full Android dialog/progress presentation pending |
| `data/model/UpdateReceiptResponse.kt`, `ui/system/UpdateReceiptFormatting.kt` | Durable update outcome, version transition, fleet state, follow-ups and backend-owned user-action summary | `shared/src/types/system.ts`, `client/src/features/system/SystemView.vue` | PARTIAL; receipt summary fields are rendered without assuming the opaque user-action schema |
| `ui/system/components/GatewaySection.kt`, `ui/system/SystemViewModel.kt` | Gateway migration preflight plan, blocker/notice display, confirmation and asynchronous migration action | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts` | PARTIAL; optional plan endpoint, source-equivalent blocker guards and action tracking ported |
| `data/model/GatewayMigration.kt` | Migration plan/profile/service/start response DTOs and Kotlin defaults | `shared/src/types/system.ts`, `client/src/services/system/systemService.ts` | IMPLEMENTED; missing plan arrays/booleans normalized to upstream defaults |
| `data/remote/HermesApiService.kt` (update/migration methods) | GET update check/receipt and migration plan; POST update and migration start | `client/src/services/system/systemService.ts` | IMPLEMENTED; endpoint, force query and POST methods covered by service tests |


| `ui/system/components/OperationsSection.kt`, `ui/system/SystemViewModel.kt` | Doctor, security audit, prompt-size, dump, config migration and skills update action buttons with server action-log tracking | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts` | PARTIAL; six source-backed operations and progress-log polling ported; backup/restore/debug-share still pending |
| `data/model/DoctorResponse.kt`, `ActionResponse.kt`, `ActionStatusResponse.kt` | Doctor acceptance result and async operation action name/status/log DTOs | `shared/src/types/system.ts` | IMPLEMENTED for used fields; doctor success gate and action status polling mirror upstream |
| `data/remote/HermesApiService.kt` (operations methods) | POST doctor/security-audit/prompt-size/dump/config-migrate and skills Hub update | `client/src/services/system/systemService.ts` | IMPLEMENTED; exact routes, methods and empty skills-update body covered by tests |


| `ui/system/components/OperationsSection.kt`, `ui/system/SystemViewModel.kt` | Backup trigger, retrying archive download, multipart restore upload, and debug-share controls/results | `client/src/features/system/SystemView.vue`, `client/src/services/system/systemService.ts`, `client/src/services/http/httpClient.ts` | PARTIAL; backup trigger/download/restore and debug-share request/results ported; download requires File System Access API to preserve streaming without buffering large archives |
| `data/model/ActionResponse.kt`, `DebugShareResponse.kt` | Backup archive/action response and debug-share URLs/failures/redaction/expiry DTOs | `shared/src/types/system.ts` | IMPLEMENTED for fields used by the web view |
| `data/remote/HermesApiService.kt` (backup/import/debug-share methods) | POST backup with JSON body; streamed GET download; multipart import with `force` and `file`; debug-share POST with redaction flag | `client/src/services/system/systemService.ts`, `client/src/services/http/httpClient.ts` | IMPLEMENTED; stream response is not buffered, multipart body leaves Content-Type boundary to browser, active profile is applied |
| `util/StreamingUriRequestBody.kt` | 100 MiB maximum restore upload and streaming request behavior | `client/src/services/system/systemService.ts` | 100 MiB limit enforced before upload; browser upload progress percentage remains unavailable |


## MCP servers source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/mcp/McpServersScreen.kt` | Installed/catalog tabs, search/filter, add/import actions, server list and details | `client/src/features/mcp/McpServersView.vue` | PARTIAL; installed and catalog tabs/search/filter/add controls ported; JSON import and details/RTL parity remain pending |
| `ui/mcp/McpServersViewModel.kt` | Load/toggle/test/test-all/delete/add, catalog load/install and form normalization | `client/src/services/mcp/mcpService.ts`, `client/src/features/mcp/McpServersView.vue` | PARTIAL; core REST management and catalog workflows ported; OAuth, raw config env edit, JSON import and WS runtime status pending |
| `ui/mcp/components/AddServerSection.kt`, `ServerCard.kt` | HTTP/STDIO add forms, auth modes, server status, toggle/test/delete actions, plugin ownership | `client/src/features/mcp/McpServersView.vue` | PARTIAL; HTTP/STDIO form, header/OAuth auth selection, plugin-owned read-only controls and test results ported |
| `ui/mcp/components/CatalogSection.kt` | Catalog search, installed state, required environment prompts and install | `client/src/features/mcp/McpServersView.vue` | PARTIAL; search, installed state, env prompt and install flows ported |
| `data/model/McpServer.kt` | Server, test, add, catalog and install DTOs; plugin ownership and tool-count semantics | `shared/src/types/mcp.ts` | IMPLEMENTED for the core slice; runtime OAuth/replace-env DTOs pending |
| `data/remote/HermesApiService.kt` MCP methods | Server list/toggle/test/delete/add and catalog list/install routes | `client/src/services/mcp/mcpService.ts` | IMPLEMENTED; route/method/body/profile contract tests added |


## Toolsets source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/toolsets/ToolsetsScreen.kt`, `ToolsetsViewModel.kt` | Search/filter list, enabled toggle, tool chips and scope-aware state | `client/src/features/toolsets/ToolsetsView.vue` | IMPLEMENTATION_IN_PROGRESS |
| `ui/toolsets/ToolsetDetailScreen.kt`, `ToolsetDetailViewModel.kt` | Provider selection, env-key save/reveal/clear and post-setup action log | `client/src/features/toolsets/ToolsetsView.vue` | IMPLEMENTATION_IN_PROGRESS |
| `data/model/Toolset.kt`, `ToolsetConfig.kt` | Toolset list, provider matrix, readiness and mutation DTOs | `shared/src/types/toolsets.ts` | IMPLEMENTED for fields consumed by the view |
| `data/remote/HermesApiService.kt` | Toolsets list/toggle/config/provider/env/post-setup and env reveal/delete REST contracts | `client/src/services/toolsets/toolsetsService.ts` | IMPLEMENTED; service contract tests cover routes, methods, bodies and profile scope |

## Plugin management source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/plugins/PluginsScreen.kt`, `PluginsViewModel.kt` | Installed/catalog tabs, plugin lifecycle, update consent, update-all, providers and visibility | `client/src/features/plugins/PluginsView.vue` | IMPLEMENTATION_IN_PROGRESS |
| `ui/plugins/components/CatalogPluginsView.kt`, `PluginDetailDialog.kt` | Catalog search/tier/install, detail metadata and typed settings schema | `client/src/features/plugins/PluginsView.vue` | PARTIAL; schema fields are editable and saveable |
| `data/model/PluginInfo.kt` | Installed plugin, manifest, provider, catalog and install/update DTOs | `shared/src/types/plugins.ts` | IMPLEMENTED for fields used by the current view |
| `data/ws/PluginManageRepository.kt`, `PluginManageModels.kt`, `contract/PluginsManageParams.kt` | Gateway RPC list/remove/settings/update-all/auto-update contracts | `client/src/services/plugins/pluginsService.ts`, `shared/src/types/plugins.ts` | IMPLEMENTED; RPC actions use the typed `plugins.manage` method and gateway profile decorator |
| `data/remote/HermesApiService.kt` | Dashboard plugin REST lifecycle/catalog/provider/visibility contracts | `client/src/services/plugins/pluginsService.ts` | IMPLEMENTED; service tests cover paths, verbs, payloads and profile-scope classification |

## Managed Files source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/files/FilesScreen.kt`, `FilesViewModel.kt` | Browse, breadcrumb navigation, create directory, upload, delete and read/open file | `client/src/features/files/FilesView.vue` | IMPLEMENTATION_IN_PROGRESS |
| `data/model/ManagedFile.kt` | Managed file entry/list/read/action/create/delete wire DTOs | `shared/src/types/files.ts` | IMPLEMENTED for the fields consumed by the browser view |
| `data/remote/HermesApiService.kt` managed files methods | GET list/read, POST mkdir/upload-stream, DELETE file | `client/src/services/files/filesService.ts` | IMPLEMENTED; service tests cover query encoding, multipart fields, delete body and upload ceiling |
| `data/remote/GatewayFileClient.kt` | Gateway file download/stream endpoints for media and workspace attachments | Not used by the Files screen web download path | REVIEWED; browser file manager uses the same `/api/files/read` data-URL route as `FilesViewModel.downloadFile` |


## Kanban board and task core source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/kanban/KanbanScreen.kt`, `KanbanViewModel.kt` | Board loading/selection, board creation/rename/archive, task list filtering, task create/delete and transition-gated task actions | `client/src/features/kanban/KanbanView.vue`, `client/src/features/kanban/kanbanModel.ts` | PARTIAL; board and basic task workflows ported; board tabs/settings, bulk selection, drag ordering, live event reload and advanced filters remain |
| `ui/kanban/KanbanStatusConstraints.kt`, `KanbanViewModel.kt` (`kanbanActionsForStatus`) | Runtime-owned target columns and per-status transition allowlist | `client/src/features/kanban/kanbanModel.ts` | IMPLEMENTED for the action matrix used by the web view; locked targets are not offered |
| `data/remote/KanbanApiService.kt` | Board list/detail/create/update/archive and task create/update/delete routes | `client/src/services/kanban/kanbanService.ts` | IMPLEMENTED; methods, query/body shapes and active profile scope are contract-tested |
| `data/model/KanbanBoardModels.kt`, `KanbanTaskModels.kt` | Board/column/task and create/update response DTOs | `shared/src/types/kanban.ts` | IMPLEMENTED for fields consumed by the initial web board view |
| `ui/kanban/KanbanTaskScreen.kt`, `KanbanTaskViewModel.kt`, `data/ws/KanbanEventsClient.kt` | Detailed task tabs, comments, runs, attachments and replayable live event stream | Not yet ported | ANALYZED; implementation remains pending |


## Messaging channels source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/channels/ChannelsScreen.kt`, `ChannelsViewModel.kt` | Load/filter platforms and catalog, enable/disable, configure, test, disconnect, install and gateway restart state | `client/src/features/integrations/MessagingChannelsView.vue` | PARTIAL; platform settings/catalog workflows ported; Telegram QR onboarding and gateway event-driven refresh remain |
| `ui/channels/components/PlatformCard.kt`, `RelayChip.kt` | Per-platform state, relay ownership semantics, controls, ingress URL and errors | `client/src/features/integrations/MessagingChannelsView.vue`, `messagingModel.ts` | PARTIAL; relay-exclusive/managed/shared states and credential controls ported; exact card and QR presentation pending |
| `ui/channels/MessagingLiveApply.kt` | Prefer live verdict over legacy hot_served and compute optimistic/restart state | `client/src/features/integrations/messagingModel.ts` | IMPLEMENTED; live verdict precedence, optimistic state and restart set are unit-tested |
| `data/model/MessagingPlatform.kt` | Platform, env-field, catalog, live apply and test DTOs | `shared/src/types/messaging.ts` | IMPLEMENTED for the fields consumed by the web channel manager |
| `data/remote/HermesApiService.kt` messaging methods | GET platform catalog, PUT platform config, POST test/catalog install and gateway restart | `client/src/services/messaging/messagingService.ts` | IMPLEMENTED; paths, methods, request payloads and profile scope are contract-tested |
| `ui/channels/components/TelegramOnboardingDialog.kt`, Telegram onboarding API methods | QR/pairing setup lifecycle, polling, allow-list management and apply/cancel | Not yet ported | ANALYZED; pending a dedicated browser QR/onboarding workflow |


## Account connectors source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `data/ws/contract/Connectors.kt`, `ConnectionOperation.kt`, `WsMethods.kt` | Account owner discriminator, profile-scoped RPC parameters, connect, operation status/wake, policy, accounts and response methods | `client/src/services/connectors/accountConnectorsService.ts`, `shared/src/gateway/profileScope.ts` | PARTIAL; exact account RPC names/params and profile scope are ported; advanced replay/event semantics remain |
| `data/ws/AccountConnectorRepository.kt` | Catalog/list/connect/account list/remove/tools/policy reads and optimistic-revision policy writes | `client/src/services/connectors/accountConnectorsService.ts` | PARTIAL; core account service operations ported and contract-tested |
| `data/ws/ConnectorParser.kt`, `data/model/ConnectorModels.kt` | Strict connector slug parsing, status precedence, account/catalog/tool/policy DTOs and sanitized errors | `client/src/features/integrations/accountConnectorsModel.ts`, `shared/src/types/accountConnectors.ts` | PARTIAL; list parsing, policy, status and URL validation ported; complete legacy envelope and all typed error variants remain |
| `data/ws/ConnectionOperationParser.kt`, `ConnectionOperationModels.kt` | Backend-owned operation snapshots, target/action/state, secret-safe required environment fields and account owner | `client/src/features/integrations/accountConnectorsModel.ts`, `shared/src/types/accountConnectors.ts` | PARTIAL; operation parse and secret default suppression ported; event reducer sequence/settlement rules remain |
| `ui/connectors/AccountConnectorsScreen.kt`, `AccountConnectorsViewModel.kt`, `ui/chat/ChatConnectionOperationDelegate.kt` | Account connector management, tool policy UI, browser OAuth handoff, response/continue/wake lifecycle | `client/src/features/integrations/AccountConnectorsView.vue` | PARTIAL; list/connect/approval/skip/continue/manual wake, tools, policy and account disconnect ported; full browser lifecycle and authoritative event reconciliation remain |


## Credential Vault source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/settings/SettingsVaultViewModel.kt`, `ui/settings/components/VaultSection.kt` | Load sources/items, enable/disable source, unlock/lock individual manager, lock all, password dialog and item metadata rows | `client/src/features/vault/VaultView.vue` | PARTIAL; source management and metadata list ported; credential reveal/edit/copy/OTP flows and biometric/app-lock integration remain |
| `data/ws/VaultRepository.kt`, `data/ws/contract/BillingVault.kt`, `WsMethods.kt` | `vault.sources/list/source.set/unlock/lock` Gateway RPC contracts | `client/src/services/vault/vaultService.ts` | IMPLEMENTED for listed methods; service contract tests verify RPC names and exact request params |
| `data/model/VaultModels.kt` | Vault source and safe item metadata DTOs | `shared/src/types/vault.ts` | IMPLEMENTED for all fields consumed by the web view; secret values are not requested or rendered |
