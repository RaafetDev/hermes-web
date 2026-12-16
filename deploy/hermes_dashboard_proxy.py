#!/usr/bin/env python3
"""Private local HTTP/WebSocket bridge for the Hermes Dashboard behind Cloudflare Tunnel.

Only requests carrying HERMES_PROXY_SHARED_SECRET are forwarded. The secret is
removed before forwarding; the Dashboard sees its trusted loopback Host/Origin.
"""
from __future__ import annotations

import http.client
import hmac
import os
import socket
import socketserver
import ssl
import threading
from urllib.parse import parse_qsl, urlencode, urlsplit, urlunsplit
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

DASHBOARD_HOST = os.environ.get("HERMES_DASHBOARD_HOST", "127.0.0.1")
DASHBOARD_PORT = int(os.environ.get("HERMES_DASHBOARD_PORT", "9119"))
BIND_HOST = os.environ.get("HERMES_PROXY_BIND_HOST", "127.0.0.1")
BIND_PORT = int(os.environ.get("HERMES_PROXY_BIND_PORT", "9118"))
SHARED_SECRET = os.environ.get("HERMES_PROXY_SHARED_SECRET", "")
GATEWAY_TOKEN = os.environ.get("GATEWAY_TOKEN", "")
INTERNAL_ORIGIN = f"http://127.0.0.1:{DASHBOARD_PORT}"
INTERNAL_HOST = f"127.0.0.1:{DASHBOARD_PORT}"
MAX_BODY_BYTES = 32 * 1024 * 1024
HOP_BY_HOP = {
    "connection", "keep-alive", "proxy-authenticate", "proxy-authorization",
    "te", "trailer", "transfer-encoding", "upgrade",
}


def rewrite_managed_token_query(path: str) -> str:
    if not GATEWAY_TOKEN:
        return path
    parts = urlsplit(path)
    query = [
        (key, GATEWAY_TOKEN if key == "token" and value == "proxy-managed" else value)
        for key, value in parse_qsl(parts.query, keep_blank_values=True)
    ]
    return urlunsplit((parts.scheme, parts.netloc, parts.path, urlencode(query), parts.fragment))


class HermesDashboardProxyHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"
    rbufsize = 0
    wbufsize = 0
    server_version = "HermesTunnel"
    sys_version = ""

    def log_message(self, _format: str, *_args: object) -> None:
        # Never log query strings: WebSocket tickets can appear there.
        from urllib.parse import urlsplit
        path = urlsplit(self.path).path
        print(f"[hermes-tunnel] {self.command} {path}", flush=True)

    def _authorized(self) -> bool:
        supplied = self.headers.get("X-Hermes-Proxy-Secret", "")
        if SHARED_SECRET and hmac.compare_digest(supplied, SHARED_SECRET):
            return True
        self._send_plain(403, b"Forbidden\n")
        return False

    def _send_plain(self, status: int, body: bytes) -> None:
        self.send_response_only(status)
        self.send_header("Content-Type", "text/plain; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Cache-Control", "no-store")
        self.send_header("Connection", "close")
        self.end_headers()
        self.wfile.write(body)
        self.wfile.flush()
        self.close_connection = True

    def _forward_headers(self) -> dict[str, str]:
        headers: dict[str, str] = {}
        for name, value in self.headers.items():
            lower = name.lower()
            if lower in HOP_BY_HOP or lower == "x-hermes-proxy-secret":
                continue
            if lower in {"host", "origin", "referer", "content-length"}:
                continue
            headers[name] = value
        headers["Host"] = INTERNAL_HOST
        headers["Origin"] = INTERNAL_ORIGIN
        headers["Referer"] = INTERNAL_ORIGIN + "/"
        authorization = headers.get("Authorization", "")
        if GATEWAY_TOKEN and (not authorization or authorization == "Bearer proxy-managed" or authorization.startswith("Basic ")):
            headers["Authorization"] = f"Bearer {GATEWAY_TOKEN}"
        return headers

    def _proxy_http(self) -> None:
        if not self._authorized():
            return
        transfer_encoding = self.headers.get("Transfer-Encoding", "")
        if transfer_encoding:
            self._send_plain(411, b"Chunked request bodies are not supported by this local bridge.\n")
            return
        try:
            content_length = int(self.headers.get("Content-Length", "0"))
        except ValueError:
            self._send_plain(400, b"Invalid Content-Length.\n")
            return
        if content_length < 0 or content_length > MAX_BODY_BYTES:
            self._send_plain(413, b"Request body exceeds the bridge limit.\n")
            return
        body = self.rfile.read(content_length) if content_length else None

        connection = http.client.HTTPConnection(DASHBOARD_HOST, DASHBOARD_PORT, timeout=120)
        try:
            connection.request(self.command, self.path, body=body, headers=self._forward_headers())
            upstream = connection.getresponse()
            upstream_length = upstream.getheader("Content-Length")
            no_body = self.command == "HEAD" or upstream.status in (204, 304)
            self.send_response_only(upstream.status, upstream.reason)
            for name, value in upstream.getheaders():
                lower = name.lower()
                if lower in HOP_BY_HOP or lower == "content-length":
                    continue
                self.send_header(name, value)
            if upstream_length is not None:
                self.send_header("Content-Length", upstream_length)
            elif not no_body:
                self.send_header("Transfer-Encoding", "chunked")
            self.end_headers()

            if not no_body:
                while True:
                    chunk = upstream.read(64 * 1024)
                    if not chunk:
                        break
                    if upstream_length is None:
                        self.wfile.write(f"{len(chunk):X}\r\n".encode("ascii"))
                        self.wfile.write(chunk)
                        self.wfile.write(b"\r\n")
                    else:
                        self.wfile.write(chunk)
                if upstream_length is None:
                    self.wfile.write(b"0\r\n\r\n")
            self.wfile.flush()
        except (OSError, http.client.HTTPException) as error:
            if not self.wfile.closed:
                try:
                    self._send_plain(502, f"Dashboard unavailable: {type(error).__name__}\n".encode("ascii"))
                except OSError:
                    pass
        finally:
            connection.close()

    def _proxy_websocket(self) -> None:
        if not self._authorized():
            return
        upstream: socket.socket | None = None
        try:
            upstream = socket.create_connection((DASHBOARD_HOST, DASHBOARD_PORT), timeout=10)
            upstream.settimeout(None)
            path = rewrite_managed_token_query(self.path)
            lines = [f"{self.command} {path} HTTP/1.1"]
            saw_authorization = False
            for name, value in self.headers.items():
                lower = name.lower()
                if lower == "x-hermes-proxy-secret":
                    continue
                if lower == "host":
                    value = INTERNAL_HOST
                elif lower == "origin":
                    value = INTERNAL_ORIGIN
                elif lower == "referer":
                    value = INTERNAL_ORIGIN + "/"
                elif lower == "authorization":
                    if value.startswith("Basic "):
                        continue
                    if GATEWAY_TOKEN and value == "Bearer proxy-managed":
                        value = f"Bearer {GATEWAY_TOKEN}"
                    saw_authorization = True
                lines.append(f"{name}: {value}")
            if GATEWAY_TOKEN and not saw_authorization:
                lines.append(f"Authorization: Bearer {GATEWAY_TOKEN}")
            upstream.sendall(("\r\n".join(lines) + "\r\n\r\n").encode("latin-1"))

            response = bytearray()
            while b"\r\n\r\n" not in response:
                chunk = upstream.recv(4096)
                if not chunk:
                    raise ConnectionError("Dashboard closed before WebSocket handshake")
                response.extend(chunk)
                if len(response) > 64 * 1024:
                    raise ConnectionError("Dashboard WebSocket handshake headers too large")
            self.connection.sendall(response)
            if not response.startswith(b"HTTP/1.1 101 "):
                return

            self.close_connection = True

            def relay(source: socket.socket, destination: socket.socket) -> None:
                try:
                    while True:
                        data = source.recv(64 * 1024)
                        if not data:
                            break
                        destination.sendall(data)
                except (OSError, ssl.SSLError):
                    pass
                finally:
                    try:
                        destination.shutdown(socket.SHUT_WR)
                    except OSError:
                        pass

            client_to_upstream = threading.Thread(
                target=relay, args=(self.connection, upstream), daemon=True
            )
            client_to_upstream.start()
            relay(upstream, self.connection)
            client_to_upstream.join(timeout=2)
        except (OSError, ssl.SSLError, ConnectionError) as error:
            try:
                if not self.wfile.closed:
                    self._send_plain(502, f"WebSocket unavailable: {type(error).__name__}\n".encode("ascii"))
            except OSError:
                pass
        finally:
            if upstream is not None:
                try:
                    upstream.close()
                except OSError:
                    pass

    def do_GET(self) -> None:
        if self.path == "/_health":
            if self._authorized():
                body = b'{"status":"ok"}'
                self.send_response_only(200)
                self.send_header("Content-Type", "application/json")
                self.send_header("Content-Length", str(len(body)))
                self.send_header("Cache-Control", "no-store")
                self.end_headers()
                self.wfile.write(body)
            return
        if self.headers.get("Upgrade", "").lower() == "websocket":
            self._proxy_websocket()
        else:
            self._proxy_http()

    def do_HEAD(self) -> None:
        self._proxy_http()

    def do_POST(self) -> None:
        self._proxy_http()

    def do_PUT(self) -> None:
        self._proxy_http()

    def do_PATCH(self) -> None:
        self._proxy_http()

    def do_DELETE(self) -> None:
        self._proxy_http()

    def do_OPTIONS(self) -> None:
        self._proxy_http()


class HermesProxyServer(ThreadingHTTPServer):
    daemon_threads = True
    allow_reuse_address = True


def main() -> None:
    if len(SHARED_SECRET) < 32:
        raise SystemExit("HERMES_PROXY_SHARED_SECRET must be at least 32 characters")
    server = HermesProxyServer((BIND_HOST, BIND_PORT), HermesDashboardProxyHandler)
    print(
        f"[hermes-tunnel] listening on {BIND_HOST}:{BIND_PORT}; forwarding to "
        f"{DASHBOARD_HOST}:{DASHBOARD_PORT}",
        flush=True,
    )
    try:
        server.serve_forever(poll_interval=0.5)
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
