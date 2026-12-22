# Hermes Web

A source-faithful web-platform port of [Hermes Mobile](https://github.com/Hy4ri/hermes-mobile), built with Vue 3, TypeScript and Node.js.

> **Development status: active, not feature-complete.** This repository contains a broad working implementation, but no top-level feature area is currently marked `VERIFIED`. Use [the feature parity matrix](docs/FEATURE_PARITY.md) for the authoritative per-feature status and remaining gaps.

## Upstream baseline

- Repository: https://github.com/Hy4ri/hermes-mobile
- Inspected release: Hermes Mobile 4.5.1
- Pinned commit: `e08fedf5532fecc3ffda0dad072de21c646caefb`
- License: Apache-2.0. See [LICENSE](LICENSE).

The pinned Android source is the behavioral source of truth. The web port must not invent REST endpoints, RPC methods, payloads or UI behavior.

## What is implemented

The current repository includes working code across the following areas. These are implementation surfaces, not claims of complete Android parity.

- **Authentication and connection:** dashboard auth discovery, token and password login, WebSocket ticket issuance, cookie/token handling, and endpoint validation.
- **Gateway transport:** browser WebSocket JSON-RPC transport, request correlation, typed method descriptors, frame parsing, fresh-ticket automatic reconnect, jittered retry policy, and per-session event replay/deduplication.
- **Chat:** session create/resume and transcript loading, streamed assistant/tool events, reasoning segments, todos and delegated work, clarify prompts, reactions, plugin cards, terminal interruption/failure handling, slash-command routes, model switching, voice input, and queue/interrupt handling.
- **Attachments and send recovery:** image/file staging and inline upload routes, IndexedDB-backed original file bytes and send receipts, explicit retry with duplicate-risk confirmation, transcript reconciliation, image optimization, and transcript attachment hydration.
- **Session history:** search, archived filtering, branch lineage, transcript inspection, and revision-fenced pin/archive/delete actions.
- **Models:** provider/model catalog, session model picker, pinned-model preferences, capability/context information, model assignments and usage information.
- **Operations and integrations:** feature modules for system operations, saved dashboard connections with credential-free endpoint persistence, schema-driven configuration and raw YAML editing, local models, OAuth providers, cron jobs, skills, plugins, toolsets, logs, environment keys, webhooks, MCP, messaging channels, account connectors, Kanban, projects, bots, hosted rooms, files, memory, analytics, achievements, billing, pairing and the credential vault.
- **Appearance:** seven source-derived theme presets (Default, Monochrome, Gruvbox, Catppuccin, AMOLED, Nord and Garnet), semantic CSS tokens, light/dark/system modes, and RTL direction support.
- **Production foundation:** Node/Express static hosting and health endpoint, security headers, Docker image, container smoke test, TypeScript/build/test checks, and upstream comparison/report scripts. An optional same-origin REST/WebSocket bridge supports fixed upstreams, authenticated WebSocket upgrades, signed HttpOnly UI sessions, HTTPS-only remote upstreams, upstream cookie/redirect rewriting, and server-managed gateway-token injection.

The Android source inventory and contract references currently index **219 REST operations**, **103 Android WebSocket method constants**, and the vendored OpenRPC contract with **265 methods and 926 component schemas**. These counts describe the upstream contract surface; they do not mean every operation has a complete web implementation.

## Architecture

- `client/`: Vue 3 + TypeScript browser application and browser-native integrations.
- `server/`: Node.js/Express production hosting, health endpoint, optional authenticated same-origin REST/WebSocket bridge, and server-side session/security boundary. It does **not** reimplement the Hermes Agent.
- `shared/`: shared types, schemas and gateway contracts.
- `docs/`: source inventory, feature parity, protocol, design-system and platform-difference references.
- `scripts/`: upstream check, diff, report and contract validation tools.

The browser connects to the actual Hermes dashboard REST API and Hermes Gateway WebSocket. It can connect directly in local/self-hosted mode or use the optional same-origin `/proxy/` bridge in hosted mode. REST and JSON-RPC remain separate protocol surfaces; the bridge transports both without replacing Hermes Gateway semantics.

## Known gaps

The project is not ready to be described as a complete port. Major remaining work includes:

- Completing the Android chat reducer and exact transcript ordering/persistence edge cases.
- Live Voice Mode from the newer upstream (GPT-Live, Grok-Live, Gemini-Live and ElevenLabs-Live): REST broker types/service are present, but browser media transports, delegation orchestration, call controls and captions are not yet ported.
- Remaining workflows and UI details across the feature areas in the parity matrix.
- Profile lock and full data-scope fencing in all in-flight operations.
- Full Android Material 3 Expressive component, motion, responsive and RTL parity.
- Native OAuth loopback callback alternatives and Android-only capabilities that browsers cannot reproduce exactly.
- Background connection/notification parity, remaining app lifecycle behavior and browser compatibility fallbacks.
- End-to-end tests against a real Hermes Gateway/dashboard, UI automation, and final security/accessibility/performance review.
- Upstream semantic synchronization after the pinned baseline.

A browser cannot provide exact equivalents for every Android capability (for example, the native loopback OAuth listener, Quick Settings tile, Android foreground service or biometric prompt). These limitations and the implemented alternatives are documented in [PLATFORM_DIFFERENCES.md](docs/PLATFORM_DIFFERENCES.md).

## Documentation

- [Feature parity matrix](docs/FEATURE_PARITY.md)
- [Android source inventory and platform differences](docs/SOURCE_INVENTORY.md)
- [Complete upstream file index](docs/UPSTREAM_FILE_INDEX.md)
- [Source mapping](docs/SOURCE_MAPPING.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Protocols](docs/PROTOCOLS.md)
- [REST API reference (219 operations)](docs/REST_API_REFERENCE.md)
- [Gateway methods (265 OpenRPC methods)](docs/GATEWAY_METHODS.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Themes](docs/THEMES.md)
- [Platform differences](docs/PLATFORM_DIFFERENCES.md)
- [Upstream synchronization](docs/UPSTREAM_SYNC.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Attribution and licensing](docs/ATTRIBUTION.md)

## Requirements

- Node.js 22 or newer
- npm 10 or newer
- A reachable Hermes dashboard/Gateway for live application workflows

## Development

```bash
npm ci
npm run dev
```

The Vue development server runs at `http://localhost:5173`; the Node service runs at `http://localhost:3000`.

## Validation

```bash
npm run typecheck
npm run build
npm test
```

The test command runs shared/client/server unit and service tests plus upstream helper and gateway contract checks. Passing these checks is necessary but does not establish full feature parity or replace real-server integration and browser E2E verification.

## Upstream tracking

```bash
npm run upstream:check
npm run upstream:diff
npm run upstream:report
```

These commands compare the pinned Android baseline with the current upstream branch and produce a reviewable change report. Do not blindly apply Kotlin changes to the TypeScript implementation; inspect affected behavior and update the parity matrix after each port.
