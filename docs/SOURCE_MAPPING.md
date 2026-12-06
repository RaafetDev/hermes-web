# Source mapping

| Upstream source | Responsibility | Planned web destination | Notes |
|---|---|---|---|
| `ui/**` | Screens, ViewModels and presentation | `client/src/features/**` | Map each screen/view model pair individually |
| `data/model/**` | REST and domain data models | `shared/types/**`, `shared/schemas/**` | Preserve serialization names/nullability |
| `data/remote/HermesApiService.kt` | REST contract | `client/src/services/http/**` | Extract exact methods, annotations and query/body fields |
| `data/remote/ApiClient.kt` | HTTP client construction | `client/src/services/http/**` and optional Node adapter | Browser constraints decide final split |
| `data/remote/ServerEndpoint.kt` | URL parsing and endpoint derivation | `shared/network/**` | Preserve validation and URL semantics |
| `data/remote/ServerTrust.kt`, certificate classes | TLS trust and client certificates | Node security bridge or documented browser limitation | Never silently downgrade TLS |
| `data/ws/**` | Gateway transport, RPC, events and typed contracts | `client/src/services/gateway/**`, `shared/schemas/**` | Keep REST and RPC distinct |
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
| `client/src/services/gateway/methods.ts` | `data/ws/WsMethods.kt` | Exact 102 mobile RPC method constants | Source extraction |
| `client/src/services/gateway/jsonRpc.ts` | `data/ws/JsonRpcModels.kt`, `EventParser.kt` | JSON-RPC request shape and incoming response/server-request/notification classification | Unit tests |

These modules are protocol foundations only. They do not yet constitute a complete authentication flow, REST feature layer, WebSocket lifecycle manager, event reducer or working chat screen.

| `client/src/features/auth/authService.ts` | `ui/authlogin/GatewayAuth.kt`, `AuthProviders.kt`, `AuthLoginViewModel.kt`, `data/remote/NativeLogin.kt` | Status/provider probe, token extraction, token validation, password login and WS-ticket minting | Unit tests; browser PKCE intentionally blocked |
| `client/src/App.vue` | `ui/authlogin/*`, `theme/*` | Dashboard endpoint/auth-mode form and theme settings | CI typecheck/build; browser integration test pending |

| `client/src/services/gateway/gatewaySocket.ts` | `data/ws/WsTransport.kt`, `HermesWsClient.kt`, `EventParser.kt` | Direct browser WebSocket, JSON-RPC correlation, 120-second RPC timeout and gateway.ready identity hello | Unit tests; reconnect/replay intentionally pending |
