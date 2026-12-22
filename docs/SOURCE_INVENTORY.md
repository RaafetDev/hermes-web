# Android source inventory

**Pinned baseline:** `Hy4ri/hermes-mobile@e08fedf5532fecc3ffda0dad072de21c646caefb` (Hermes Mobile 4.5.1).

## Complete file inventory

- `docs/UPSTREAM_FILE_INDEX.md` enumerates all **1,540 blobs** in the pinned recursive source tree (1,773 total tree/blob entries).
- The pinned tree contains **756 Kotlin source files** under the application source subtree.
- Current per-file content-review states in the index: **27 ANALYZED**, **51 PARTIAL**, **1,462 NOT_ANALYZED**.
- These counts are intentionally conservative: path indexing is not semantic review, and no file is considered ported solely because a web destination is listed.

## Android profile-lock security contract

- `profilelock/ProfileLock.kt` owns the observable lock state, 4–8 digit PIN policy, salted PBKDF2-HMAC-SHA256 derivation (120,000 iterations, 256-bit output), constant-time comparison, five-attempt lockout with a 30-second cooldown, destination allowlist, active-profile and connection restrictions, global `config.set` RPC denial, and slash-command allowlist with persistent-scope flag denial.
- `profilelock/ProfileLockStore.kt` stores only the salt and derived hash with the target and failure counters. It treats malformed, missing, or wrongly typed persisted state as an enabled unreadable policy (fail closed), commits synchronously before reporting success, and attempts to restore the previous in-memory preference map after a failed commit.
- `profilelock/ProfileLockUi.kt` provides set/unlock dialogs, PIN masking and numeric input, status card and locked landing content. It switches to the target profile before enabling the lock, performs hashing off the UI thread, shows remaining attempts/cooldown, and refuses to dismiss dialogs during a pending operation.
- `ProfileLockTest.kt`, `ProfileLockNavigationTest.kt`, and `FakeSharedPreferences.kt` cover PIN validation, salted-hash storage, target restrictions, protected navigation/deep links, RPC and slash-command policy, persistence/restart, fail-closed unreadable state, failed commits, and cooldown behavior.
- Web counterparts: `client/src/services/profiles/profileLockPolicy.ts`, `profileLockStore.ts`, `profileLockRuntime.ts`, `ProfileLockPanel.vue`, `App.vue`, and `ChatView.vue`. The browser currently enforces the lock in shell navigation, dashboard endpoint/profile switching and slash-command submission. `HermesGatewaySocket.sendRpc` applies `allowsProfileLockRpc` at the shared RPC send boundary, blocking global `config.set` while preserving session-scoped writes; `gatewaySocket.test.ts` verifies both paths. `App.vue` also synchronizes lock state through the browser storage event and re-applies the locked profile/endpoint when another tab changes the policy. Remaining parity gaps are browser end-to-end security/reload tests and complete DataScope fencing across every REST and non-Gateway mutation path. The lock remains a device-local browser restriction, not server-side authorization.
- Review state: all six listed Android profile-lock source/test files are now `ANALYZED`; the feature itself remains `PARTIAL` pending the shared-RPC enforcement and browser end-to-end tests.

## Device-local agent display name contract

- `data/local/AgentDisplayName.kt` stores a custom display label per connection ID and server profile, independently from the server-side profile name. Resolution is custom label, then server profile name, then `Hermes` for the default/empty profile. Names are trimmed and limited to 40 characters; saving a blank value removes the override. Renaming a server profile migrates the custom label to the new profile key; deleting a profile clears its custom label.
- `ui/profiles/AgentNameDialog.kt` exposes the custom label editor from each profile's overflow menu. It initializes from the current connection/profile key, uses the resolved fallback as placeholder, and saves locally without making a server API request.
- Web parity gap: `ProfilesView.vue` currently has no agent-name editor or connection/profile-scoped local store, and the chat shell does not yet resolve this display label. Do not confuse this label with profile rename or bot identity metadata. The feature remains unported.
- Review state: `AgentDisplayName.kt` and `AgentNameDialog.kt` are `ANALYZED`; `ProfilesScreen.kt` is `PARTIAL` after reviewing the profile card/overflow-menu sections; `ProfilesViewModel.kt` remains `PARTIAL`.

## Reviewed responsibility inventory

## Profile creation skill-selection contract

- `ui/profiles/components/ProfileBuilderView.kt` and `SkillsStep.kt` have now been reviewed in full for the builder flow: five steps (identity, model, skills, MCP, review), name validation against `^[a-zA-Z0-9_-]+# Android source inventory

**Pinned baseline:** `Hy4ri/hermes-mobile@e08fedf5532fecc3ffda0dad072de21c646caefb` (Hermes Mobile 4.5.1).

## Complete file inventory

- `docs/UPSTREAM_FILE_INDEX.md` enumerates all **1,540 blobs** in the pinned recursive source tree (1,773 total tree/blob entries).
- The pinned tree contains **756 Kotlin source files** under the application source subtree.
- Current per-file content-review states in the index: **25 ANALYZED**, **50 PARTIAL**, **1,465 NOT_ANALYZED**.
- These counts are intentionally conservative: path indexing is not semantic review, and no file is considered ported solely because a web destination is listed.

## Android profile-lock security contract

- `profilelock/ProfileLock.kt` owns the observable lock state, 4–8 digit PIN policy, salted PBKDF2-HMAC-SHA256 derivation (120,000 iterations, 256-bit output), constant-time comparison, five-attempt lockout with a 30-second cooldown, destination allowlist, active-profile and connection restrictions, global `config.set` RPC denial, and slash-command allowlist with persistent-scope flag denial.
- `profilelock/ProfileLockStore.kt` stores only the salt and derived hash with the target and failure counters. It treats malformed, missing, or wrongly typed persisted state as an enabled unreadable policy (fail closed), commits synchronously before reporting success, and attempts to restore the previous in-memory preference map after a failed commit.
- `profilelock/ProfileLockUi.kt` provides set/unlock dialogs, PIN masking and numeric input, status card and locked landing content. It switches to the target profile before enabling the lock, performs hashing off the UI thread, shows remaining attempts/cooldown, and refuses to dismiss dialogs during a pending operation.
- `ProfileLockTest.kt`, `ProfileLockNavigationTest.kt`, and `FakeSharedPreferences.kt` cover PIN validation, salted-hash storage, target restrictions, protected navigation/deep links, RPC and slash-command policy, persistence/restart, fail-closed unreadable state, failed commits, and cooldown behavior.
- Web counterparts: `client/src/services/profiles/profileLockPolicy.ts`, `profileLockStore.ts`, `profileLockRuntime.ts`, `ProfileLockPanel.vue`, `App.vue`, and `ChatView.vue`. The browser currently enforces the lock in shell navigation, dashboard endpoint/profile switching and slash-command submission. `HermesGatewaySocket.sendRpc` applies `allowsProfileLockRpc` at the shared RPC send boundary, blocking global `config.set` while preserving session-scoped writes; `gatewaySocket.test.ts` verifies both paths. `App.vue` also synchronizes lock state through the browser storage event and re-applies the locked profile/endpoint when another tab changes the policy. Remaining parity gaps are browser end-to-end security/reload tests and complete DataScope fencing across every REST and non-Gateway mutation path. The lock remains a device-local browser restriction, not server-side authorization.
- Review state: all six listed Android profile-lock source/test files are now `ANALYZED`; the feature itself remains `PARTIAL` pending the shared-RPC enforcement and browser end-to-end tests.

## Reviewed responsibility inventory

, optional provider/model, local skill selection by `Skill.name`, Hermes Hub search/add/remove by `HubSkill.name`, and an MCP form that accepts `stdio` or `sse` with comma-separated stdio arguments. The builder review shows the selected local skill count, but the final request does not include those selected names.
- `app/src/main/java/com/m57/hermescontrol/ui/profiles/components/ProfileBuilderView.kt` collects local skill selections and displays the selected count in its review step. Its final `CreateProfileRequest` currently sets `no_skills = true` when default skills are disabled but does not pass the selected local names as `keep_skills`. The same builder's MCP dialog defaults to `sse`, supports only `sse` and `stdio`, and parses stdio arguments by comma. Its `SkillsStep` stores `HubSkill.name` when adding a Hub result, whereas the web builder prefers `HubSkill.identifier` with `name` fallback. The Android model contains both fields; the request serialization fixture uses slash-qualified hub skill strings, but the accepted identity has not been validated against a live Dashboard.
- `data/model/Profile.kt` defines nullable `keep_skills` and `no_skills` request fields. `app/src/test/java/com/m57/hermescontrol/data/model/CreateProfileRequestTest.kt` verifies that `keep_skills` is serialized when supplied, omitted when null, and remains distinct from `no_skills`.
- The web builder currently submits selected local names as `keep_skills`. This is a documented divergence between the Android builder call site and the Android request-model contract, not a verified Android behavior. The profile-builder feature remains `IMPLEMENTATION_IN_PROGRESS` until the intended semantics are reconciled.


The following sections record reviewed source responsibilities, related web modules, protocol dependencies and current porting boundaries. The complete file index remains the authoritative exhaustive path list.

## Gateway event replay and sequence lifecycle

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `data/ws/ReplayTracker.kt`, `data/ws/RpcChannel.kt`, `data/ws/contract/SessionEventsSince.kt` | Per-session sequence watermarks, duplicate suppression, replay through `session.events.since(session_id,last_seen)`, synchronous live-event hold during replay, ordered drain, epoch/truncation/failure resync and deleted-session cleanup | `client/src/services/gateway/replayTracker.ts`, `gatewaySocket.ts`, `eventParser.ts`, `client/src/features/chat/ChatView.vue` | IMPLEMENTED for sequence deduplication, reconnect replay after the owner supplies a fresh ticket, hold/drain ordering, `gateway.ready.replay_epoch`, and active-chat authoritative transcript resync; automatic reconnect, deleted-session integration and live Gateway verification remain pending |

## Chat slash command routing

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/chat/SlashCommandDispatcher.kt` | Pure slash-command classification; `/undo` is intercepted and sent to the dedicated `command.dispatch` RPC, not `slash.exec` or `prompt.submit`; `/fork` and `/branch` use `session.branch_whole` with `session.branch` fallback only on JSON-RPC method-not-found | `client/src/features/chat/slashCommands.ts`, `ChatView.vue`, `chatService.ts` | PARTIAL; `/undo` routes directly with the active runtime session and exact name/argument; multi-turn undo asks for confirmation, then refreshes transcript and session list. `/fork`/`/branch` call `session.branch_whole`, fall back only on `-32601`, preserve runtime vs stored IDs and switch to the new branch. Other dedicated Android commands remain pending |
| `ui/chat/ChatViewModel.kt` reasoning slash path and `ChatModelSwitchDelegate.kt` capability rules | Parse `--global`/`--session` aliases; `config.get` for bare status; `config.set` for effort and display settings; reject only explicit unsupported-model capability values | `client/src/features/chat/slashCommands.ts`, `ChatView.vue`, `App.vue` | PARTIAL; bare status, effort/display config writes, scope flags and explicit reasoning/disable capability checks are ported; acknowledged model-switch pending state and context-usage refresh parity remain pending |
| `ui/chat/ChatViewModel.kt` | Undo dispatch and prefill/result handling | `client/src/features/chat/ChatView.vue` | PARTIAL; returned slash result types use the existing result handler; transcript refresh follows the undo RPC |

## Chat attachment storage and transport

- Android represents pending attachments with content URIs and can reopen those sources while preparing a send. The web port uses browser `File` objects from the file picker.
- Small attachments (up to the pinned Android 10 MiB inline limit) use the corresponding gateway JSON-RPC attach methods. Larger files use the managed-files multipart upload route; larger images use the chat image-upload route.
- Browser `File` bytes are persisted as original `Blob` snapshots in a separate origin-scoped IndexedDB store before attachment RPCs. Pending receipts keep the matching file metadata and per-image `sendOriginal` choice; exact transcript reconciliation or receipt discard removes the bytes, and startup prunes orphaned snapshots. After reload, explicit retries restore the original files and reapply the saved image-preparation choice. UNKNOWN/ACCEPTED sends are never retried automatically; duplicate-risk confirmation is required. No credentials are stored with attachment bytes.
- Android streams large image Base64 data through Okio. The current browser image staging path builds a data URL in memory; large non-image files use browser-managed multipart FormData.
- `ChatServerMessageMapper.kt`, `UserImageAttachments.kt`, `HostMediaExtractor.kt`, `HostMediaAttachments.kt`, `MediaTypes.kt`, `GatewayFileClient.kt` and their tests define REST user-image and assistant `MEDIA:` hydration, media classification, offsets, and authenticated download/stream URLs. Web counterparts are `client/src/services/sessions/messageAttachments.ts`, `sessionService.ts` and `client/src/features/chat/ChatView.vue`; parser, URL-routing and display regression tests cover the port. `ImageUploadPreparer.kt`, `ImageUploadPolicyTest.kt`, `ImageUploadPreparerTest.kt`, `AttachmentOriginalChoiceTest.kt`, `Attachment.kt` and `ChatAttachmentsDelegate.setSendOriginal` define per-image original selection and photo optimization. The web counterpart is `client/src/features/chat/imageUploadPreparation.ts`; tests cover the allowlist, APNG/malformed fallbacks, small/original preservation, 2048 px resizing, JPEG quality, PNG preservation and saved retry choice. Browser HEIC/HEIF codec support and live Dashboard uploads remain platform-dependent/unverified.


## Live Voice broker groundwork from the newer upstream

| Upstream file | Responsibility | Web target | Status |
|---|---|---|---|
| `data/model/VoiceLiveModels.kt`, voice-live methods in `HermesApiService.kt` | Broker status, session creation, release, Gemini model catalogue, engine contracts and single-use grants | `shared/src/types/*`, `client/src/services/audio/voiceLiveService.ts` | Profile-scoped broker REST contracts and response validation are implemented and tested |
| `data/repository/VoiceLiveGrantCache.kt` | Prewarm only supported engines, bind grants to history, enforce per-engine TTL, consume once and clear on scope/config changes | `client/src/services/audio/voiceLiveGrantCache.ts` | One-use profile-pinned cache and TTL/history tests are implemented |
| `voice/live/*`, `voice/audio/*`, `ui/chat/ChatVoiceLiveDelegate.kt`, `ui/chat/components/VoiceLiveSheet.kt` | WebRTC/vendor WebSocket transports, audio routing, call lifecycle, transcript/reply delegation and call controls | No web transport or active-tab call UI yet | NOT PORTED; browser media transport, call UI, active-tab ownership, interruption handling and cleanup remain required |

## Prompt suggestions from the newer upstream

| Upstream file | Responsibility | Web target | Status |
|---|---|---|---|
| `data/ws/WsEvent.kt`, `EventParser.kt` | Parse `prompt.suggestion` with non-empty text, `turn_id` and optional session identity | `client/src/services/gateway/eventParser.ts` | Parsed and covered by gateway event tests |
| `ui/chat/ChatViewModel.kt` | Accept only when the event belongs to the current session, the main turn is idle, and `turn_id` matches the latest completed turn; clear on new turn, user draft/send or session change | `client/src/features/chat/promptSuggestion.ts`, `ChatView.vue` | Acceptance/visibility policy is unit-tested and wired to chat lifecycle |
| `ui/chat/components/ChatComposer.kt` | Show a dismissible suggestion card only while connected/ready and composer is empty; tapping fills the draft and never auto-sends | `client/src/features/chat/ChatView.vue` | Tap-to-fill and dismiss controls added; browser interaction/E2E verification pending |

## Session project grouping

| Upstream file | Responsibility | Web target | Status |
|---|---|---|---|
| `ui/sessions/SessionProject.kt` | Resolve a session to the deepest active project folder, falling back to repo-root/cwd leaf; normalize Windows path comparison; group and filter rows with Home last | `client/src/features/sessions/sessionProject.ts`, `SessionHistoryView.vue` | Project resolution, path-aware filters, project grouping and collapsible headers are implemented |
| `data/model/ProjectInfo.kt`, `ui/sessions/SessionsViewModel.kt`, projects gateway methods | Load named projects and maintain project filter/group state | `client/src/services/projects/projectsService.ts`, `App.vue`, `SessionHistoryView.vue` | Active profile project list is loaded from the existing Gateway projects service; component tests cover filter/group interactions and helper tests cover path/grouping rules |

## Session history profile-scope fencing

| Upstream file | Responsibility | Web target | Status |
|---|---|---|---|
| `ui/sessions/SessionsViewModel.kt` | Cancel/invalidate in-flight history, search and transcript reads when the active DataScope/profile changes; prevent stale responses from updating the new scope | `client/src/features/sessions/SessionHistoryView.vue` | Each async request captures the service instance and scope generation; profile changes clear old rows/transcripts and start a fresh history load |
| Session history scope regression | Verify a slow old-profile response cannot replace the new profile's rows | `client/src/features/sessions/SessionHistoryView.test.ts` | Component regression test passes in GitHub Actions |

## Cron live refresh

| Upstream file | Responsibility | Web target | Status |
|---|---|---|---|
| `data/ws/ChangeEvents.kt` (`CRON = cron.changed`) and `data/ws/EventParser.kt` | Notify active clients when scheduled jobs change | `client/src/App.vue`, `client/src/features/cron/CronJobsView.vue` | App forwards the source-defined event to a refresh key; the Cron view coalesces refreshes while a request is in flight and ignores responses from a replaced profile service |
| `CronJobsViewModel.kt`, `data/local/SwrCache.kt` | Refresh job list without overlapping requests, fence stale profile scope and cache list state for five minutes with a 50-entry LRU bound, scoped to the authenticated endpoint/profile service instance | `client/src/features/cron/CronJobsView.vue`, `client/src/services/cron/cronService.ts`, `client/src/services/cron/cronJobsCache.ts` | Component tests cover event-refresh coalescing, profile-switch response fencing and stale cache hydration; cache unit/service tests cover TTL, LRU, profile isolation and mutation invalidation |

## Configuration editor

| Upstream file | Responsibility | Web target | Status |
|---|---|---|---|
| `ui/config/ConfigScreen.kt` | Form/YAML modes, category tabs, search, field widgets, dirty indicators, reset and save actions | `client/src/features/config/ConfigView.vue` | IMPLEMENTATION_IN_PROGRESS; schema-driven form, filtered closed-world searchable-select combobox, YAML editor and component tests added; full UI/E2E parity pending |
| `ui/config/ConfigViewModel.kt` | Parallel config/schema/default loading, scope-generation fencing, dot-path edits, nested changesets, save/reload, raw YAML operations | `client/src/services/config/configService.ts` and `ConfigView.vue` | Core API/mapping flow ported; component requests are fenced against service/profile changes and edits made during a save are retained; component tests now cover form edits surviving a YAML save; broader browser E2E verification remains pending |
| `ui/config/ConfigFormData.kt` | Flatten nested objects, identify schema-uncovered values, stable value rendering and query matching | `client/src/services/config/configService.ts` | Flattening, uncovered-path classification and nested changeset mapping are unit-tested |
| `data/model/Config.kt` | Config schema field metadata, category order, raw YAML response and update payload contracts | `shared/src/types/config.ts` | Types added from source contracts |
| `data/remote/HermesApiService.kt` | GET config/schema/defaults/raw and PUT config/raw endpoints | `client/src/services/config/configService.ts` | Source-defined methods and profile scope are covered by service tests |

The web form supports schema-declared boolean, select, searchable select, number, string, object and list fields. Paths not covered by the schema remain read-only, matching Android. The raw YAML editor uses the dedicated `/api/config/raw` contract; structured form saves use `PUT /api/config` with nested JSON changes. No local YAML parser or invented endpoint is introduced.

## Saved dashboard connections

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/connect/ConnectScreen.kt`, `ConnectViewModel.kt` | Endpoint entry, validation, auth probing and connect flow | `client/src/App.vue`, `client/src/features/connections/ConnectionsView.vue` | Endpoint selection and auth probe are present |
| `ui/settings/components/ConnectionSection.kt` | List, add, edit, delete and switch named server profiles | `client/src/features/connections/ConnectionsView.vue` | CRUD/switch UI added; browser tests and live multi-server verification pending |
| `data/config/ConnectionProfile.kt`, `ServerStore.kt`, `ServerStoreState.kt` | Stable profile identity, endpoint persistence and active selection | `shared/src/types/connections.ts`, `client/src/services/connections/connectionProfiles.ts`, `client/src/App.vue` | URL-only profile persistence and active endpoint restoration are tested; credentials are deliberately not persisted in browser storage |

The browser adaptation stores only ID/name/normalized base URL. Switching endpoints clears in-memory credentials and requires authentication again. Android's encrypted per-profile credentials and custom headers are not represented as if they were ported.

## Landing and onboarding

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/landing/LandingScreen.kt`, `ui/common/AppLanguageMenu.kt` | First-run landing, app language, connection/login actions and locked state | `client/src/App.vue` Overview, `ConnectionsView.vue`, `ProfileLockPanel.vue` | PARTIAL: theme/mode/direction, endpoint/auth and profile-lock surfaces exist; language localization and exact landing composition remain pending |

## Notifications and background connection

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `notification/NotificationDeliveryCoordinator.kt`, `BackgroundConnectionPolicy.kt`, `BackgroundConnectionController.kt`, `ChatNotificationService.kt` | Durable notification delivery, background WebSocket lease and Android foreground service | `client/src/App.vue` Gateway frame counters | PARTIAL: browser only counts notification/server-request frames; no persistent background socket or OS notification delivery |
| `notification/ApprovalActionHandler.kt`, `CronBackgroundAlertMonitor.kt`, `KanbanBackgroundAlertMonitor.kt`, `DetachedReplyAlerts.kt` | Scoped approval actions, detached reply recovery, cron/Kanban notifications and delivery deduplication | No exact browser counterpart | NOT PORTED; closed-tab push requires an authenticated server delivery API |

## Android AppLock platform boundary

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `applock/AppLockController.kt`, `AppLockSession.kt`, `AppLockPolicy.kt`, `AppLockGate.kt`, `PrivateWindows.kt`, `PrivateWindowVisibility.kt` | Biometric/device credential gate, screen-off/lifecycle relock, `FLAG_SECURE` and native private-window hiding | Existing profile-lock surface only; no global AppLock counterpart | BLOCKED for exact parity: browser cannot guarantee Android screenshot protection, device-credential integration or OS-level lifecycle/window control |

## Local models

- The Android screen calls the managed local-model REST API directly; the browser port uses the same five source-confirmed routes and payload fields.
- A status endpoint HTTP 404 is treated as the upstream feature-unavailable condition, not as an empty installation. Hardware and job reads may fail independently without discarding the last successful snapshot.
- Polling runs every 3 seconds while the browser page is visible. Download pause/resume actions are only shown when the server-provided `canPause` / `canResume` flags permit them.
- The current port reports runtime and model state but does not add installation, activation, or engine-control actions that are not exposed by the inspected Android screen.


## Memory management

- The web port uses the dashboard's existing memory and learning-graph REST endpoints; it does not attempt to read Android-local files or duplicate the Android local database.
- Provider setup is a synchronous server request. The browser displays the returned per-step command/output records and does not run dependency installation locally.
- Secret fields are write-only in the browser: stored values are never populated into inputs, and an empty secret field is sent as an empty string so the backend can preserve the stored secret according to its contract.
- The Android `ProfileScopeInterceptor` scopes the `/api/memory` prefix and the exact `/api/learning/graph` route. The web client applies the same allowlist, so memory reads, provider configuration/setup and resets all carry the active profile.


## Installed skills

- Installed skill operations use the dashboard's profile-scoped REST endpoints; the browser does not read local Android skill files directly.
- The installed skill editor operates on the server-provided content and requires an explicit save. Unsaved edits prompt before discard.
- Hub search, source browsing, security scanning and install are not exposed in this stage. In particular, the install-time security scan workflow is intentionally not bypassed by a direct install action.


## Model management

- Android prefers the `model.options` WebSocket RPC and falls back to REST. This browser stage uses the source-defined REST fallback only; the shared WS-first catalog store and in-flight request deduplication are still pending.
- Main model selection honors the server's `confirm_required` response and sends a second explicit `confirm_expensive_model: true` request only after user confirmation.
- Auxiliary model assignments use the source's `scope=auxiliary` contract, including the `task=__reset__` reset operation.
- The current MOA panel is read-only. Preset editing, pinned-model persistence and full capability-aware picker parity remain incomplete.


## Skills Hub

- The browser port uses the same Hub search/sources/preview/scan/install/uninstall/update routes as the Android API client.
- The preview and scan dialogs are web overlays rather than Compose dialogs. Preview/scan requests are fenced against changing the selected skill, but full Android DataScope/cache fencing is still pending.
- The Android card exposes install independently of the optional preview scan. The browser preserves that interaction and does not pretend that opening the scan dialog is a server-side installation prerequisite; the backend remains authoritative during install.


## Toolsets and provider credentials

- Toolset enablement and provider selection use the dashboard REST contracts with the active profile query applied by the shared HTTP client.
- Provider secrets are never read as part of the configuration response. The browser requests reveal explicitly, hides revealed values on toolset navigation, and offers clear/save actions through the server's environment-key endpoints.
- Provider post-setup runs as a server action; the browser polls its action status and displays the returned log lines. This is not a local browser process.

## Plugin management

- Installed/catalog and plugin lifecycle operations use the dashboard REST routes; the profile query is applied only to routes confirmed by the upstream `ProfileScopeInterceptor`.
- Plugin removal, settings persistence, update-all and auto-update use the gateway `plugins.manage` RPC. The active profile is attached by the shared gateway profile decorator.
- Plugin settings marked as secrets are written through the environment API and are not placed in the ordinary plugin settings RPC payload. Capability-expanding updates stop for explicit user review before the consent flag is sent.

## Managed Files browser behavior

- The browser uses the standard authenticated REST client for managed-file endpoints; `/api/files` is not in the upstream profile-scoped REST allowlist. The view resets its directory state when the authenticated service changes, preventing paths from the previous connection/profile context from being reused.
- Upload uses the upstream multipart `upload-stream` contract (`path`, `overwrite`, `file`) and enforces the Android source ceiling of 100 MiB. Fetch does not expose upload progress percentage.
- File downloads use `/api/files/read` and decode the returned base64 data URL into a browser Blob, matching the Android FilesViewModel read/open path. This is not constant-memory streaming; a future browser streaming download requires the gateway managed-file token/session semantics to be ported rather than guessing at a token.


## Projects and workspaces source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/projects/ProjectsScreen.kt`, `ProjectsViewModel.kt` | Search/filter active and archived projects, edit/create, folder mutations, archive/delete and suggestions | `client/src/features/projects/ProjectsView.vue` | IMPLEMENTATION_IN_PROGRESS |
| `data/model/ProjectModels.kt` | Project, folder and discovered repository DTOs | `shared/src/types/projects.ts` | IMPLEMENTED for fields consumed by the browser view |
| `data/ws/ProjectsRepository.kt`, `contract/ProjectsListParams.kt`, `ProjectsMutationParams.kt` | Profile-scoped `projects.*` gateway RPC list/create/update/archive/delete/folder/discovery contracts | `client/src/services/projects/projectsService.ts` | IMPLEMENTED; service tests verify RPC method names and payloads |


## Hosted rooms source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/bots/group/HostedRoomsScreen.kt`, `HostedRoomsViewModel.kt`, `HostedRoomsController.kt` | Hosted-room capability lifecycle, room selection, snapshot/log reads, guarded send/stop/retry/approval/context mutations and explicit uncertain-operation retry | `client/src/features/hostedRooms/HostedRoomsView.vue` | PARTIAL; list/state/log, adaptive polling, send with SHA-256 idempotency key, explicit same-ID retry/discard, stop, current-task retry, once/deny approval and context save/retry are implemented; legacy group chat and Android visual parity remain pending |
| `data/ws/HostedRoomsSource.kt`, `contract/HostedRooms.kt` | Explicit-profile Gateway RPC methods and protocol-v2 capability negotiation | `client/src/services/hostedRooms/hostedRoomsService.ts` | IMPLEMENTED for capabilities/list/state/log/context/send/stop/retry/approve; service tests assert exact profile-scoped snake-case RPC payloads and receipt validation |
| `data/ws/HostedRoomModels.kt` | Capabilities, room/member, snapshot/driver, task/event and log DTOs | `shared/src/types/hostedRooms.ts` | IMPLEMENTED for the fields consumed by the read-only view |


## Bot roster source review and web port

| Upstream file | Responsibility | Target web file | Status |
|---|---|---|---|
| `ui/bots/BotsScreen.kt`, `BotsViewModel.kt` | Bot list, search, active state, local hidden profiles, selection, create/edit/delete and group overview | `client/src/features/bots/BotsView.vue` | PARTIAL; roster, local hide, create/edit/delete, identity, group create/disband and cross-device snapshot sync implemented; full group chat remains pending |
| `ui/bots/EditBotBottomSheet.kt` | Bot title/description and avatar shape/color editor | `client/src/features/bots/BotsView.vue` | IMPLEMENTED for title, description, four shapes and ten palette colors |
| `data/model/Profile.kt` | Profile, bot roster metadata and group membership helpers | Existing `shared/src/types/profiles.ts` | IMPLEMENTED fields/helpers consumed by the web roster |
| `data/ws/contract/ProfilesConfigureParams.kt`, `data/ws/WsMethods.kt` | `profiles.configure` write of `hermes-bots` UI metadata and optional bot Soul | `client/src/services/bots/botRosterService.ts` | IMPLEMENTED; exact method and payload covered by service tests |


| `ui/chat/SlashCommandDispatcher.kt`, `ui/chat/ChatModelSwitchDelegate.kt`, `ui/model/components/ModelPickerDialog.kt` | Dedicated `/model` routing, bare command picker, provider/model selection, `config.set key=model`, session reset and expensive-model confirmation | `client/src/features/chat/slashCommands.ts`, `client/src/features/chat/ChatView.vue`, `client/src/features/chat/chatService.ts` | PARTIAL; dedicated `config.set` route, searchable provider/model picker, session override reset, explicit expensive-model confirmation and app-wide browser-local pinned section/toggles, matching the Android app-wide ServerStore are ported; parity with the Android app-wide local ServerStore is implemented; cross-device sync is not an upstream behavior, full capability detail and optimistic rollback on dismissed confirmation remain pending |
| `data/ws/WsMethods.kt` (`CONFIG_SET`) | Gateway `config.set` request with `key=model`, `value`, `session_id`, optional `confirm_expensive_model` | `client/src/services/gateway/methods.ts`, `client/src/features/chat/chatService.ts` | IMPLEMENTED for the model-switch contract; tests assert the exact RPC method and wire fields |


| `ui/chat/SlashCommandDispatcher.kt`, `ui/chat/ChatViewModel.kt`, `ui/chat/ChatWsEventReducer.kt`, `ui/chat/components/SideQuestionSheet.kt` | Dedicated `/btw` command, `prompt.btw` dispatch, asynchronous task result and side-question answer sheet | `client/src/features/chat/slashCommands.ts`, `client/src/features/chat/chatService.ts`, `client/src/features/chat/ChatView.vue`, `client/src/services/gateway/eventParser.ts` | IMPLEMENTED for dispatch, task ID, completion event and answer sheet; side question is deliberately excluded from transcript; Android Markdown rendering and lifecycle-specific sheet polish remain pending |
| `data/ws/contract/SessionMisc.kt`, `data/ws/WsEvent.kt`, `data/ws/EventParser.kt` | `PromptBtwParams(session_id,text)`, `PromptBtwResult(task_id)`, `btw.complete(task_id,question,text)` | `client/src/features/chat/chatService.ts`, `client/src/services/gateway/eventParser.ts` | IMPLEMENTED; exact RPC fields and event normalization covered by unit tests |


| `ui/chat/SlashCommandDispatcher.kt`, `ui/chat/ChatViewModel.kt` (Update section) | Dedicated `/update` interception, explicit confirmation, `POST /api/hermes/update` and action-status progress | `client/src/features/chat/slashCommands.ts`, `client/src/features/chat/ChatView.vue`, `client/src/services/system/systemService.ts` | IMPLEMENTED for command interception, confirmation, update start and background action polling; native shared ActionProgressDialog presentation and complete post-update receipt UX remain pending |
| `data/remote/HermesApiService.kt` (`updateHermes`, action status, update receipt) | Start update, poll action log and retrieve follow-up receipt | `client/src/services/system/systemService.ts`, `shared/src/types/system.ts` | Existing source-backed REST service reused; Chat view now receives the same profile-scoped System service |


| `ui/chat/SlashCommandDispatcher.kt`, `ui/chat/ChatViewModel.kt`, `data/model/SessionCompressModels.kt` | Dedicated `/compress` and `/compact`, long-running `session.compress`, preview/no-op summaries, target-session resume and authoritative transcript replacement | `client/src/features/chat/slashCommands.ts`, `client/src/features/chat/chatService.ts`, `client/src/features/chat/ChatView.vue`, `client/src/services/gateway/gatewaySocket.ts` | PARTIAL; dedicated RPC, 300-second timeout, focus topic, preview/no-op handling, target resume and authoritative messages/REST fallback are ported; Android local transcript persistence barrier, exact info/context usage refresh and all summary presentation variants remain pending |
| `data/ws/contract/SessionMisc.kt`, `data/ws/contract/RpcMethod.kt` (`SESSION_COMPRESS`) | `session_id`, optional `focus_topic`, long-running response | `client/src/features/chat/chatService.ts`, `client/src/services/gateway/gatewaySocket.ts` | IMPLEMENTED for RPC payload and timeout; contract tests assert exact fields and five-minute deadline |


| `data/model/VaultModels.kt`, `data/ws/VaultRepository.kt`, `ui/settings/SettingsVaultViewModel.kt`, `ui/settings/components/VaultSection.kt` | Credential vault source discovery, enable/disable, unlock/lock, stored item metadata | `shared/src/types/vault.ts`, `client/src/services/vault/vaultService.ts`, `client/src/features/vault/VaultView.vue` | IMPLEMENTATION_IN_PROGRESS; settings source controls and metadata list ported |
| `ui/chat/ChatCredentialPromptsDelegate.kt`, `ui/chat/components/ChatDialogs.kt`, `ui/chat/components/VaultPromptCards.kt`, `data/ws/EventParser.kt`, `data/ws/WsEvent.kt`, `data/ws/WsMethods.kt` | Mid-turn sudo password, secret value, vault unlock, save-login consent and MFA code prompts; legacy notifications, modern same-ID server requests, matching expiry/cancellation and response methods | `client/src/services/gateway/eventParser.ts`, `client/src/features/chat/ChatView.vue`, `client/src/features/chat/requestCancellation.ts`, `shared/src/gateway/methods.ts` | IMPLEMENTATION_IN_PROGRESS; masked sudo/secret inputs, modern same-ID server-request responses and legacy RPC fallbacks are ported; DataScope fencing and live gateway verification remain pending |


| `ui/chat/VoiceNoteRecorder.kt`, `ui/chat/components/ChatMediaLaunchers.kt`, `ui/chat/components/VoiceNoteRecordingPanel.kt`, `data/repository/VoiceNoteRepository.kt`, `data/model/AudioTranscription.kt` | Browser voice-note equivalent, authenticated profile-scoped STT relay | `client/src/features/chat/ChatView.vue`, `client/src/services/audio/audioService.ts`, `shared/src/types/audio.ts` | PARTIAL; recording, bounded transcription and editable draft insertion implemented; Android-specific hold/slide gesture, amplitude visualizer and dictation not ported |


| `SpeechInputHelper.kt`, `ChatMediaLaunchers.kt` speech recognizer launcher | OS speech recognizer prompt, final transcript collection and chat draft insertion | `client/src/features/chat/speechInput.ts`, `client/src/features/chat/ChatView.vue` | PARTIAL; browser Web Speech API adapter, locale selection, final result insertion and explicit unsupported/permission/network errors are ported; platform-independent browser support remains pending |


## MCP JSON import, environment editing and OAuth

| Android source | Source behavior | Web implementation | Port status |
|---|---|---|---|
| `ui/mcp/McpJsonParser.kt`, `McpImportSummary.kt` | Parse `mcpServers`/`mcp_servers`, name-to-server maps and single-server JSON; infer names, map args/env and Authorization headers; summarize independent batch results | `client/src/features/mcp/mcpImport.ts`, `mcpImport.test.ts`, `McpServersView.vue` | PORTED; parser tests cover wrappers, single entries, inferred names, auth header, invalid input and partial-result summary |
| `ui/mcp/McpServersViewModel.kt` environment mutation, `data/model/McpServer.kt` `replaceMcpEnvValue`, `HermesApiService.kt` saved config and MCP replacement | Read saved config, modify only selected server env map, preserve all other fields, reject profile/scope change before replacement | `client/src/services/mcp/mcpService.ts` `updateServerEnv`, `McpServersView.vue` | PORTED with serialized read-modify-write and active profile; full Android DataScope generation fencing still pending |
| `ui/mcp/McpServersViewModel.kt` OAuth lifecycle, `ui/mcp/components/McpDialogs.kt`, `HermesApiService.kt` OAuth routes | Start auth, open authorization URL, poll flow every two seconds, terminate on approved/completed/error/cancelled/expired, capture the scoped service, serialize prior-flow cleanup, cancel late start responses, retry failed cancellation, and bound start requests to 30 seconds | `mcpService.ts`, `McpServersView.vue`, `mcpOAuthCoordinator.ts`, `mcpOAuthCoordinator.test.ts` | PORTED with generation-owned sessions, captured service scope, deferred flow ID, abortable start, cleanup chaining/retry and disposal handling; full Android DataScope-generation equivalence remains a platform adaptation |


| `data/ws/McpRuntimeStatusDecoder.kt`, `data/ws/contract/McpServersStatusParams.kt` | Authoritative runtime status rows from `mcp.servers.status`; malformed reply means no evidence, not an empty set | `client/src/features/mcp/mcpRuntime.ts`, `McpServersView.vue` | PORTED; decoder and health precedence tests; RPC is profile-decorated by source allowlist |
| `ui/mcp/McpTokenEstimator`, `ui/mcp/components/ServerCard.kt` | Approximate schema token overhead using `sum(ceil(schema_chars / 4))`; show tool count if schema sizes are unavailable | `client/src/features/mcp/mcpRuntime.ts`, `McpServersView.vue` | PORTED; token estimate and label formatting tests |
| `ui/chat/ChatApprovalsDelegate.kt`, `ui/chat/SandboxApprovalCard.kt`, `data/ws/ApprovalKind.kt`, `data/ws/contract/Approvals.kt`, `data/ws/EventParser.kt` | Command, folder and network approval prompts; advertised choices; acknowledgement, pending replay, same-ID response and sandbox denial reason | `client/src/services/gateway/eventParser.ts`, `client/src/features/chat/ChatView.vue`, `shared/src/gateway/methods.ts` | IMPLEMENTATION_IN_PROGRESS; command/sandbox cards, exact choices, always confirmation, deny reason, legacy ack/replay and optional same-ID response are ported; cancellation/replay lifecycle and full parity remain |

## Additional feature behavior notes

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
