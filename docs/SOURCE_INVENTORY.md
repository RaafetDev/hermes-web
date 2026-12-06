# Upstream source inventory

**Baseline:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

The upstream recursive tree contains 1,540 files. Of these, 756 are Kotlin files under `app/src/main/java/com/m57/hermescontrol/`. This inventory records the major implementation boundaries discovered during the initial pass. It is intentionally marked incomplete until every relevant source subtree and its dependencies have been traced.

## Application source areas

| Upstream area | Files | Responsibility | Target area | Status |
|---|---:|---|---|---|
| `ui/` | 439 | Compose screens, view models, screen components and presentation state | `client/src/features/` | ANALYZED at package level; file mapping ongoing |
| `data/` | 230 | Configuration, persistence, models, HTTP, WebSocket, repositories, sessions, tunnels and updates | `shared/`, `server/src/`, `client/src/services/` | ANALYZED at package level; contract extraction ongoing |
| `notification/` | 28 | Background connection, notification delivery, approvals and cron alerts | Browser notifications + server coordination where possible | BLOCKED pending capability mapping |
| `theme/` | 18 | Theme presets, Material color mapping, semantic status colors, typography, spacing, shapes and motion | `client/src/themes/` | ANALYZED; token extraction ongoing |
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
