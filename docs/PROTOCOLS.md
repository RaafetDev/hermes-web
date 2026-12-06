# Protocols

## Confirmed upstream contracts

The inspected source confirms two distinct network surfaces:

1. **Hermes dashboard REST API** declared in `app/src/main/java/com/m57/hermescontrol/data/remote/HermesApiService.kt` using Retrofit annotations.
2. **Hermes TUI/Desktop gateway** declared in `app/src/main/java/com/m57/hermescontrol/data/ws/`, transported over WebSocket and using JSON-RPC 2.0.

The upstream test resource `app/src/test/resources/gateway-contract/openrpc.json` is an OpenRPC 1.3.2 contract titled “Hermes TUI/Desktop gateway”. It is the authoritative method/schema reference for registered gateway methods.

## REST API

The Retrofit API surface contains **219 HTTP operation declarations**: 183 in `HermesApiService.kt` and 36 inherited from `KanbanApiService.kt`. The full method-level annotation, path, Kotlin signature, query/body/header annotations, response wrapper and source line range are indexed in [REST_API_REFERENCE.md](REST_API_REFERENCE.md). Two authentication endpoints (`auth/password-login` and `api/auth/ws-ticket`) are implemented outside those Retrofit interfaces and are documented separately.

## WebSocket / JSON-RPC

Source anchors:
- `data/ws/HermesWsClient.kt`
- `data/ws/WsTransport.kt`
- `data/ws/WsMethods.kt`
- `data/ws/JsonRpcModels.kt`
- `data/ws/EventParser.kt`
- `data/ws/ReconnectPolicy.kt`
- `data/ws/contract/*.kt`
- `app/src/test/resources/gateway-contract/openrpc.json`

The mobile app declares **102 method constants** in `WsMethods.kt`. The full vendored OpenRPC 1.3.2 contract contains **265 methods and 926 component schemas** in `shared/src/schemas/gateway.openrpc.json`. The method names and summaries are indexed in [GATEWAY_METHODS.md](GATEWAY_METHODS.md); `npm run contract:check` verifies the contract counts and the mobile method registry.

Transport observations from source:
- A WebSocket ticket may be minted/refreshed before the handshake.
- Socket transport owns connection generation, socket close/failure handling and outbound message limits.
- The reconnect policy defines bounded exponential backoff (initial 1 second, base 300 ms, multiplier 2, maximum 30 seconds; server-not-ready ceiling 3 seconds).
- The RPC client has a 120-second request timeout constant.
- The upstream client includes replay tracking and event parsing; reconnect must preserve the protocol's replay semantics.

## Browser compatibility and remaining work

- Direct cookie-based login depends on the upstream dashboard's credentialed CORS and cookie SameSite/Secure policy. The web app does not bypass those browser controls.
- The browser WebSocket API cannot send arbitrary handshake headers. Custom-header parity requires a separately secured Node transport bridge.
- Custom CA trust, client-certificate selection and SSH tunnels cannot be reproduced directly by browser JavaScript.
- Native PKCE uses a loopback callback listener on `127.0.0.1`; the standard browser build cannot bind that listener.
- Upload/download operations still need per-endpoint review for multipart, streaming, binary and size-limit behavior.
- Automatic reconnect, event replay, server-request handlers and feature-specific event reducers remain incomplete.

Do not implement an endpoint or RPC method until its exact declaration and schema have been read. The route and method indexes are inventories, not a substitute for reading each model/parameter schema.


## Authentication and endpoint semantics (source-verified)

The upstream login flow has distinct modes; they must not be collapsed into one generic bearer-token implementation.

- **Token-only / loopback mode:** REST requests carry `Authorization: Bearer <token>`. The WebSocket URL uses the `token` query parameter.
- **Dashboard-gated mode:** the login request uses the Basic password provider payload and the HTTP cookie jar captures the dashboard session cookie. REST requests rely on that cookie rather than adding a bearer header. The client then calls `POST /api/auth/ws-ticket`; the WebSocket URL uses the `ticket` query parameter.
- **Native browser OAuth / PKCE:** `NativeLogin.kt` creates an S256 PKCE challenge, opens `/auth/native/authorize`, receives the authorization code on an ephemeral loopback callback bound to `127.0.0.1`, then exchanges it at `POST /auth/native/token`. The resulting tokens are installed as the session cookies used by the app.
- **Custom headers:** `ServerHeaders.kt` validates and scopes custom headers to the canonical server URL, including reverse-proxy path prefixes. It rejects reserved authentication/cookie/proxy headers and `sec-websocket-*` names. The same custom-header policy is applied to WebSocket handshakes by the Android OkHttp transport.
- **Endpoint paths:** `ServerEndpoint.kt` defaults to `https://127.0.0.1:9119/`, derives `api/ws` and auth URLs from a canonical endpoint, and preserves reverse-proxy path prefixes.

Source anchors: `ui/authlogin/AuthLoginViewModel.kt`, `data/remote/AuthPayloads.kt`, `NativeLogin.kt`, `ApiClient.kt`, `CookieManager.kt`, `ServerHeaders.kt`, `ServerEndpoint.kt`, `data/ws/WsTransport.kt`.

## Gateway frame semantics (source-verified)

The Android client models JSON-RPC 2.0 requests with `jsonrpc: "2.0"`, an ID, a method and params. Incoming frames are separated by `EventParser.kt` into:
- RPC responses: an ID with result or error and no method.
- Gateway-to-client requests: an ID and method; these require a same-ID response path.
- Gateway event notifications: no ID, method `event`, with `params.type` and `params.payload`.

The parser includes distinct streaming events such as `message.token`, `message.delta`, `thinking.delta`, `reasoning.delta`, message lifecycle events, tool lifecycle/progress events, subagent events and connection operations. The complete event mapping is in the upstream `EventParser.kt` and `WsEvent.kt`; do not replace it with a generic text-only stream.

## Browser transport constraint

The browser WebSocket API does not allow arbitrary request headers. Since upstream custom headers are applied to WebSocket handshakes, exact parity for those configurations cannot be achieved with a direct browser WebSocket alone. A Node-side gateway transport/proxy is therefore under investigation. The final design must preserve ticket/token query semantics, cookie behavior, custom-header scoping, path prefixes, request IDs, server requests and event replay. No proxy routes have been implemented yet.


## Current browser gateway transport

`client/src/services/gateway/gatewaySocket.ts` now opens the upstream `api/ws` WebSocket using the token/ticket query parameter, correlates JSON-RPC responses by string ID, applies the upstream 120-second request timeout, and exposes server-to-client requests rather than silently discarding them. On `gateway.ready`, it sends `client.capabilities` with the web client identity. It intentionally does **not** advertise `server_requests: true` until the approval and other server-request handlers exist.

The current transport is direct browser WebSocket only. It does not set custom handshake headers, automatically reconnect, refresh tokens, replay missed events, or restore pending RPC calls. Manual retry mints a fresh cookie-session ticket before opening a replacement socket. These gaps are tracked rather than hidden.
