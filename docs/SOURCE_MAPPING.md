# Source mapping

| Upstream source | Responsibility | Planned web destination | Notes |
|---|---|---|---|
| `ui/**` | Screens, ViewModels and presentation | `client/src/features/**` | Map each screen/view model pair individually |
| `data/model/**` | REST and domain data models | `shared/types/**`, `shared/schemas/**` | Preserve serialization names/nullability |
| `data/remote/HermesApiService.kt`, `KanbanApiService.kt` | 219 REST operation declarations | `client/src/services/http/**`, `client/src/features/kanban/**` | 183 + 36 exact method signatures indexed in `REST_API_REFERENCE.md` |
| `data/remote/ApiClient.kt` | HTTP client construction | `client/src/services/http/**` and optional Node adapter | Browser constraints decide final split |
| `data/remote/ServerEndpoint.kt` | URL parsing and endpoint derivation | `client/src/services/network/serverEndpoint.ts` | Implemented and unit-tested; shared extraction can follow |
| `data/remote/ServerTrust.kt`, certificate classes | TLS trust and client certificates | Node security bridge or documented browser limitation | Never silently downgrade TLS |
| `data/ws/**`, `ui/chat/ChatWsEventReducer.kt`, `ui/chat/GatewayNotice.kt`, `ui/chat/ReplyFailure.kt` | Gateway transport, RPC, event reduction, terminal notices and safe failure diagnostics | `client/src/services/gateway/**`, `shared/src/gateway/**`, `shared/src/schemas/**`, `client/src/features/chat/chatEventReducer.ts`, `chatTerminalEvents.ts`, `chatProjectionStore.ts`, `chatStreamingController.ts`, `ChatView.vue` | Keep REST and RPC distinct; sequenced replay/hold/drain and transcript-resync routing are implemented. `ChatStreamingController` owns reasoning-before-token transition flushes, three-channel clear/reset, and new-message initialization; tests cover the source lifecycle. Tested reducer slices cover todos (including todo-tool payload hydration), subagents, usage snapshots with Android-compatible qualified model fallback and context-denominator invalidation on model changes, review summaries, background completion, reactions, plugin cards, interruption sentinels, sanitized terminal failures with Android-aligned session/completion projection identity and status-update notice classes; live tool rows preserve invocation arguments, stable IDs, separate progress previews, generating transitions and completion results; sealed reasoning traces are stripped from later whole-turn reasoning payloads to prevent duplicate rendering; clarify requests support batch questions, multi-select/custom answers, canonical generation-fenced single responses, canonical batch locking, legacy per-question responses, expiry/settlement/cancellation, direct JSON-RPC `clarify` server-request frames, and replay suppression. A per-session IndexedDB projection store persists/restores system notices, review summaries and plugin cards with serialized writes and stable event identities; confirmed session deletion clears its matching local projection, while failed-reply projections remain transient. Full reducer parity, authoritative transcript reconciliation, background cleanup for sessions deleted elsewhere and exact local notice ordering remain pending |
| `notification/NotificationDeliveryCoordinator.kt`, `BackgroundConnectionPolicy.kt`, `BackgroundConnectionController.kt`, `ChatNotificationService.kt`, `ApprovalActionHandler.kt`, `CronBackgroundAlertMonitor.kt`, `KanbanBackgroundAlertMonitor.kt`, `DetachedReplyAlerts.kt` | `client/src/App.vue` Gateway frame counters only; browser notification/push delivery not implemented | Foreground event count and last event only. Persistent Android service, background WS lease, delivery ledger, detached reply recovery and actionable alerts remain partial/blocked by browser lifecycle and missing push backend |
| `applock/AppLockController.kt`, `AppLockSession.kt`, `AppLockPolicy.kt`, `AppLockGate.kt`, `PrivateWindows.kt` | Existing profile-lock feature is separate; no global AppLock equivalent | BLOCKED for exact parity: Web cannot provide Android `FLAG_SECURE`, device-credential/screen-off integration or native private-window suppression |
| `ui/landing/LandingScreen.kt`, `ui/common/AppLanguageMenu.kt`, Android string resources and locale configuration | `client/src/App.vue`, `client/src/i18n/shellLocale.ts`, `client/src/features/connections/ConnectionsView.vue`, `client/src/features/profiles/ProfileLockPanel.vue` | Theme/mode/direction controls, endpoint/auth onboarding, saved connections and profile-lock surface are present. English/Arabic localization now covers shell navigation, active-view titles, Overview appearance controls, saved Connections workflow and Profile Lock controls/status messages; remaining feature-screen localization and exact first-run/locked landing composition remain pending |
| `ui/connect/ConnectScreen.kt`, `ConnectViewModel.kt`, `ui/settings/components/ConnectionSection.kt`, `data/config/ConnectionProfile.kt`, `ServerStore.kt`, `ServerStoreState.kt` | `client/src/features/connections/ConnectionsView.vue`, `client/src/services/connections/connectionProfiles.ts`, `client/src/App.vue` | Named endpoint profiles, URL normalization, local persistence, active endpoint restore and re-authenticated switching are ported. Browser stores no auth tokens or passwords; secure credential vault/custom headers and exact Android connection UI remain pending |
| `ui/config/ConfigScreen.kt`, `ConfigViewModel.kt`, `ConfigFormData.kt`, `data/model/Config.kt`, config methods in `HermesApiService.kt` | `client/src/features/config/ConfigView.vue`, `client/src/services/config/configService.ts`, `shared/src/types/config.ts` | Source-defined `/api/config`, `/api/config/schema`, `/api/config/defaults`, `/api/config/raw` form/YAML editor; dot-path flattening, nested changesets, schema-uncovered read-only values, profile-scoped REST and tests are ported; browser UI/E2E and live Dashboard verification remain pending |
| `profilelock/ProfileLock.kt`, `ProfileLockStore.kt`, `ProfileLockUi.kt` | Device-local PIN lock, target policy, navigation and mutation restrictions | `client/src/services/profiles/profileLockPolicy.ts`, `profileLockStore.ts`, `profileLockRuntime.ts`, `features/profiles/ProfileLockPanel.vue`, `App.vue`, `services/gateway/gatewaySocket.ts` | PIN/PBKDF2, persistent cooldown, fail-closed recovery, endpoint/profile pinning, protected navigation, slash-command allowlist and global config RPC fence implemented; browser E2E and full DataScope fencing remain pending |
| `data/local/**` | Local persistence/cache/drafts | Browser storage adapters | Review SQLCipher and encryption assumptions |
| `data/tunnel/**` | SSH tunnel support | Optional Node tunnel service | Requires explicit secure design |
| `theme/**` | Theme tokens and presets | `client/src/themes/**` | Exact values extracted from source |
| `notification/**` | Background lifecycle and alerts | Web Push/service worker/server | Browser lifecycle is not Android foreground service |
| `assistant/**` | Voice assistant integration | Browser speech APIs where available | No parity claim without browser test |
| `MainActivity.kt`, `share/ShareInbox.kt`, `ShareStaging.kt` | Android `ACTION_SEND` / `ACTION_SEND_MULTIPLE` text and URI staging | `client/public/manifest.webmanifest`, `client/public/service-worker.js`, `client/src/features/share/`, `client/src/App.vue`, `client/src/features/chat/ChatView.vue` | GET text share and multipart POST file/multi-file share are staged as unsent composer content. Browser file bounds mirror Android: 8 files, 10 MiB per file, 20 MiB total. Existing chat attachment pipeline sends only after explicit submission |
| `shortcuts/**`, `tile/**` | Launcher shortcuts and Quick Settings | PWA shortcuts where supported; tile blocked | Android-only behavior must be documented |

This is a mapping plan, not proof that any row has been implemented.


## Initial client implementation

| Web file | Upstream source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/network/serverEndpoint.ts` | `data/remote/ServerEndpoint.kt` | Canonical HTTP(S) URL validation, path-prefix preservation, cleartext warning, WebSocket URL derivation and query redaction | Unit tests |
| `server/src/security/basicAuth.ts` | Hosted web deployment boundary | Fail-closed Basic Auth challenge exchanged for a signed HttpOnly/Secure/SameSite session cookie; same cookie authenticates browser WebSocket upgrades while coexisting with Hermes Bearer auth | `app.test.ts` verifies wrong credentials, missing configuration and Bearer-plus-cookie access |
| `server/src/proxy/hermesProxy.ts`, `server/src/index.ts`, `server/src/app.ts` | Same-origin browser-to-Hermes transport adapter (web platform infrastructure) | Fixed upstream REST streaming + WebSocket upgrade bridge; remote HTTPS-only, optional pinned CA, Host/Origin rewrite to the loopback Dashboard, private shared-secret injection, upstream cookie/redirect rewriting and UI-cookie stripping | `hermesProxy.test.ts` covers REST body/header/cookie rewriting, TLS policy and authenticated WebSocket handshake |
| `deploy/hermes_dashboard_proxy.py` | Bot-Hosting private origin adapter | Constant-time shared-secret gate, loopback Dashboard Host/Origin rewrite, bounded REST request bodies, streamed responses, raw WebSocket relay and server-side GATEWAY_TOKEN injection/rewrite | `test_hermes_dashboard_proxy.py` verifies 403 without secret, authenticated health, REST header rewriting, POST body preservation and server-only gateway-token injection |
| `deploy/start-bot-hosting.sh` | Existing Hermes Gateway runtime | Keeps the existing gateway process while supervising loopback Dashboard API, private proxy and Cloudflare Tunnel; downloads cloudflared only when absent | `sh -n` CI validation; live service restart/tunnel health verification required |
| `client/public/config.js`, `client/index.html`, `client/src/services/network/serverEndpoint.ts` | Runtime deployment endpoint selection | Load server-provided default same-origin `/proxy/` endpoint when a fixed upstream is configured; direct local development endpoint remains the fallback | Typecheck/build and Docker runtime config smoke test |
| `client/src/services/http/httpClient.ts` | `data/remote/ApiClient.kt`, `ServerHeaders.kt` | Bearer-vs-cookie auth mode, credentials inclusion, raw error-body preservation, reserved custom-header rejection, no generic retry | Unit tests |
| `shared/src/gateway/methods.ts` | `data/ws/WsMethods.kt` | Exact 102 mobile RPC method constants | Source extraction; compile-time method union |
| `shared/src/gateway/jsonRpc.ts` | `data/ws/JsonRpcModels.kt`, `EventParser.kt` | JSON-RPC request shape and incoming response/server-request/notification classification | Unit tests |

These modules now provide basic dashboard authentication and a one-shot WebSocket JSON-RPC connection. They do not yet constitute the complete REST feature layer, reconnect/replay lifecycle, event reducer, server-request handlers or working chat screen.

| `client/src/features/auth/authService.ts` | `ui/authlogin/GatewayAuth.kt`, `AuthProviders.kt`, `AuthLoginViewModel.kt`, `data/remote/NativeLogin.kt` | Status/provider probe, token extraction, token validation, password login and WS-ticket minting | Unit tests; browser PKCE intentionally blocked |
| `client/src/App.vue` | `ui/authlogin/*`, `theme/*` | Dashboard endpoint/auth-mode form and theme settings | CI typecheck/build; browser integration test pending |

| `client/src/services/gateway/gatewaySocket.ts`, `replayTracker.ts`, `client/src/features/sessions/SessionHistoryView.vue`, `client/src/features/chat/ChatView.vue` | `data/ws/WsTransport.kt`, `HermesWsClient.kt`, `RpcChannel.kt`, `ReplayTracker.kt`, `EventParser.kt`, `SessionEventsSince.kt`, `ChatViewModel.kt`, `SessionsViewModel.kt` | Direct browser WebSocket, JSON-RPC correlation, gateway.ready identity hello, replay_epoch tracking, per-session sequence deduplication, session.events.since replay, synchronous live-event hold during replay, ordered hold drain, truncated/epoch/failure transcript-resync signal, stored/runtime session alias registration, and replay watermark removal after History deletion | `replayTracker.test.ts`, `gatewaySocket.test.ts`, `eventParser.test.ts` and `reconnectPolicy.test.ts` cover ordering, duplicates, replay RPC parameters, epoch parsing, truncation/failure, auth-expired close classification, backoff ceilings and deletion of a stored session's runtime watermark; app-level automatic reconnect now refreshes tickets and recovers on network/visibility changes; live Gateway verification remains pending |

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

## Transcript attachment hydration and rendering

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/sessions/messageAttachments.ts` | `ui/chat/UserImageAttachments.kt`, `HostMediaExtractor.kt`, `HostMediaAttachments.kt`, `MediaTypes.kt` | Extract whole-line user `@image:` paths and strict persisted image suffixes; parse assistant `MEDIA:` paths with source-matched quote/path rules and content offsets; strip producer-owned user context/ref lines; classify image/audio/video/file and build in-flow segments | `messageAttachments.test.ts` covers duplicate and malformed references, quoted paths, offsets, MIME precedence, gateway context stripping and segment ordering |
| `client/src/services/sessions/sessionService.ts` | `data/remote/GatewayFileClient.kt` | Build authenticated `/api/files/download` URLs for images/documents and seekable `/api/files/stream` URLs for audio/video; token query only in token mode; profile query only for streamed workspace media | `chatAttachmentUpload.test.ts` covers token/cookie behavior, path encoding, stream selection, profile scoping and invalid paths |
| `client/src/features/chat/ChatView.vue` | `ui/chat/ChatServerMessageMapper.kt`, `InlineAttachment.kt`, `UserImageAttachments.kt`, `HostMediaAttachments.kt` | Hydrate REST transcript and live assistant rows; render inline images, audio/video controls and file links at source-derived text offsets without mutating REST rows | CI typecheck/build/unit tests; real Dashboard media authentication and browser playback still require integration verification |

## Attachment transport mapping

| `client/src/features/chat/ChatView.vue`, `chatSessionEvents.ts` | `ui/chat/ChatScreen.kt`, `ui/chat/ChatViewModel.kt`, `data/ws/contract/SessionMisc.kt`, `data/ws/contract/SessionPrompt.kt`, `data/ws/contract/SessionControl.kt`, `data/ws/EventParser.kt`, `data/ws/StreamSegmentGate.kt`, `data/ws/ReplayTracker.kt` | Create/resume sessions, apply stored-key session.title updates, refresh on session.updated, invalidate only the exact bound runtime on session.reclaimed with late-resume fencing, surface sanitized gateway error notifications, submit text/attachments, hydrate transcript attachments, and refresh the authoritative REST transcript when replay reports a gap or gateway epoch mismatch | CI typecheck/build/tests; live Dashboard integration remains unverified; busy-turn CORRECT/GUIDE/QUEUE/INTERRUPT routes, local FIFO reservations, turn-epoch fencing, transcript-refresh-before-drain ordering, and paused-reply continuation/120-second cap/Stop parking are implemented; exact redirect/steer request-to-transcript receipt correlation and remaining Android event parity remain pending |
| `client/src/services/sessions/sessionService.ts` | `ui/chat/ChatAttachmentStager.kt`, `data/remote/HermesApiService.kt` | Large-image HTTP staging, large-file managed-files multipart staging, safe filename segments and temporary-directory cleanup | `chatAttachmentUpload.test.ts` verifies image-upload, upload-stream multipart fields, sanitization and DELETE cleanup contracts |
| `client/src/features/chat/ChatView.vue` | `ui/chat/ChatAttachmentsDelegate.kt`, `ChatViewModel.prepareAttachment` / `dispatchPrompt` | Browser file picker, inline `image.attach_bytes` / `file.attach`, staged `image.attach` / `file.attach`, and authority image refs on `prompt.submit` | `chatService.test.ts` covers attachment-only prompt validation; live Dashboard upload not yet verified |
| `client/src/features/chat/pendingAttachmentStore.ts`, `ChatView.vue` | `ChatViewModel.stageQueuedAttachments`, `ChatSendStore`, `ChatPastedImageStore`, `ChatAttachmentStager` | Persist original browser `File`/`Blob` bytes in a separate IndexedDB store; restore pending receipts after reload; explicitly retry text and attachment receipts using the same inline/staged gateway upload routes; retain ACCEPTED/UNKNOWN bytes until exact transcript reconciliation; prune orphaned blobs; block dispatch when bytes are missing or mismatched | `pendingAttachmentStore.test.ts` covers exact bytes/metadata, mismatched or partial snapshots, removal, orphan pruning and memory-only mode; real-browser quota/reload and live Dashboard integration still require verification |
| `client/src/features/chat/imageUploadPreparation.ts`, `ChatView.vue` | `ImageUploadPreparer.kt`, `Attachment.kt`, `ChatAttachmentsDelegate.setSendOriginal`, `AttachmentChip` | Per-image original-quality choice; optimize eligible local JPEG/PNG/HEIC/HEIF photos with EXIF-aware decode, 2048 px long-edge bound, JPEG quality 85 and PNG preservation; retain small originals, APNG animation, unsupported/corrupt formats and non-beneficial results; persist the original-choice flag in the send receipt so retries reapply the same policy | `imageUploadPreparation.test.ts` covers allowlist, APNG/malformed PNG preservation, small/original fallback, EXIF-aware resize metadata and non-beneficial output; browser codec/HEIC behavior remains platform-dependent |


## Local models

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/localModels/localModelsService.ts` | `data/remote/HermesApiService.kt` local-model methods | Exact status/hardware/jobs GET routes and pause/resume POST routes with `{ jobId }` payload | `localModelsService.test.ts` covers paths, methods, payloads and HTTP 404 |
| `shared/src/types/localModels.ts` | `data/model/LocalModels.kt` | Runtime, hardware, staged-model, job and action response DTOs | TypeScript typecheck |
| `client/src/features/localModels/LocalModelsView.vue` | `ui/localmodels/LocalModelsScreen.kt`, `LocalModelsViewModel.kt` | Runtime/hardware display, staged model status, active/recent jobs, pause/resume, 3-second visible-page polling and 404 unavailable state | CI build and unit tests; live host verification pending |


## Memory management

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/memory/memoryService.ts` | `data/remote/HermesApiService.kt` memory methods | Profile-scoped GET `api/memory`, `api/learning/graph`, provider config GET/PUT, setup POST and reset POST (matching the Android prefix/exact-path allowlist) | `memoryService.test.ts` verifies routes, methods, payloads, profile scope and omitted defaults |
| `shared/src/types/memory.ts` | `data/model/MemoryResponse.kt`, `MemoryProvider.kt`, `LearningGraphModels.kt` | Memory/provider/setup/reset/learning graph DTOs | TypeScript typecheck and service normalizer tests |
| `client/src/features/memory/MemoryView.vue` | `ui/memory/MemoryScreen.kt`, `MemoryViewModel.kt`, `ui/plugins/MemoryProviderDetailScreen.kt`, `MemoryProviderDetailViewModel.kt` | Active provider, built-in file sizes, provider detail/edit/setup, reset confirmation and learning graph events | CI build and unit tests; live provider setup remains unverified |


## Installed skills

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/skills/skillsService.ts` | `data/remote/HermesApiService.kt` skill methods | Profile-scoped list/content/toggle/lock/uninstall requests with source JSON contracts | `skillsService.test.ts` |
| `shared/src/types/skills.ts` | `data/model/Skill.kt`, content/toggle/lock request DTOs | Installed skill metadata, linked files, lock state and content/mutation types | TypeScript typecheck |
| `client/src/features/skills/skillFilters.ts` | `ui/skills/SkillListFilter.kt` | Case-insensitive query, enabled state, category and source filtering | `skillFilters.test.ts` |
| `client/src/features/skills/SkillsView.vue` | `ui/skills/SkillsScreen.kt`, installed-skill components | Installed list, detail/lock, optimistic toggle, editor, discard and uninstall confirmation | CI build and unit tests; Hub view not yet ported |


## Model management

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/models/modelService.ts` | `data/remote/HermesApiService.kt`, `data/ws/ModelOptionsRepository.kt` | Profile-scoped Gateway `model.options` when ready with REST fallback, shared 60-second per-service cache and in-flight deduplication, model info, auxiliary assignments, MOA config and model assignment POST | `modelService.test.ts` covers routes, profile query and request bodies |
| `shared/src/types/models.ts` | `data/model/ModelOption.kt`, `ModelInfoResponse.kt`, `ModelAssignment.kt` | Provider/capability/usage, current model, auxiliary task and MOA wire types | TypeScript typecheck |
| `client/src/features/models/ModelsView.vue` | `ui/model/ModelScreen.kt`, `ModelViewModel.kt` | Provider search, main model picker with expensive confirmation, auxiliary overrides/reset and read-only MOA summary | CI build and unit tests; MOA editor and pinned persistence pending |


## Skills Hub

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/skills/skillsService.ts` | `data/remote/HermesApiService.kt` Hub methods | Profile-scoped search/sources/preview/scan/install/uninstall/update endpoints | `skillsService.test.ts` |
| `shared/src/types/skills.ts` | `data/model/Skill.kt`, `SkillHubPreviewResponse.kt` | Hub skill, installed entry, source, preview and scan DTOs | TypeScript typecheck |
| `client/src/features/skills/SkillsView.vue` | `ui/skills/components/HubBrowseView.kt`, `HubSkillCard.kt`, `SkillScanPresentation.kt`, `SkillScanViews.kt` | Featured/source landing, search, preview, scan findings/policy, install and update-from-Hub | CI build and tests; forced pre-scan gate not implemented |


## System host and gateway slice

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/system/systemService.ts` | `data/remote/HermesApiService.kt` System methods | GET `api/system/stats`, `api/status`, `api/portal`, `api/curator`; POST gateway start/stop/restart and curator run; PUT curator paused with `{ paused }` | `systemService.test.ts` covers exact read paths, HTTP methods and pause body |
| `shared/src/types/system.ts` | `data/model/SystemStatsResponse.kt`, `StatusResponse.kt`, `PortalResponse.kt`, `CuratorResponse.kt` | Nullable host metrics, gateway/platform status, portal features and curator configuration | TypeScript typecheck |
| `client/src/features/system/SystemView.vue` | `ui/system/SystemScreen.kt`, `SystemViewModel.kt`, Host/Portal/Curator/Gateway sections | Host metadata/resources, gateway state/platforms/actions, portal login/provider/features/subscription URL, curator status/pause/resume/run | CI typecheck/build and service tests; live dashboard and Android visual comparison pending |


## System admin controls

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/system/systemService.ts` | `data/remote/HermesApiService.kt` credential/checkpoint/hook methods | Credential GET/POST/DELETE with `api_key` body mapping; checkpoint GET and prune POST; hook GET/POST/DELETE (DELETE carries `{ event, command }`); action status GET with `lines=200` | `systemService.test.ts` asserts exact routes, methods, bodies and action-status query |
| `shared/src/types/system.ts` | `data/model/CredentialPoolResponse.kt`, `CheckpointsResponse.kt`, `HookResponse.kt`, `ActionStatusResponse.kt` | Credential provider/entry, checkpoint and hook/action status response types | TypeScript typecheck |
| `client/src/features/system/SystemView.vue` | `ui/system/components/CredentialsSection.kt`, `CheckpointsSection.kt`, `ShellHooksSection.kt`, `HookCreateDialog.kt`, `HookCard.kt` | Credential add/remove confirmations, redacted previews, checkpoint prune confirmation and async status polling, hook list/create/delete and approval warning | CI typecheck/build/tests; live backend and RTL comparison pending |


## System update and migration

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/system/systemService.ts` | `data/remote/HermesApiService.kt` update/migration methods | GET update check with `force`, GET durable receipt, POST update, GET gateway migration plan, POST migration start | `systemService.test.ts` covers exact paths, query and methods |
| `shared/src/types/system.ts` | `data/model/UpdateCheckResponse.kt`, `UpdateReceiptResponse.kt`, `GatewayMigration.kt` | Nullable update metadata/receipt and migration plan/profile/service/start DTOs | TypeScript typecheck; migration default normalization implemented |
| `client/src/features/system/SystemView.vue` | `HostSection.kt`, `GatewaySection.kt`, `SystemViewModel.kt`, `UpdateReceiptFormatting.kt` | Update check, conditional apply action and confirmation, tracked progress/action log, durable receipt highlights, migration preflight, blockers/notices, confirmation and tracked action | CI typecheck/build/tests; live backend and full progress-dialog visual parity pending |


## System diagnostics and maintenance actions

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/system/systemService.ts` | `data/remote/HermesApiService.kt` operations methods | POST doctor, security audit, prompt size, dump, config migrate and skills Hub update (empty JSON body) | `systemService.test.ts` verifies exact routes, methods and body |
| `shared/src/types/system.ts` | `data/model/DoctorResponse.kt`, `ActionResponse.kt`, `ActionStatusResponse.kt` | Doctor response and generic action status/log DTOs | TypeScript typecheck |
| `client/src/features/system/SystemView.vue` | `OperationsSection.kt`, `SystemViewModel.kt` | Six operation actions, doctor response success gate, async action polling, log tail and exit status | CI typecheck/build/tests; full Android action-progress dialog visual parity pending |


## System backup, restore and debug share

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/http/httpClient.ts` | Retrofit `@Streaming` download behavior and upstream auth/profile interceptors | Authenticated `requestStream` returns a response body without parsing/buffering it; profile scope and bearer/cookie auth are retained | Stream service test verifies a readable response body and profile query |
| `client/src/services/system/systemService.ts` | `HermesApiService.kt`, `ActionResponse.kt`, `DebugShareResponse.kt` | Backup POST with `{}`, download GET with archive query, multipart restore with `force=false`/file and active profile, debug-share POST with redact flag | Service tests assert route, method, query and multipart fields |
| `client/src/features/system/SystemView.vue` | `OperationsSection.kt`, `SystemViewModel.kt` | Backup creation, streamed file save with 404 retry, 100 MiB restore picker/confirmation/action tracking, redacted debug-share links/failures/copy | CI typecheck/build/tests; download requires browser File System Access API; upload progress indicator and fallback for unsupported browsers remain |


## MCP server management core

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/mcp/mcpService.ts` | `data/remote/HermesApiService.kt` MCP methods | GET server list/catalog/config; PUT enabled and complete saved MCP map for env edits; POST test/add/catalog install/OAuth start; GET OAuth flow; DELETE server/OAuth flow | `mcpService.test.ts` verifies route, method, JSON bodies, profile query and preservation of saved server fields |
| `shared/src/types/mcp.ts` | `data/model/McpServer.kt`, OAuth flow/cancel DTOs | Installed server, tool test, add request, catalog entry/env, install and OAuth flow DTOs | TypeScript typecheck |
| `client/src/features/mcp/McpServersView.vue`, `client/src/features/mcp/mcpImport.ts`, `client/src/features/mcp/mcpOAuthCoordinator.ts` | `McpServersScreen.kt`, `McpServersViewModel.kt`, AddServerSection/CatalogSection/ServerCard/McpDialogs, `McpJsonParser.kt`, `McpImportSummary.kt` | HTTP/STDIO add, installed filtering, test/test-all, delete, catalog, batch JSON import, environment add/remove via saved-config preservation, OAuth start/poll/cancel with captured service scope, generation ownership, serialized cleanup and failed-cleanup retry | Parser/service contract tests and coordinator tests; runtime WS status/health and exact Android visual parity are tracked separately |


## Toolset management

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/toolsets/toolsetsService.ts` | `HermesApiService.kt`, `Toolset.kt`, `ToolsetConfig.kt`, `EnvVarConfig.kt` | GET list/config; PUT enabled/provider/env; POST post-setup and env reveal; DELETE env key; GET action status | `toolsetsService.test.ts` verifies endpoint encoding, verbs, bodies and profile query |
| `shared/src/types/toolsets.ts` | `Toolset.kt`, `ToolsetConfig.kt`, `EnvVarConfig.kt`, `ActionStatusResponse.kt` | Toolset, provider, env var, setup result and action status DTOs | TypeScript typecheck |
| `client/src/features/toolsets/ToolsetsView.vue` | `ToolsetsScreen.kt`, `ToolsetDetailScreen.kt`, both ViewModels | Search/status filtering, optimistic toggle, provider choice, key save/reveal/hide/clear, Nous auth notice and post-setup log polling | CI typecheck/build/tests; detailed Material 3 parity and scope-generation fencing remain |

## Plugin management

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/plugins/pluginsService.ts` | `HermesApiService.kt`, `PluginManageRepository.kt`, `PluginRemovalRepository.kt` | REST installed/catalog reads, install, update with capability consent, enable/disable, visibility, rescan, provider save and env secret update; `plugins.manage` RPC list/remove/settings/update-all/auto-update | `pluginsService.test.ts` verifies REST routes and profile scope plus RPC action params |
| `shared/src/types/plugins.ts` | `PluginInfo.kt`, `PluginManageModels.kt` | Installed/catalog plugin DTOs, settings schema, server rows, update results, auto-update and update-all summaries | TypeScript typecheck |
| `client/src/features/plugins/PluginsView.vue` | `PluginsScreen.kt`, `CatalogPluginsView.kt`, `PluginDetailDialog.kt` | Installed/catalog tabs, search/tier/status filters, install, toggle, update consent, uninstall, visibility, update-all review, provider choices and schema-driven settings | CI typecheck/build/tests; exact Android visual parity and complete orphan plugin handling remain |

## Managed Files

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/files/filesService.ts` | Managed-file methods in `HermesApiService.kt` | GET `/api/files` and `/api/files/read`, POST `/api/files/mkdir`, multipart POST `/api/files/upload-stream`, DELETE `/api/files` | `filesService.test.ts` verifies encoded paths, folder body, multipart path/overwrite/file, delete body and 100 MiB rejection |
| `shared/src/types/files.ts` | `ManagedFile.kt` | Managed file entry, list/read/action, mkdir and delete DTOs | TypeScript typecheck |
| `client/src/features/files/FilesView.vue` | `FilesScreen.kt`, `FilesViewModel.kt` | Breadcrumbs, directory navigation, create folder, upload, download, file delete confirmation and scope-owned state reset when service changes | CI typecheck/build/tests; upload progress and browser streaming download remain platform differences |


## Kanban board and task core

| `client/src/services/kanban/kanbanEvents.ts` | `KanbanEventsClient.kt`, `KanbanSyncCoordinator.kt` | Board-scoped `api/plugins/kanban/events` WebSocket with token/ticket auth, `since` cursor replay, envelope parsing, exponential reconnect and auth/board-unavailable states | `kanbanEvents.test.ts` covers snake_case parsing, malformed frames, token URL scoping, event delivery, policy-close and cookie ticket minting |

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/kanban/kanbanService.ts` | `KanbanApiService.kt`, `KanbanTaskModels.kt`, `KanbanActivityModels.kt` | Board/task CRUD plus detail query, comments, activity, runs, worker logs, estimates, reassign/reclaim, links, inspection/termination, diagnostics, workflow filters/switch/export/import, attachment list/multipart upload/stream download/delete, active workers, specification, profiles, orchestration, projects and dispatcher REST contracts | `kanbanService.test.ts` covers task detail/query encoding, comments, logs, board filters/switch, multipart upload, stream download, worker/dispatcher and bulk partial-result payloads |
| `shared/src/types/kanban.ts` | `KanbanBoardModels.kt`, `KanbanTaskModels.kt`, `KanbanActivityModels.kt` | Typed board/task detail, comments, activity, diagnostics, links, child results, attachments, runs, worker logs, estimates, reassignment/reclaim, bulk and run inspection DTOs | TypeScript strict typecheck |
| `client/src/features/kanban/kanbanModel.ts` | `KanbanStatusConstraints.kt`, `KanbanViewModel.kt` | Runtime-owned target exclusions and exact per-status transition action matrix, plus case-insensitive task search | Unit tests cover locked targets, allowed transitions and search |
| `client/src/features/kanban/KanbanView.vue` | `KanbanScreen.kt`, `KanbanViewModel.kt`, `KanbanTaskScreen.kt`, `KanbanTaskViewModel.kt`, `KanbanSyncCoordinator.kt` | Board selection/create/rename/archive, task CRUD/status transitions, detail sections for overview/discussion/runs/activity/files, diagnostics/progress, estimates/reassign/reclaim, run inspection/termination, attachment UI, multi-select bulk move/assign/unassign/archive/delete with failed-task retention, board-scoped live event refresh with cursor replay/reconnect/fallback polling | CI typecheck/build/Docker smoke/unit tests; live dashboard/device behavior, dispatcher/orchestration UI, import/export UI, drag ordering and full Android visual parity remain |


## Messaging channel configuration

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/messaging/messagingService.ts` | `HermesApiService.kt` messaging routes | GET `/api/messaging/platforms`, PUT platform config, POST platform test/catalog install, POST `/api/gateway/restart`, profile-aware disconnect with `clear_env` | `messagingService.test.ts` verifies exact routes, verbs, JSON bodies, deduplicated credential keys and profile query |
| `shared/src/types/messaging.ts` | `MessagingPlatform.kt` | Platform/env/catalog/live-apply/test DTOs including relay flags, password metadata and expiry | TypeScript typecheck |
| `client/src/features/integrations/messagingModel.ts` | `ChannelsScreen.kt`, `MessagingLiveApply.kt`, `RelayChip.kt` | Slack credential validation, live verdict precedence, optimistic platform state, restart-pending calculation and relay ownership classification | Unit tests cover Slack token/member IDs and live/restart state behavior |
| `client/src/features/integrations/MessagingChannelsView.vue` | `ChannelsScreen.kt`, `PlatformCard.kt`, `ChannelsViewModel.kt` | Platform search/filter, toggles, field-driven configuration, test, disconnect/clear credentials, catalog install and restart banner | CI typecheck/build/tests; Telegram QR onboarding and gateway `platforms.changed` refresh remain |


## Account-level hosted connectors

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/connectors/accountConnectorsService.ts` | `AccountConnectorRepository.kt`, `Connectors.kt`, `ConnectionOperation.kt`, `WsMethods.kt` | Account-owner `connectors.list/connect/catalog/accounts/accounts.remove/tools/policy.get/policy.set`, operation status/wake and connection.respond; active profile attached only to source-allowlisted RPCs | Service tests assert RPC method, owner discriminator, profile, connect payload, allowlisted env response, optimistic policy revision and confirmed account removal |
| `client/src/features/integrations/accountConnectorsModel.ts` | `ConnectorParser.kt`, `ConnectionOperationParser.kt`, `ConnectorModels.kt` | Strict connector slug parsing, connected/status precedence, HTTPS-only authorization URL validation, account policy/layer parsing and secret default suppression | Unit tests cover status precedence, malformed lists, HTTPS URLs, secret fields and inherited tool tags |
| `client/src/features/integrations/AccountConnectorsView.vue` | `AccountConnectorsScreen.kt`, `AccountConnectorsViewModel.kt`, `ChatConnectionOperationDelegate.kt` | Connector catalog/list, account connections, connect/reconnect, OAuth launch/return wake, approval/skip env allowlist, tool listing/toggles, policy enable and disconnect confirmation | CI typecheck/build/tests; WebSocket event reducer, sequence-fenced exactly-once responses and full browser lifecycle parity remain |


## Credential Vault

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/vault/vaultService.ts` | `VaultRepository.kt`, `BillingVault.kt`, `WsMethods.kt` | `vault.sources`, `vault.list`, `vault.source.set`, `vault.unlock`, `vault.lock` RPC calls through the authenticated gateway | `vaultService.test.ts` asserts methods, bodies, gateway requirement and response parsing |
| `shared/src/types/vault.ts` | `VaultModels.kt` | Vault sources, item metadata, source-set, unlock and lock responses | TypeScript typecheck |
| `client/src/features/vault/VaultView.vue` | `VaultSection.kt`, `SettingsVaultViewModel.kt` | Source status, external manager toggles, unlock dialog with password clearing, individual/all lock actions, searchable safe item metadata | CI typecheck/build/tests; no credential values are fetched or exposed |


## Projects and workspaces

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/projects/projectsService.ts` | `ProjectsRepository.kt`, `ProjectsListParams.kt`, `ProjectsMutationParams.kt` | `projects.list`, `projects.discover_repos`, create/update/archive/delete, add/remove folder and set-primary RPCs | `projectsService.test.ts` asserts method names and exact params; active profile is attached by gateway profile decorator |
| `shared/src/types/projects.ts` | `ProjectModels.kt` | Project/folder/archive/color and discovered repository DTOs | TypeScript typecheck |
| `client/src/features/projects/ProjectsView.vue` | `ProjectsScreen.kt`, `ProjectsViewModel.kt` | Active/archived filters, search, create/edit, color selection, folder association and primary folder, archive/restore/delete, repository suggestions | CI typecheck/build/tests; remote folder picker and change-event refresh remain pending |


## Hosted rooms

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/hostedRooms/hostedRoomsService.ts` | `HostedRoomsSource.kt`, `contract/HostedRooms.kt` | `groups.capabilities`, `groups.list`, `groups.state`, `groups.log`; protocol-v2 required methods/features and explicit profile parameter | `hostedRoomsService.test.ts` asserts capability contract and exact RPC payloads |
| `shared/src/types/hostedRooms.ts` | `HostedRoomModels.kt` | Hosted-room capabilities, roster, snapshot, driver, events and log page DTOs | TypeScript typecheck |
| `client/src/features/hostedRooms/HostedRoomsView.vue` | `HostedRoomsScreen.kt`, `HostedRoomsViewModel.kt` | Read-only room list/detail, member roster, driver state, context summary and event log; groups.changed broadcast dedupe/room targeting and visible-tab adaptive polling | CI typecheck/build/tests; send/retry/stop/approval/context mutation flows remain pending |


## Bot roster

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/bots/botRosterService.ts` | `ProfilesConfigureParams.kt`, `WsMethods.kt`, `BotsViewModel.kt` | Writes `profiles.configure` for `hermes-bots` identity metadata, selected bot group membership and the default profile `hermes-bots-groups` snapshot/tombstones | `botRosterService.test.ts` asserts exact RPC method and params |
| `client/src/features/bots/BotsView.vue` | `BotsScreen.kt`, `BotsViewModel.kt`, `EditBotBottomSheet.kt` | Bot list, search, active state, local hidden profiles, profile switching, create/edit/delete, avatar shape/color, group creation/disband, membership overview and snapshot tombstone filtering | CI typecheck/build/tests including group membership/snapshot/tombstone contract coverage; full group chat messaging remains pending |


## Chat session model switching

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/features/chat/slashCommands.ts` | `SlashCommandDispatcher.kt` | `/model` is a dedicated route; it is never sent to generic `slash.exec` or `command.dispatch` | Slash routing tests cover bare and argument forms |
| `client/src/features/chat/chatService.ts` | `ChatModelSwitchDelegate.kt`, `WsMethods.kt` | Sends `config.set` with `key=model`, original model spec, runtime `session_id`, and only includes `confirm_expensive_model=true` after explicit user confirmation | Service tests assert method, exact params, and malformed response rejection |
| `client/src/features/chat/ChatView.vue`, `client/src/features/chat/modelSwitchState.ts` | `ModelPickerDialog.kt`, `ChatModelSwitchDelegate.kt` | Bare `/model` opens provider/model picker; typed specs and reset call the dedicated model config RPC; gateway cost confirmation is shown before confirmed retry; older gateways that echo the literal `reset` command are not allowed to overwrite the current model label | CI typecheck/build/tests; pinned models are shown in a dedicated section with per-model toggles and browser storage using one app-wide preference key; Android app-wide local ServerStore parity is implemented; per-model capability labels, collapsible provider groups, provider-aware search, provider-wide low-quota/cooldown chips, and the profile-wide Daybreak config lifecycle are also ported. Shared WS catalog store/fallback semantics and rollback of optimistic picker state remain pending |


## Chat side questions

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/features/chat/slashCommands.ts` | `SlashCommandDispatcher.kt` | `/btw` is intercepted and never submitted as a normal prompt or generic slash command | Slash tests cover argument and bare usage form |
| `client/src/features/chat/chatService.ts` | `SessionMisc.kt`, `RpcMethod.kt` | Sends `prompt.btw` with `session_id` and trimmed `text`; receives optional `task_id` | Service tests verify exact wire contract and invalid input/response handling |
| `client/src/services/gateway/eventParser.ts`, `client/src/features/chat/ChatView.vue` | `EventParser.kt`, `WsEvent.kt`, `ChatWsEventReducer.kt`, `SideQuestionSheet.kt` | Handles `btw.complete` by task/session and renders question, loading, answer, error and copy state in a separate sheet; does not append to chat transcript | Event parser test verifies task ID, question and trimmed answer; CI validates build/tests |


## Chat update command

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/features/chat/slashCommands.ts` | `SlashCommandDispatcher.kt` | `/update` is intercepted and never sent to the slash worker or prompt endpoint | Slash tests cover case-insensitive command routing |
| `client/src/features/chat/ChatView.vue` | `ChatViewModel.kt` update flow and shared ActionProgressDialog | Confirmation, server update start, action status polling with bounded consecutive failure handling, log tail and update receipt follow-ups | CI typecheck/build/Docker smoke/unit tests |
| `client/src/App.vue` | Android shared REST service usage | Passes the profile-scoped `HermesSystemService` into ChatView | Existing System service contract tests cover update routes |


## Chat context compression

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/features/chat/slashCommands.ts` | `SlashCommandDispatcher.kt` | `/compress` and `/compact` are routed to the dedicated handler, not generic slash dispatch | Slash tests cover both aliases and focus topic |
| `client/src/features/chat/chatService.ts`, `client/src/services/gateway/gatewaySocket.ts` | `SessionMisc.kt`, `RpcMethod.kt`, `ChatViewModel.kt` | `session.compress` uses runtime session ID, optional `focus_topic` and a 300-second request timeout | Service tests verify exact payload and timeout; socket tests verify explicit timeout behavior |
| `client/src/features/chat/ChatView.vue` | `ChatViewModel.kt` compression result handler | Handles preview/no-op without replacing history; resumes returned target session; applies returned canonical messages when row IDs are complete or refreshes REST transcript otherwise; reports compression summary | CI typecheck/build/Docker smoke/unit tests; local Room persistence barrier and context usage refresh remain platform-specific gaps |


## Credential Vault prompts in chat

| Android source | Web implementation | Ported contract |
|---|---|---|
| `ChatCredentialPromptsDelegate.kt`, `ChatDialogs.kt`, `VaultPromptCards.kt` | `ChatView.vue`, `eventParser.ts`, `gatewaySocket.ts` | Inline vault unlock/save-login/MFA prompts plus masked sudo-password and secret-value prompts; legacy notification replies use the source RPC methods, modern `approval`, `sudo`, `secret`, and `vault.*` server requests preserve the gateway JSON-RPC ID for same-ID responses; empty-value dismissal unblocks the turn; expiry and request.cancel clear only matching prompt state; session changes clear secret inputs |
| `EventParser.kt`, `WsEvent.kt`, `WsMethods.kt` | `eventParser.ts`, `gateway/methods.ts` | Parses sudo/secret/vault notification fields and normalizes modern JSON-RPC server requests into the same event shape; sends legacy `sudo.respond`, `secret.respond`, `vault.unlock.respond`, `vault.save_login.respond`, and `vault.code.respond` RPC payloads or same-ID JSON-RPC responses |
| `ChatCredentialPromptsDelegateTest.kt`, `VaultPromptCardsTest.kt` | `eventParser.test.ts` | Parser contract coverage added; manual gateway integration and UI interaction regression remain required |


## Chat voice-note capture and transcription

| Android source | Web implementation | Ported behavior and platform differences |
|---|---|---|
| `VoiceNoteRecorder.kt`, `ChatMediaLaunchers.kt`, `VoiceNoteRecordingPanel.kt` | `ChatView.vue` | Browser MediaRecorder capture; chooses a supported WebM/Opus, Ogg/Opus or MP4 MIME type; minimum 500 ms, maximum 120 seconds; explicit stop, auto-stop and disposal cancellation. No Android hold-to-record gesture or microphone level meter. |
| `VoiceNoteRepository.kt`, `AudioTranscription.kt`, `HermesApiService.kt` | `HermesAudioService`, `shared/src/types/audio.ts` | POST `api/audio/transcribe` with `data_url` and `mime_type`, profile query scope and configured REST auth; 25 MiB payload guard; no automatic replay of transcription POST; result inserted into editable composer draft. |


## Chat speech dictation

| Android source | Web implementation | Ported behavior and platform differences |
|---|---|---|
| `SpeechInputHelper.kt`, `ChatMediaLaunchers.kt` | `speechInput.ts`, `ChatView.vue` | Uses `SpeechRecognition` or `webkitSpeechRecognition` when exposed by the browser; selects the browser locale, collects final results and appends them to the editable draft; stop/cancel on session change and component disposal. Unsupported browsers receive an explicit message; browser speech recognition may use browser/vendor services and is not guaranteed to be on-device. |


## MCP runtime health and tool schema overhead

| `client/src/features/mcp/mcpRuntime.ts` | `data/ws/McpRuntimeStatusDecoder.kt`, `ui/mcp/McpHealthStatus`, `ui/mcp/McpTokenEstimator` | Decode `mcp.servers.status` rows, distinguish missing runtime evidence from an empty list, skip malformed rows, apply authoritative health precedence including `needs_auth`, and estimate token overhead as sum of `ceil(schema_chars / 4)` | `mcpRuntime.test.ts` covers malformed/missing payloads, duplicate names, auth/connected/connecting/disabled/failed/configured/lazy states and token formatting |
| `client/src/features/mcp/McpServersView.vue`, `client/src/App.vue` | `McpServersViewModel.loadServers`, `McpServersStatusParams`, `ServerCard.kt` | Request `mcp.servers.status` over Gateway RPC; active profile is injected by the existing upstream method allowlist; refresh runtime evidence when the gateway becomes ready; render health and token-overhead badges | Gateway socket profile test plus MCP runtime decoder/health tests; event-driven refresh remains pending |

## Chat command and sandbox approvals

| Android source | Web implementation | Ported contract |
|---|---|---|
| `ChatApprovalsDelegate.kt`, `SandboxApprovalCard.kt`, `ApprovalKind.kt` | `ChatView.vue` | Inline command/folder/site approval cards; backend-provided once/session/always/deny choices; permanent allow requires a second confirmation; sandbox deny may include a reason; duplicate prompts are suppressed |
| `Approvals.kt`, `EventParser.kt`, `WsMethods.kt` | `eventParser.ts`, `gateway/methods.ts`, `ChatView.vue` | Validates sandbox path/host before display; sends `approval.received` acknowledgement for legacy requests; replays `approval.pending` after session resume and after legacy response; sends `approval.respond` with session, choice, all=false and request ID, or a same-ID JSON-RPC result when supplied |


## Profile lock persistence

| Web target | Android source | Ported behavior | Verification |
|---|---|---|---|
| `client/src/services/profiles/profileLockStore.ts` | `ProfileLockStore.kt` | Device-local policy storage; malformed or unavailable storage fails closed; writes are read back before success; failed writes attempt to restore the prior record. Browser extension pins the exact dashboard endpoint. This is a local UI restriction, not server authorization. | `profileLockStore.test.ts` covers reload recovery, endpoint validation, corrupt records, unavailable storage, failed writes, unlock-write failure and read-back mismatch. |


## Kanban task detail REST contracts

| Web target | Android source | Ported contract | Verification |
|---|---|---|---|
| `client/src/services/kanban/kanbanService.ts` | `KanbanApiService.kt`, `KanbanTaskModels.kt`, `KanbanActivityModels.kt` | Task detail GET with board and run-state filters; comment POST; reassign/reclaim; worker log; estimate; parent/child task link; run detail/inspection/termination; board workflow filters/switch/export/import; attachment list/multipart upload/stream download/delete; active workers, specification, profiles, orchestration, projects and dispatcher | `kanbanService.test.ts` covers task-detail query encoding, comment payload, worker-log tail, encoded task IDs, board filters/switch, multipart file transport, stream download and worker/dispatcher routes |
| `shared/src/types/kanban.ts` | `KanbanTaskModels.kt`, `KanbanActivityModels.kt` | Task detail, comments, activity events, diagnostics, links, child results, attachments, runs, worker logs, estimates and run inspection DTOs | TypeScript strict typecheck; live Dashboard contract verification remains pending |


## Live Voice Mode — post-baseline upstream addition

| Upstream Android source | Web target | Status and platform boundary |
|---|---|---|
| `data/model/VoiceLiveModels.kt`, `data/repository/VoiceLiveRepository.kt`, `data/repository/VoiceLiveGrantCache.kt`, `data/remote/HermesApiService.kt` | Planned `shared/src/types/voiceLive.ts`, `client/src/services/audio/voiceLiveService.ts` | ANALYZED only. Source REST contracts are status, session creation, release and Gemini model listing; the gateway owns vendor credentials and mints one-use grants. No live-voice web service exists yet. |
| `voice/live/GptLiveWebRtcTransport.kt`, `GeminiLiveTransport.kt`, `RealtimeSocketTransport.kt`, `RealtimeSocketVendors.kt`, `VoiceLiveTransport.kt`, `VoiceLiveTransportFactory.kt` | Planned browser WebRTC/WebSocket transport adapters | NOT IMPLEMENTED. Browser media APIs are potential transport equivalents; vendor wire framing, audio codecs, delegation lifecycle, transcript ordering and grant expiry must be ported from source before use. |
| `ui/chat/ChatVoiceLiveDelegate.kt`, `ui/chat/components/VoiceLiveSheet.kt`, `VoiceLiveOrb.kt`, `VoiceLiveFloatingPill.kt`, `voice/audio/CallAudioRouter.kt`, `VoiceLiveCallService.kt` | Planned `client/src/features/chat/VoiceLivePanel.vue` and browser audio controller | NOT IMPLEMENTED. Browser foreground tab calls can be supported, but Android microphone foreground service, notification controls, background call lifetime and native audio-route selection cannot be claimed as equivalent. |

### Profile builder localization

`client/src/features/profiles/ProfileBuilderView.vue` uses `profileBuilderLocale.ts` for English/Arabic presentation strings. `ProfilesView.vue` forwards the application locale to the builder, and `App.vue` supplies the currently selected locale. `ProfileBuilderView.test.ts` covers the Arabic five-step navigation and MCP server controls. The localized labels do not imply that the wider Profiles screen or every profile-management dialog has been translated.

### Profile management localization

`ProfilesView.vue` uses `profilesLocale.ts` for English/Arabic screen copy and passes the selected locale through to `ProfileBuilderView.vue`. `ProfilesView.test.ts` verifies the Arabic header, actions, and empty state. `profilesLocale.ts` is presentation-only; profile operations continue to use the existing Hermes profile service contracts.
