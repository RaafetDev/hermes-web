# Upstream source inventory

**Baseline:** `Hy4ri/hermes-mobile@e08fedf5532fecc3ffda0dad072de21c646caefb`

The upstream recursive tree contains 1,540 files. Of these, 755 are Kotlin files under `app/src/main/java/com/m57/hermescontrol/`. This inventory records the major implementation boundaries discovered during the initial pass. The full recursive path list is in [UPSTREAM_FILE_INDEX.md](UPSTREAM_FILE_INDEX.md): 1,540 files, including all 756 Kotlin files under the app source subtree. Only 12 files are fully content-reviewed and 44 partially reviewed in this pass; all remaining files are explicitly marked NOT_ANALYZED. Package counts are not equivalent to file-by-file analysis.

## Application source areas

| Upstream area | Files | Responsibility | Target area | Status |
|---|---:|---|---|---|
| `ui/` | 439 | Compose screens, view models, screen components and presentation state | `client/src/features/` | NOT_ANALYZED at file level; 33 UI subpackages inventoried |
| `data/` | 230 | Configuration, persistence, models, HTTP, WebSocket, repositories, sessions, tunnels and updates | `shared/`, `server/src/`, `client/src/services/` | PARTIAL; selected networking/model files reviewed |
| `notification/` | 28 | Background connection, notification delivery, approvals and cron alerts | Browser notifications + server coordination where possible | NOT_ANALYZED; platform differences documented |
| `theme/` | 17 Kotlin files | Theme presets, Material color mapping, semantic status colors, typography, spacing, shapes and motion | `client/src/themes/` | PARTIAL; seven palette constructors extracted, supporting tokens partly reviewed |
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
| `ui/chat/ChatAttachmentStager.kt` | Stream large images/files to gateway-managed paths and clean temporary directories | `client/src/services/sessions/sessionService.ts` | PARTIAL; source HTTP routes and cleanup contract ported; browser large-image staging uses a data URL in memory rather than Okio streaming |
| `ui/chat/ChatAttachmentsDelegate.kt` | Own pending attachment selection/removal state | `client/src/features/chat/ChatView.vue` | PARTIAL; browser File picker, multiple selection and removal ported; durable bytes, photo optimization and transcript hydration pending |
| `ui/chat/SlashCommandDispatcher.kt` | Client-side slash command classification, dedicated command routing and queue-management disambiguation | `client/src/features/chat/slashCommands.ts` | PARTIAL; local/session/queue routes and generic dispatch are implemented; dedicated `/fork`, `/model`, `/reasoning`, `/update`, `/btw`, `/undo` and `/compress` handlers remain pending |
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


## Verified icon implementation additions

| Upstream source | Responsibility | Web target | Status |
|---|---|---|---|
| `ui/common/NeurologyIcon.kt` | Custom outlined Material Symbols Neurology path used by Memory navigation | `client/src/icons/neurology.ts`, `client/src/components/HermesNeurologyIcon.vue` | IMPLEMENTED; exact path, 960×960 viewport and +960 Y translation preserved; guarded by `neurology.test.ts` |
| `res/drawable/ic_launcher_background.xml`, `ic_launcher_foreground.xml`, `ic_launcher_monochrome.xml`, `mipmap-anydpi-v26/ic_launcher.xml` | Adaptive launcher icon layers | `client/public/hermes-icon.svg` and browser favicon | IMPLEMENTED; source geometry and colors ported; screenshot comparison pending |
