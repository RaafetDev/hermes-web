# Upstream source inventory

**Baseline:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

The upstream recursive tree contains 1,540 files. Of these, 756 are Kotlin files under `app/src/main/java/com/m57/hermescontrol/`. This inventory records the major implementation boundaries discovered during the initial pass. The full recursive path list is in [UPSTREAM_FILE_INDEX.md](UPSTREAM_FILE_INDEX.md): 1,540 files, including all 756 Kotlin files under the app source subtree. Only 12 files are fully content-reviewed and 22 partially reviewed in this pass; all remaining files are explicitly marked NOT_ANALYZED. Package counts are not equivalent to file-by-file analysis.

## Application source areas

| Upstream area | Files | Responsibility | Target area | Status |
|---|---:|---|---|---|
| `ui/` | 439 | Compose screens, view models, screen components and presentation state | `client/src/features/` | NOT_ANALYZED at file level; 33 UI subpackages inventoried |
| `data/` | 230 | Configuration, persistence, models, HTTP, WebSocket, repositories, sessions, tunnels and updates | `shared/`, `server/src/`, `client/src/services/` | PARTIAL; selected networking/model files reviewed |
| `notification/` | 28 | Background connection, notification delivery, approvals and cron alerts | Browser notifications + server coordination where possible | NOT_ANALYZED; platform differences documented |
| `theme/` | 18 | Theme presets, Material color mapping, semantic status colors, typography, spacing, shapes and motion | `client/src/themes/` | PARTIAL; seven palette constructors extracted, supporting tokens partly reviewed |
| `applock/` | 8 | App lock lifecycle, policy and persistence | Web session lock/security design | BLOCKED pending threat-model mapping |
| `util/` | 7 | Formatting, bidi, locale and upload helpers | `shared/`, client utilities | ANALYZED at package level |
| `shortcuts/` | 6 | Android launcher shortcuts and navigation | Browser/PWA equivalents where available | BLOCKED by platform differences |
| `assistant/` | 4 | Android voice-assistant integration | Browser speech capabilities where available | BLOCKED pending capability mapping |
| `profilelock/` | 3 | Profile lock behavior | Client/server security boundary | BLOCKED pending security analysis |
| `share/` | 3 | Android share intents | Web Share API / upload flow | BLOCKED pending capability mapping |
| `tile/` | 1 | Android Quick Settings tile | No direct browser equivalent | BLOCKED |
| Root app classes | 8 | App startup, activity, navigation, screen registry and startup LAN state | Client bootstrap/router | ANALYZED at entry-point level |

Counts are from the recursive upstream tree and are source-file counts, not feature counts.

## High-priority source files

| Upstream file | Responsibility | Target mapping | Status |
|---|---|---|---|
| `README.md` | Product overview, setup and feature summary | `README.md`, feature inventory | ANALYZED |
| `AGENTS.md` | Architecture, lifecycle, typed RPC and contribution constraints | `docs/ARCHITECTURE.md`, `docs/PROTOCOLS.md` | ANALYZED (initial pass) |
| `DESIGN.md` | Visual and interaction requirements | `docs/DESIGN_SYSTEM.md` | ANALYZED (initial pass) |
| `app/src/main/AndroidManifest.xml` | Android permissions, services, activities, share and voice integrations | `docs/PLATFORM_DIFFERENCES.md` | ANALYZED |
| `app/src/main/java/com/m57/hermescontrol/Navigation.kt` | Navigation destinations and scaffold composition | `client/src/router/` | ANALYZED (initial pass) |
| `data/remote/HermesApiService.kt` | Retrofit REST endpoint contract | `client/src/services/http/` and server proxy only if required | ANALYZED (endpoint extraction ongoing) |
| `data/remote/ApiClient.kt` | HTTP client construction and interceptors | HTTP transport/auth modules | ANALYZED (initial pass) |
| `data/remote/ServerEndpoint.kt` | Dashboard endpoint and URL derivation | Shared endpoint parser | ANALYZED |
| `data/ws/HermesWsClient.kt` | JSON-RPC client facade and request lifecycle | `client/src/services/gateway/` | ANALYZED (initial pass) |
| `data/ws/WsTransport.kt` | Socket lifecycle, handshake, ticketing and transport behavior | Gateway transport | ANALYZED (initial pass) |
| `data/ws/WsMethods.kt` | Gateway method names | Shared typed RPC contract | ANALYZED (partial) |
| `app/src/test/resources/gateway-contract/openrpc.json` | OpenRPC 1.3.2 gateway contract | `shared/schemas/gateway.openrpc.json` | ANALYZED; full contract migration pending |
| `theme/ThemeRegistry.kt` | Seven-preset registry | `client/src/themes/registry.ts` | ANALYZED |
| `theme/PaletteTemplate.kt` | Semantic Material palette model and mode fallback | Theme token schema | ANALYZED |
| `theme/presets/*Scheme.kt` | Seven original palettes | Theme preset modules | ANALYZED; complete token extraction pending |
| `theme/Type.kt`, `Spacing.kt`, `Shapes.kt`, `Motion.kt` | Typography and design tokens | CSS token modules | ANALYZED (partial) |

## Inventory completion rule

A source file is not considered fully inventoried merely because it appears in the tree. For every relevant implementation file, record its dependencies, behavior, protocol usage, target file, implementation status and test evidence. The package-level table above is an initial index, not a claim that all 756 Kotlin files have been individually ported.


## Newly ported protocol foundations

| Web file | Upstream source | Responsibility | Status |
|---|---|---|---|
| `client/src/services/network/serverEndpoint.ts` | `data/remote/ServerEndpoint.kt` | URL normalization, proxy-prefix-safe paths and WebSocket URL derivation | IMPLEMENTED; unit-tested |
| `client/src/services/http/httpClient.ts` | `data/remote/ApiClient.kt`, `ServerHeaders.kt` | REST auth mode selection, cookies, custom-header validation and error transport | IMPLEMENTED; unit-tested |
| `client/src/services/gateway/methods.ts` | `data/ws/WsMethods.kt` | 102 upstream mobile gateway method constants | IMPLEMENTED; extracted from source |
| `client/src/services/gateway/jsonRpc.ts` | `data/ws/JsonRpcModels.kt`, `EventParser.kt` | JSON-RPC request and incoming-frame classification | IMPLEMENTED; unit-tested |
| `client/src/themes/palettes.ts` | `theme/presets/*Scheme.kt`, `PaletteTemplate.kt` | Seven exact presets and semantic color roles | IMPLEMENTED; contract and contrast tests |

| `client/src/services/gateway/gatewaySocket.ts` | `data/ws/WsTransport.kt`, `HermesWsClient.kt` | Browser WebSocket and JSON-RPC lifecycle foundation | IMPLEMENTED; unit-tested; reconnect/replay pending |


## UI subpackage inventory (439 files)

The following 33 directories are present under `ui/`. Counts are source-file counts from the pinned recursive tree; the presence of a package does not imply that its screen behavior has been analyzed.

| UI package | Files | Content review |
|---|---:|---|
| chat | 189 | NOT_ANALYZED |
| common | 38 | PARTIAL |
| sessions | 25 | NOT_ANALYZED |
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

