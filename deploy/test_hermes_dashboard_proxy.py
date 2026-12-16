from __future__ import annotations

import importlib.util
import json
import os
import threading
import unittest
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from urllib.error import HTTPError
from urllib.request import Request, urlopen
from pathlib import Path


class FakeDashboardHandler(BaseHTTPRequestHandler):
    protocol_version = "HTTP/1.1"

    def _respond(self) -> None:
        length = int(self.headers.get("Content-Length", "0"))
        body = self.rfile.read(length) if length else b""
        payload = {
            "method": self.command,
            "path": self.path,
            "host": self.headers.get("Host"),
            "origin": self.headers.get("Origin"),
            "authorization": self.headers.get("Authorization"),
            "secret": self.headers.get("X-Hermes-Proxy-Secret"),
            "body": body.decode("utf-8"),
        }
        encoded = json.dumps(payload).encode("utf-8")
        self.send_response(200)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(encoded)))
        self.send_header("Set-Cookie", "dashboard_session=ok; Path=/")
        self.end_headers()
        self.wfile.write(encoded)

    def do_GET(self) -> None:
        self._respond()

    def do_POST(self) -> None:
        self._respond()

    def log_message(self, *_args: object) -> None:
        pass


class DashboardProxyTests(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.secret = "test-private-tunnel-secret-" + ("x" * 40)
        cls.dashboard = ThreadingHTTPServer(("127.0.0.1", 0), FakeDashboardHandler)
        cls.dashboard_port = cls.dashboard.server_address[1]
        os.environ["HERMES_DASHBOARD_PORT"] = str(cls.dashboard_port)
        os.environ["HERMES_PROXY_SHARED_SECRET"] = cls.secret
        os.environ["GATEWAY_TOKEN"] = "test-gateway-token"
        spec = importlib.util.spec_from_file_location(
            "hermes_dashboard_proxy",
            Path(__file__).with_name("hermes_dashboard_proxy.py"),
        )
        assert spec and spec.loader
        cls.proxy_module = importlib.util.module_from_spec(spec)
        spec.loader.exec_module(cls.proxy_module)
        cls.proxy = cls.proxy_module.HermesProxyServer(
            ("127.0.0.1", 0), cls.proxy_module.HermesDashboardProxyHandler
        )
        cls.proxy_port = cls.proxy.server_address[1]
        cls.dashboard_thread = threading.Thread(target=cls.dashboard.serve_forever, daemon=True)
        cls.proxy_thread = threading.Thread(target=cls.proxy.serve_forever, daemon=True)
        cls.dashboard_thread.start()
        cls.proxy_thread.start()
        cls.origin = f"http://127.0.0.1:{cls.proxy_port}"

    @classmethod
    def tearDownClass(cls) -> None:
        cls.proxy.shutdown()
        cls.dashboard.shutdown()
        cls.proxy.server_close()
        cls.dashboard.server_close()
        cls.proxy_thread.join(timeout=2)
        cls.dashboard_thread.join(timeout=2)

    def test_private_health_requires_the_shared_secret(self) -> None:
        with self.assertRaises(HTTPError) as raised:
            urlopen(f"{self.origin}/_health", timeout=3)
        self.assertEqual(raised.exception.code, 403)
        request = Request(
            f"{self.origin}/_health",
            headers={"X-Hermes-Proxy-Secret": self.secret},
        )
        with urlopen(request, timeout=3) as response:
            self.assertEqual(response.status, 200)
            self.assertEqual(json.loads(response.read()), {"status": "ok"})

    def test_rest_bridge_rewrites_loopback_headers_and_removes_private_secret(self) -> None:
        request = Request(
            f"{self.origin}/api/health?profile=default",
            headers={"X-Hermes-Proxy-Secret": self.secret, "Origin": "https://public.example"},
        )
        with urlopen(request, timeout=3) as response:
            payload = json.loads(response.read())
            self.assertEqual(response.status, 200)
            self.assertEqual(payload["path"], "/api/health?profile=default")
            self.assertEqual(payload["host"], f"127.0.0.1:{self.dashboard_port}")
            self.assertEqual(payload["origin"], f"http://127.0.0.1:{self.dashboard_port}")
            self.assertIsNone(payload["secret"])
            self.assertIn("dashboard_session=ok", response.headers.get("Set-Cookie", ""))

    def test_rest_bridge_injects_server_gateway_token_without_browser_secret(self) -> None:
        request = Request(
            f"{self.origin}/api/status",
            headers={"X-Hermes-Proxy-Secret": self.secret},
        )
        with urlopen(request, timeout=3) as response:
            payload = json.loads(response.read())
        self.assertEqual(payload["authorization"], "Bearer test-gateway-token")

    def test_rest_bridge_preserves_an_explicit_user_token(self) -> None:
        request = Request(
            f"{self.origin}/api/status",
            headers={
                "X-Hermes-Proxy-Secret": self.secret,
                "Authorization": "Bearer user-supplied-token",
            },
        )
        with urlopen(request, timeout=3) as response:
            payload = json.loads(response.read())
        self.assertEqual(payload["authorization"], "Bearer user-supplied-token")

    def test_websocket_managed_token_query_is_replaced_only_for_proxy_marker(self) -> None:
        rewritten = self.proxy_module.rewrite_managed_token_query(
            "/api/ws?token=proxy-managed&profile=default"
        )
        self.assertEqual(
            rewritten,
            "/api/ws?token=test-gateway-token&profile=default",
        )
        user_token = self.proxy_module.rewrite_managed_token_query(
            "/api/ws?token=user-token&profile=default"
        )
        self.assertEqual(user_token, "/api/ws?token=user-token&profile=default")

    def test_rest_bridge_preserves_post_body(self) -> None:
        body = b'{"prompt":"keep this body"}'
        request = Request(
            f"{self.origin}/api/sessions",
            data=body,
            method="POST",
            headers={
                "Content-Type": "application/json",
                "X-Hermes-Proxy-Secret": self.secret,
            },
        )
        with urlopen(request, timeout=3) as response:
            payload = json.loads(response.read())
        self.assertEqual(payload["method"], "POST")
        self.assertEqual(payload["body"], body.decode("utf-8"))


if __name__ == "__main__":
    unittest.main()
