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

## TLS and same-origin Hermes proxy

The container does not terminate browser-facing TLS. Put it behind a trusted HTTPS reverse proxy and set `TRUST_PROXY=true` only when that proxy is the only trusted upstream hop.

When `HERMES_UPSTREAM_URL` is configured, the Node server exposes a same-origin REST and WebSocket bridge at `/proxy/`. The runtime `/config.js` then selects that URL as the default endpoint, so browser requests do not depend on upstream credentialed CORS. The bridge forwards REST streams and WebSocket upgrades, rewrites the upstream `Host`/`Origin` to the loopback Dashboard origin, strips the UI-auth cookie before forwarding, and rewrites upstream cookie paths and redirects for the `/proxy/` prefix.

### Bot-Hosting + Cloudflare Tunnel

The checked-in `deploy/start-bot-hosting.sh` preserves the existing `hermes gateway run --no-supervise` process and starts the loopback Dashboard API on `127.0.0.1:9119`, the private Python bridge on `127.0.0.1:9118`, and `cloudflared`. The Cloudflare Tunnel hostname `hermes.raafet.sbs` routes to the private bridge; no inbound Bot-Hosting port is opened.

The Python bridge requires `HERMES_PROXY_SHARED_SECRET`, compares it in constant time, strips that header, and rewrites `Host`/`Origin`/Referer to `http://127.0.0.1:9119` before forwarding to Hermes. Requests without the shared secret receive 403. Cloudflare provides the public HTTPS certificate; the Node proxy connects to `https://hermes.raafet.sbs` and injects the matching server-only `HERMES_UPSTREAM_PROXY_SECRET`.

When `HERMES_PROXY_MANAGED_AUTH=true`, the browser uses only the non-secret marker `proxy-managed`. The Bot-Hosting bridge replaces that marker—or a missing Authorization header—with the existing server-side `GATEWAY_TOKEN` for REST requests and WebSocket token query parameters. The actual gateway token never enters the browser or Render environment. Explicit user-supplied Bearer tokens remain supported.

For this topology, set Node-side `HERMES_UPSTREAM_HOST_HEADER=hermes.raafet.sbs` and `HERMES_UPSTREAM_ORIGIN=https://hermes.raafet.sbs` so Cloudflare hostname routing remains intact. The local Python bridge performs the final loopback rewrite. Store `HERMES_CLOUDFLARE_TUNNEL_TOKEN`, `HERMES_PROXY_SHARED_SECRET` and `GATEWAY_TOKEN` as secret Bot-Hosting environment variables; never commit them or place them in browser config.

The upstream URL is fixed in server environment configuration; request parameters cannot choose a target. Remote upstreams **must use HTTPS**. HTTP is accepted only for loopback development. A private/self-signed HTTPS endpoint can be pinned with `HERMES_UPSTREAM_CA_BASE64`. If the upstream tunnel has its own access gate, `HERMES_UPSTREAM_PROXY_SECRET` is injected as a server-to-server header and is never sent to the browser.

Browser-facing hosted UI authentication uses HTTP Basic Auth once, then exchanges it for a signed, HttpOnly, Secure (production), SameSite=Strict session cookie. This allows subsequent Hermes Bearer-token requests and WebSocket handshakes to remain authenticated to the web UI without overwriting the Hermes `Authorization` header. WebSocket upgrades are authenticated separately because Express middleware does not receive upgrade requests.

## Important current boundaries

- This is a private/self-hosted single-user style web client, not a multi-tenant SaaS service. The hosted UI fails closed with `503` unless username, password and signing secret are configured. The health endpoint is intentionally exempt for hosting health checks. Use a unique strong password and a long random signing secret.
- The Node server can proxy to one fixed Hermes Dashboard origin. It does not store Hermes dashboard credentials or select an upstream from user-controlled request data.
- The same-origin proxy solves browser CORS for a reachable upstream; it does not create network reachability. The configured upstream/tunnel must be online and reachable from the Node host.
- Cookie-based upstream login is forwarded through the proxy. Upstream `Set-Cookie` Domain attributes are removed and paths are scoped beneath `/proxy/`.
- Browser WebSocket APIs cannot attach arbitrary user-defined headers. The bridge forwards browser handshake headers and token/ticket query parameters, and injects only its configured private-tunnel secret. Exact client-certificate and arbitrary custom-header parity is not claimed.
- The Content Security Policy allows `https:`, `http:`, `wss:` and `ws:` connections for direct user-selected endpoints. `ServerEndpoint` rejects embedded credentials and restricts requests to the configured origin/path; cleartext HTTP is explicitly warned about.
- `service-worker.js` and `manifest.webmanifest` are served with `Cache-Control: no-cache`; all `/proxy/` requests bypass service-worker caching.
- Native PKCE login, automatic reconnect, replay, server-request handlers and feature-level chat screens remain incomplete. See [FEATURE_PARITY.md](FEATURE_PARITY.md) and [PLATFORM_DIFFERENCES.md](PLATFORM_DIFFERENCES.md).

## Environment

| Variable | Purpose |
|---|---|
| `PORT` | Node listener port (default `3000`) |
| `SERVE_CLIENT` | Serve `client/dist` from Node in production (`true` in Docker) |
| `TRUST_PROXY` | Trust one configured reverse proxy when set to `true`; leave false otherwise |
| `CORS_ORIGIN` | Optional comma-separated origins for this Node API; not the upstream Dashboard CORS setting |
| `HERMES_WEB_AUTH_USERNAME` | Required username for hosted UI Basic Auth |
| `HERMES_WEB_AUTH_PASSWORD` | Required hosted UI password |
| `HERMES_WEB_AUTH_SECRET` | Required long random HMAC secret for the HttpOnly UI session cookie |
| `HERMES_UPSTREAM_URL` | Optional fixed Hermes Dashboard origin; remote hosts must use HTTPS |\n| `HERMES_PROXY_MANAGED_AUTH` | Set `true` only when the Bot-Hosting bridge injects its server-side `GATEWAY_TOKEN` |
| `HERMES_UPSTREAM_HOST_HEADER` | Host header expected by the upstream Dashboard (default `127.0.0.1:9119`) |
| `HERMES_UPSTREAM_ORIGIN` | Origin expected by the upstream Dashboard (default `http://127.0.0.1:9119`) |
| `HERMES_UPSTREAM_CA_BASE64` | Optional base64-encoded CA certificate for a private/self-signed HTTPS upstream |
| `HERMES_UPSTREAM_PROXY_SECRET` | Server-only shared secret matching the Bot-Hosting Python bridge |

Do not place Hermes API tokens, upstream passwords, Cloudflare tunnel tokens, shared tunnel secrets, client private keys or certificates in browser configuration. Keep all tunnel secrets server-side.
