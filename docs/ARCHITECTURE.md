# Architecture

## Source constraints

The upstream app is a Jetpack Compose Android client. Its own agent guide establishes several constraints that must survive the port:

- REST uses the Hermes dashboard API through Retrofit.
- The TUI/Desktop gateway uses WebSocket and JSON-RPC 2.0.
- Gateway methods are represented by typed descriptors and parameter classes; the OpenRPC contract is checked by upstream tests.
- WebSocket lifecycle is application-scoped, explicitly disconnected on logout, and reconnected after login.
- Profile scoping is applied deliberately; callers must not casually add profile fields.
- HTTP, WebSocket, authentication, cookies, TLS trust and custom headers are coupled. They must be traced before deciding whether browser-direct transport is possible.

References:
- `AGENTS.md`
- `data/remote/ApiClient.kt`
- `data/remote/HermesApiService.kt`
- `data/remote/ServerEndpoint.kt`
- `data/ws/HermesWsClient.kt`
- `data/ws/WsTransport.kt`
- `data/ws/WsMethods.kt`
- `app/src/test/resources/gateway-contract/openrpc.json`

## Proposed web boundaries

The final architecture must be selected after protocol and browser security analysis. The intended separation is:

- **Client (Vue 3 + TypeScript):** routes, presentation, user interaction, browser capabilities, view state.
- **Shared:** protocol types, validated schemas, theme-independent domain types and constants.
- **Server (Node.js):** only the responsibilities that cannot safely or reliably be performed by a browser, such as server-side credential handling, TLS/client-certificate bridging or push coordination, if required by evidence.
- **Transport adapters:** explicit HTTP and gateway adapters; do not conflate REST endpoints with JSON-RPC methods.

The server must not become an invented replacement Hermes API. Any proxy must preserve upstream request semantics and be justified by browser constraints.

## Security requirements to resolve

- Never expose long-lived dashboard credentials or private keys to browser code.
- Define origin/CSRF protections for cookie-backed sessions.
- Validate all proxy targets to prevent SSRF.
- Preserve profile scoping and authentication semantics.
- Treat custom headers, cookies, bearer tokens, websocket tickets and certificate trust as security-sensitive.
- Do not claim browser support for arbitrary client certificates or custom trust roots without a concrete browser/platform implementation.
- Redact secrets from logs and errors.

## State and lifecycle

Use explicit owners for:
- authenticated connection state,
- active server/profile,
- gateway socket lifecycle,
- current session and streaming state,
- persistent preferences,
- per-feature server data.

Do not duplicate event processing. Reconnect and replay behavior must be based on the upstream transport/replay contract, not a generic retry loop.


## Current transport implementation boundary

The initial client now contains a source-derived endpoint parser, an HTTP transport that preserves token-vs-cookie authentication, authentication probing/password login, a direct browser WebSocket transport and JSON-RPC frame classification. The Vue screen can probe a dashboard and validate token/password credentials. A successful password login mints the upstream WebSocket ticket; a successful token login validates against `GET api/sessions`.

The current build can open a **basic live gateway WebSocket** after successful token/password authentication. The credential/ticket is held in memory only. No access token, password or ticket is written to localStorage. This is not full gateway parity: reconnect/replay, token refresh, server-request handlers and feature event reducers remain unimplemented.

Direct browser HTTP requires the Hermes dashboard to permit the web origin through its CORS policy and, for cookie mode, credentialed CORS. A browser cannot set arbitrary WebSocket handshake headers, so custom-header parity requires a carefully scoped Node gateway transport. The current Node process only exposes its own health route; it is not a Hermes reverse proxy.

The native OAuth flow is also not yet ported: upstream `auth/native/authorize` requires a loopback callback URI at `127.0.0.1:<ephemeral-port>`. A browser page cannot bind that listener. Do not substitute a different redirect URI unless the upstream gateway contract explicitly supports it.
