#!/bin/sh
set -eu

APP_DIR="/home/container/.hermes-app"
HERMES_BIN="$APP_DIR/venv/bin/hermes"
CLOUDFLARED_BIN="$APP_DIR/bin/cloudflared"
DASHBOARD_PORT="${HERMES_DASHBOARD_PORT:-9119}"
PROXY_PORT="${HERMES_PROXY_BIND_PORT:-9118}"
SERVER_PORT="${SERVER_PORT:-${PORT:-25219}}"
export PORT="${PORT:-$SERVER_PORT}"

: "${HERMES_CLOUDFLARE_TUNNEL_TOKEN:?HERMES_CLOUDFLARE_TUNNEL_TOKEN is required}"
: "${HERMES_PROXY_SHARED_SECRET:?HERMES_PROXY_SHARED_SECRET is required}"

if [ ! -x "$HERMES_BIN" ]; then
  echo "[hermes-start] Hermes executable not found: $HERMES_BIN" >&2
  exit 1
fi

WEB_DIST="$APP_DIR/src/hermes_cli/web_dist"
mkdir -p "$WEB_DIST" "$APP_DIR/bin"
PROXY_SCRIPT="$APP_DIR/hermes_dashboard_proxy.py"
if [ ! -s "$PROXY_SCRIPT" ]; then
  curl -fsSL --retry 3 "https://raw.githubusercontent.com/RaafetDev/hermes-web/main/deploy/hermes_dashboard_proxy.py" -o "$PROXY_SCRIPT"
  chmod 600 "$PROXY_SCRIPT"
fi
if [ ! -s "$WEB_DIST/index.html" ]; then
  cat > "$WEB_DIST/index.html" <<'HTML'
<!doctype html>
<html lang="en"><meta charset="utf-8"><title>Hermes Dashboard API</title>
<body>Hermes Dashboard API is running. Open the Hermes Web client.</body></html>
HTML
fi

if [ ! -x "$CLOUDFLARED_BIN" ]; then
  available_kb="$(df -Pk "$APP_DIR" | awk 'NR == 2 {print $4}')"
  if [ "${available_kb:-0}" -lt 50000 ]; then
    echo "[hermes-start] Not enough free disk space to install cloudflared." >&2
    exit 1
  fi
  case "$(uname -m)" in
    x86_64|amd64) asset="cloudflared-linux-amd64" ;;
    aarch64|arm64) asset="cloudflared-linux-arm64" ;;
    *) echo "[hermes-start] Unsupported architecture: $(uname -m)" >&2; exit 1 ;;
  esac
  echo "[hermes-start] Installing cloudflared..."
  curl -fsSL --retry 3 "https://github.com/cloudflare/cloudflared/releases/latest/download/$asset" -o "$CLOUDFLARED_BIN"
  chmod 700 "$CLOUDFLARED_BIN"
fi

echo "[hermes-start] Starting the existing Hermes Gateway on port $SERVER_PORT..."
"$HERMES_BIN" gateway run --no-supervise &
gateway_pid=$!

dashboard_pid=""
proxy_pid=""
tunnel_pid=""
supervise() {
  child_pid=""
  trap 'if [ -n "$child_pid" ]; then kill "$child_pid" 2>/dev/null || true; fi; exit 0' INT TERM
  while true; do
    "$@" &
    child_pid=$!
    wait "$child_pid" || true
    echo "[hermes-start] Supervised process exited; retrying in 5 seconds." >&2
    sleep 5
  done
}
cleanup() {
  for pid in "$tunnel_pid" "$proxy_pid" "$dashboard_pid" "$gateway_pid"; do
    if [ -n "$pid" ]; then kill "$pid" 2>/dev/null || true; fi
  done
  for pid in "$tunnel_pid" "$proxy_pid" "$dashboard_pid" "$gateway_pid"; do
    if [ -n "$pid" ]; then wait "$pid" 2>/dev/null || true; fi
  done
}
trap cleanup EXIT INT TERM

gateway_ready=0
for _ in $(seq 1 30); do
  if python3 -c 'import socket,sys; s=socket.create_connection(("127.0.0.1", int(sys.argv[1])), timeout=1); s.close()' "$SERVER_PORT" 2>/dev/null; then
    gateway_ready=1
    break
  fi
  if ! kill -0 "$gateway_pid" 2>/dev/null; then
    echo "[hermes-start] Hermes Gateway exited during startup." >&2
    exit 1
  fi
  sleep 1
done
if [ "$gateway_ready" -ne 1 ]; then
  echo "[hermes-start] Hermes Gateway did not bind port $SERVER_PORT." >&2
  exit 1
fi

echo "[hermes-start] Starting the loopback Hermes Dashboard API on port $DASHBOARD_PORT..."
"$HERMES_BIN" dashboard --host 127.0.0.1 --port "$DASHBOARD_PORT" --skip-build --no-open &
dashboard_pid=$!

dashboard_ready=0
for _ in $(seq 1 40); do
  if curl -fsS --max-time 2 "http://127.0.0.1:$DASHBOARD_PORT/api/health" -o /dev/null 2>/dev/null; then
    dashboard_ready=1
    break
  fi
  if ! kill -0 "$dashboard_pid" 2>/dev/null; then
    echo "[hermes-start] Hermes Dashboard API exited during startup." >&2
    exit 1
  fi
  sleep 1
done
if [ "$dashboard_ready" -ne 1 ]; then
  echo "[hermes-start] Hermes Dashboard API did not become healthy." >&2
  exit 1
fi

echo "[hermes-start] Starting the shared-secret local proxy on port $PROXY_PORT..."
supervise env HERMES_DASHBOARD_PORT="$DASHBOARD_PORT" HERMES_PROXY_BIND_PORT="$PROXY_PORT" \
  python3 "$APP_DIR/hermes_dashboard_proxy.py" &
proxy_pid=$!

proxy_ready=0
for _ in $(seq 1 20); do
  if curl -fsS --max-time 2 \
    -H "X-Hermes-Proxy-Secret: $HERMES_PROXY_SHARED_SECRET" \
    "http://127.0.0.1:$PROXY_PORT/_health" -o /dev/null 2>/dev/null; then
    proxy_ready=1
    break
  fi
  sleep 1
done
if [ "$proxy_ready" -ne 1 ]; then
  echo "[hermes-start] Private Dashboard proxy did not become healthy." >&2
  exit 1
fi

echo "[hermes-start] Connecting the private Dashboard proxy to Cloudflare Tunnel..."
supervise "$CLOUDFLARED_BIN" tunnel run --token "$HERMES_CLOUDFLARE_TUNNEL_TOKEN" &
tunnel_pid=$!

echo "[hermes-start] Gateway, Dashboard API, private proxy and Cloudflare Tunnel are running."
wait "$gateway_pid"
