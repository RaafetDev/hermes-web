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

| `client/src/services/gateway/gatewaySocket.ts` | `data/ws/WsTransport.kt`, `HermesWsClient.kt`, `EventParser.kt`, `RpcChannel.kt` | Direct browser WebSocket, JSON-RPC correlation, 120-second RPC timeout, `gateway.ready` session-authority detection, `client.capabilities` parsing and same-ID `session.create` desktop-to-GUI source fallback | Unit tests; reconnect/replay intentionally pending |
| `client/src/features/chat/chatService.ts` | `data/ws/contract/SessionPrompt.kt`, `data/ws/contract/SessionControl.kt`, `data/ws/WsTransport.kt`, `data/ws/HermesWsClient.kt` | Source-aligned `prompt.submit` and `session.interrupt` RPC payloads, optional queued flag, gateway-visible image references and submission ID; no retry or optimistic delivery claim | Unit tests cover wire shape and invalid inputs; full chat workflow remains incomplete |
| `client/src/features/chat/ChatView.vue` | `ui/chat/ChatScreen.kt`, `ui/chat/ChatViewModel.kt`, `data/ws/contract/SessionMisc.kt`, `data/ws/contract/SessionPrompt.kt`, `data/ws/contract/SessionControl.kt`, `data/ws/EventParser.kt`, `data/ws/StreamSegmentGate.kt` | Create/resume sessions (`omit_messages=true` when REST transcript hydration follows), submit text prompts, queue a prompt with `queued=true`, interrupt active turns and display basic live message/tool events | CI typecheck/build; live dashboard integration not yet verified; event reducer, replay, durable send receipts and attachment flows remain incomplete |
| `client/src/features/chat/streamingBuffer.ts` | `ui/chat/StreamingBuffer.kt`, `ui/chat/ChatStreamingController.kt` | 33 ms throttled cumulative token/thinking/reasoning buffers with synchronous transition flush and clear semantics | Unit tests cover immediate, trailing, override, cumulative and clear behavior |
| `client/src/features/chat/pendingSendStore.ts` | `ui/chat/ChatSendStore.kt`, `data/model/Attachment.kt`, `data/model/BusySendMode.kt` | IndexedDB-backed pending-send receipts, process-restart migration, attachment quarantine, exact row/submission-ID reconciliation and explicit recovery-state predicates | Unit tests cover store lifecycle and identity reconciliation; retry/drain and attachment restoration UI remain incomplete |
| `client/src/features/chat/slashCommands.ts` | `ui/chat/SlashCommandDispatcher.kt` | Local turn/session routing, `/queue` management disambiguation, generic slash dispatch, and explicit blocking of commands that require dedicated handlers | Vitest covers all supported routes and prevents `/model`/`/fork`/`/update` etc. from being misrouted |
| `client/src/services/sessions/sessionService.ts` | `ui/chat/ChatAttachmentStager.kt`, `data/remote/HermesApiService.kt` | Large-image HTTP staging, large-file managed-files multipart staging, safe filename segments and temporary-directory cleanup | `chatAttachmentUpload.test.ts` verifies image-upload, upload-stream multipart fields, sanitization and DELETE cleanup contracts |
| `client/src/features/chat/ChatView.vue` | `ui/chat/ChatAttachmentsDelegate.kt`, `ChatViewModel.prepareAttachment` / `dispatchPrompt` | Browser file picker, inline `image.attach_bytes` / `file.attach`, staged `image.attach` / `file.attach`, and authority image refs on `prompt.submit` | `chatService.test.ts` covers attachment-only prompt validation; live Dashboard upload not yet verified |

| `shared/src/schemas/gateway.openrpc.json` | `app/src/test/resources/gateway-contract/openrpc.json` | Exact pinned OpenRPC 1.3.2 gateway contract (265 methods, 926 schemas) | Vendored; contract count check |
| `docs/REST_API_REFERENCE.md` | `HermesApiService.kt`, `KanbanApiService.kt` | 219 REST method annotations and Kotlin signatures with upstream line links | Extracted index; request DTO behavior review remains |

| `ui/sessions/SessionsViewModel.kt`, `SessionsScreen.kt`, paging and branch helpers | Session history, search, paging and lineage behavior | `client/src/features/sessions/SessionHistoryView.vue`, `shared/src/types/sessionBranchTree.ts` | Partial source review; list/search/transcript foundations implemented; advanced live/project/grouping/undo behaviors pending |
| `data/model/SessionListResponse.kt`, `SessionMessagesResponse.kt`, session DTOs | Session list/message/timeline/search and mutation wire models | `shared/src/types/sessions.ts`, `shared/src/types/serialization.ts` | Typed wire models and serializer helpers implemented; remaining model files not yet reviewed |
| `data/session/SessionMutationFence.kt` | Snapshot revision/generation fence | `client/src/services/sessions/sessionService.ts` | Revision required; generation optional; writes fail closed if revision is missing |


## Verified icon source mapping

| Upstream source | Web equivalent | Port status | Evidence |
|---|---|---|---|
| `ui/common/NeurologyIcon.kt` | `client/src/icons/neurology.ts`, `client/src/components/HermesNeurologyIcon.vue` | IMPLEMENTED; exact path-data, viewport and translation preserved | `client/src/icons/neurology.test.ts` |
| `res/drawable/ic_launcher_background.xml`, `ic_launcher_foreground.xml`, `ic_launcher_monochrome.xml`, `mipmap-anydpi-v26/ic_launcher.xml` | `client/public/hermes-icon.svg`, `client/index.html`, `client/src/App.vue` | IMPLEMENTED; adaptive launcher geometry and colors ported | PR #9 source diff; visual verification remains pending |
