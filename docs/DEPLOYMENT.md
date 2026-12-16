# Deployment

## Local development

Requires Node.js 22+ and npm 10+.

```bash
cp .env.example .env
npm ci
npm run dev
```

The Vue client is served by Vite at `http://localhost:5173`; the Node API runs at `http://localhost:3000`. The development Vite server proxies its own `/api` paths to Node.

## Docker

```bash
cp .env.example .env
docker compose up --build -d
docker compose logs -f hermes-web
```

The container serves the compiled Vue application and Node API on port 3000. A health check is available at `GET /api/health`. The image runs as the unprivileged `node` user, uses a read-only root filesystem in Compose, drops Linux capabilities and enables `no-new-privileges`.

## TLS and reverse proxy

The container does not terminate TLS. Put it behind a trusted HTTPS reverse proxy and set `TRUST_PROXY=true` only when the proxy is the only trusted upstream hop. Preserve WebSocket upgrade headers for `/api/ws` only if a future same-origin gateway proxy is deployed; the current client connects directly to the configured Hermes dashboard.

Use HTTPS for the Hermes dashboard. Browser mixed-content restrictions can block an HTTP dashboard when Hermes Web itself is loaded over HTTPS.

## Important current boundaries

- This is a private/self-hosted single-user style web client, not a multi-tenant SaaS service. The hosted UI is protected by HTTP Basic Auth when `SERVE_CLIENT=true`; the server fails closed with `503` if the username or password is missing. The health endpoint is intentionally exempt for hosting health checks. Use a unique strong password and still prefer a private network, VPN or trusted access proxy.
- The Node server currently serves static assets and its own health endpoint. It is **not** an upstream Hermes reverse proxy and does not store dashboard credentials.
- The browser connects directly to the configured Hermes dashboard. Cross-origin REST login requires the upstream dashboard to permit the web origin through credentialed CORS. `CORS_ORIGIN` configures this Node service only; it does not alter CORS on the upstream dashboard.
- Browser cookies are managed by the browser. Cookie-based login may fail when upstream cookie SameSite/Secure policy or CORS settings do not permit the configured deployment topology.
- The Content Security Policy allows `https:`, `http:`, `wss:` and `ws:` connections because the Hermes dashboard URL is user-configurable. `ServerEndpoint` rejects embedded credentials and restricts requests to the configured origin/path; cleartext HTTP is explicitly warned about.
- `service-worker.js` and `manifest.webmanifest` are served with `Cache-Control: no-cache` so PWA updates are not pinned by the immutable asset cache.
- Browser WebSocket handshakes cannot include arbitrary custom headers. Exact custom-header and client-certificate parity needs a separately threat-modelled Node transport bridge; none is enabled in this release.
- Native PKCE login, automatic reconnect, replay, server-request handlers and feature-level chat screens remain incomplete. See [FEATURE_PARITY.md](FEATURE_PARITY.md) and [PLATFORM_DIFFERENCES.md](PLATFORM_DIFFERENCES.md).

## Environment

| Variable | Purpose |
|---|---|
| `PORT` | Node listener port (default `3000`) |
| `SERVE_CLIENT` | Serve `client/dist` from Node in production (`true` in Docker) |
| `TRUST_PROXY` | Trust one configured reverse proxy when set to `true`; leave false otherwise |
| `CORS_ORIGIN` | Optional comma-separated origins for this Node API; not the upstream dashboard CORS setting |
| `HERMES_WEB_AUTH_USERNAME` | Required username for hosted UI Basic Auth when `SERVE_CLIENT=true` |
| `HERMES_WEB_AUTH_PASSWORD` | Required password for hosted UI Basic Auth; keep secret and do not commit it |

Do not place Hermes tokens, passwords, client private keys or certificates in this environment file.
