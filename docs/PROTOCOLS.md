# Protocols

## Confirmed upstream contracts

The inspected source confirms two distinct network surfaces:

1. **Hermes dashboard REST API** declared in `app/src/main/java/com/m57/hermescontrol/data/remote/HermesApiService.kt` using Retrofit annotations.
2. **Hermes TUI/Desktop gateway** declared in `app/src/main/java/com/m57/hermescontrol/data/ws/`, transported over WebSocket and using JSON-RPC 2.0.

The upstream test resource `app/src/test/resources/gateway-contract/openrpc.json` is an OpenRPC 1.3.2 contract titled “Hermes TUI/Desktop gateway”. It is the authoritative method/schema reference for registered gateway methods.

## REST API

The Retrofit interface includes (non-exhaustive initial extraction):

- `GET api/status`, `GET api/health`
- Session list, search, messages, timeline, around-message, stats, detail and mutation snapshot routes under `api/sessions`
- Session patch, bulk-delete, delete, prune and empty-session operations
- Model info, system stats, analytics usage and model analytics
- Skills list, hub search/preview/scan/install/uninstall/sources, toggle and lock
- Cron job list/detail/create/update/pause/resume/trigger/cancel/delete

The complete interface contains 1,152 lines. The initial route sample above is not exhaustive. Exact method, path, query, header, body and response extraction remains in progress; this summary must not be used as a substitute for the actual interface.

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

Confirmed method families include sessions, projects, prompts, approvals, vault, client activity/capabilities, commands/configuration and billing. The method registry is much larger than the excerpt and must be generated from the upstream contract rather than manually guessed.

Transport observations from source:
- A WebSocket ticket may be minted/refreshed before the handshake.
- Socket transport owns connection generation, socket close/failure handling and outbound message limits.
- The reconnect policy defines bounded exponential backoff (initial 1 second, base 300 ms, multiplier 2, maximum 30 seconds; server-not-ready ceiling 3 seconds).
- The RPC client has a 120-second request timeout constant.
- The upstream client includes replay tracking and event parsing; reconnect must preserve the protocol's replay semantics.

## Browser compatibility questions (unresolved)

- Whether dashboard auth can be represented using browser cookies without leaking secrets.
- Which REST calls require custom headers, native TLS trust or client certificates.
- Exact WebSocket URL derivation, ticket query/header behavior and origin requirements.
- Whether a Node gateway proxy is required for mTLS, custom CA trust, SSH tunnels or non-browser-compatible authentication.
- Which upload/download operations can use browser streams and which require server mediation.

Do not implement an endpoint or RPC method until its exact declaration and schema have been read.
