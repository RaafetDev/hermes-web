# Hermes Web

A full web-platform port of [Hermes Mobile](https://github.com/Hy4ri/hermes-mobile), built with Vue 3, TypeScript, and Node.js.

> **Status: forensic analysis in progress.** This repository is not yet a feature-complete application. The parity matrix is the source of truth for implementation and verification status.

## Upstream baseline

- Repository: https://github.com/Hy4ri/hermes-mobile
- Branch: `main`
- Inspected commit: `d6ebc909c5fd7f76fe6224970bf4ac0415594e36` (2026-12-06; upstream release 4.5.1)
- License: Apache-2.0. See [LICENSE](LICENSE).

## Project principles

- Upstream Kotlin implementation is the behavioral source of truth.
- No invented API routes, RPC methods, payloads, or fake feature data.
- Every ported feature must be tied to source references and tests.
- Theme values must be extracted from upstream theme definitions.
- Platform-specific Android capabilities must be explicitly mapped or documented as unavailable.

## Documentation

- [Source inventory](docs/SOURCE_INVENTORY.md)
- [Complete upstream file index (1,540 files)](docs/UPSTREAM_FILE_INDEX.md)
- [Feature parity](docs/FEATURE_PARITY.md)
- [Source mapping](docs/SOURCE_MAPPING.md)
- [Architecture](docs/ARCHITECTURE.md)
- [Deployment](docs/DEPLOYMENT.md)
- [Attribution and licensing](docs/ATTRIBUTION.md)
- [Protocols](docs/PROTOCOLS.md)
- [REST API reference (219 operations)](docs/REST_API_REFERENCE.md)
- [Gateway RPC method reference (265 methods)](docs/GATEWAY_METHODS.md)
- [Design system](docs/DESIGN_SYSTEM.md)
- [Themes](docs/THEMES.md)
- [Platform differences](docs/PLATFORM_DIFFERENCES.md)
- [Upstream sync](docs/UPSTREAM_SYNC.md)
- [System screen porting record](docs/SYSTEM_PORTING.md)
- [Local models porting record](docs/LOCAL_MODELS_PORTING.md)

## Implemented foundation

- Dashboard auth discovery, token validation, password login and WebSocket ticket issuance.
- Browser WebSocket JSON-RPC transport with the 102 method constants extracted from the Android client, request correlation and incoming-frame classification.
- Session history list/search, archived filter, branch lineage, read-only transcript inspection, and pin/archive/delete actions protected by the upstream mutation-snapshot fence.
- Seven source-derived theme presets and shared design tokens.
- Initial System port for host/gateway status and lifecycle, migration preflight/start with action polling, portal, curator controls, and credential-pool management; remaining System administration workflows are explicitly tracked.
- Production single-origin Docker image with a container smoke test.

The session transcript is currently read-only: sending chat messages, live event reducers, reconnect/replay, project grouping, bulk cleanup, and the remaining feature screens are not yet complete. Unit tests validate individual modules; they do not imply full feature parity. See [FEATURE_PARITY.md](docs/FEATURE_PARITY.md) for exact status.

## Development

Requires Node.js 22+ and npm 10+.

```bash
npm ci
npm run dev
```

The Vue client runs at `http://localhost:5173`; the Node service runs at `http://localhost:3000`. In production, Docker serves the built client from Node. The Node service is not an upstream Hermes dashboard proxy. Run checks with `npm run typecheck`, `npm run build`, and `npm test`.

The initial client foundation includes source-derived theme palettes, endpoint URL handling, REST auth-mode transport, dashboard token/password authentication, WebSocket ticket minting, a direct JSON-RPC WebSocket transport and frame classification. Full event replay, reconnect, native OAuth and feature-level parity are still in progress. Implementation status is tracked in `docs/FEATURE_PARITY.md`.


## Upstream tracking

```bash
npm run upstream:check
npm run upstream:diff
npm run upstream:report
```

These commands compare the pinned upstream baseline with the current Hermes Mobile `main` branch. See [UPSTREAM_SYNC.md](docs/UPSTREAM_SYNC.md) for the safe review/update procedure.
