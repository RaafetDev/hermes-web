import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createServer, type Server } from "node:http";
import net from "node:net";
import express from "express";
import { afterEach, test } from "node:test";
import { attachHermesProxyUpgrade, createHermesProxyMiddleware } from "./hermesProxy.js";
import { createWebAuthSessionToken } from "../security/basicAuth.js";

const servers: Server[] = [];
const serverSockets = new Map<Server, Set<net.Socket>>();
async function listen(server: Server): Promise<string> {
  servers.push(server);
  const sockets = new Set<net.Socket>();
  serverSockets.set(server, sockets);
  server.on("connection", socket => {
    sockets.add(socket);
    socket.once("close", () => sockets.delete(socket));
  });
  server.listen(0, "127.0.0.1");
  return new Promise(resolve => server.once("listening", () => {
    const address = server.address();
    if (!address || typeof address === "string") throw new Error("Test server did not bind a TCP port");
    resolve(`http://127.0.0.1:${address.port}`);
  }));
}
afterEach(async () => {
  await Promise.all(servers.splice(0).map(server => new Promise<void>(resolve => {
    // Node's closeAllConnections deliberately excludes upgraded WebSocket sockets.
    // Destroy every tracked TCP socket first so an upgrade test cannot hang teardown.
    for (const socket of serverSockets.get(server) ?? []) socket.destroy();
    serverSockets.delete(server);
    server.closeAllConnections();
    server.close(() => resolve());
  })));
});

test("REST proxy rewrites Host and Origin, forwards bearer/cookies and strips the UI session cookie", async () => {
  const upstream = createServer(async (request, response) => {
    const chunks: Buffer[] = [];
    for await (const chunk of request) chunks.push(Buffer.from(chunk));
    response.setHeader("content-type", "application/json");
    response.setHeader("set-cookie", "upstream_session=abc; Path=/; Domain=127.0.0.1; HttpOnly");
    response.setHeader("location", "http://127.0.0.1:9119/login");
    response.end(JSON.stringify({
      method: request.method,
      url: request.url,
      host: request.headers.host,
      origin: request.headers.origin,
      authorization: request.headers.authorization,
      cookie: request.headers.cookie,
      proxySecret: request.headers["x-hermes-proxy-secret"],
      body: Buffer.concat(chunks).toString("utf8")
    }));
  });
  const upstreamOrigin = await listen(upstream);
  const proxyApp = express();
  proxyApp.use("/proxy", createHermesProxyMiddleware({
    upstreamUrl: upstreamOrigin,
    upstreamHostHeader: "127.0.0.1:9119",
    upstreamOrigin: "http://127.0.0.1:9119",
    upstreamProxySecret: "shared-tunnel-secret"
  }));
  const proxyOrigin = await listen(createServer(proxyApp));
  const response = await fetch(`${proxyOrigin}/proxy/api/sessions?profile=work`, {
    method: "POST",
    headers: {
      authorization: "Bearer hermes-token",
      cookie: "hermes_web_session=ui-session; upstream_session=old",
      "content-type": "application/json"
    },
    body: JSON.stringify({ prompt: "hello" })
  });
  assert.equal(response.status, 200);
  const payload = await response.json() as Record<string, unknown>;
  assert.equal(payload.method, "POST");
  assert.equal(payload.url, "/api/sessions?profile=work");
  assert.equal(payload.host, "127.0.0.1:9119");
  assert.equal(payload.origin, "http://127.0.0.1:9119");
  assert.equal(payload.authorization, "Bearer hermes-token");
  assert.equal(payload.cookie, "upstream_session=old");
  assert.equal(payload.proxySecret, "shared-tunnel-secret");
  assert.equal(payload.body, JSON.stringify({ prompt: "hello" }));
  assert.match(response.headers.get("set-cookie") ?? "", /upstream_session=abc/);
  assert.doesNotMatch(response.headers.get("set-cookie") ?? "", /Domain=/i);
  assert.match(response.headers.get("set-cookie") ?? "", /Path=\/proxy\//);
  assert.equal(response.headers.get("location"), "/proxy/login");
});

test("proxy refuses cleartext remote upstreams but permits loopback development", () => {
  assert.throws(() => createHermesProxyMiddleware({ upstreamUrl: "http://example.com:38525" }), /Remote Hermes upstreams must use HTTPS/);
  assert.doesNotThrow(() => createHermesProxyMiddleware({ upstreamUrl: "http://127.0.0.1:9119" }));
});

test("REST proxy fails closed when no upstream is configured", async () => {
  const proxyApp = express();
  proxyApp.use("/proxy", createHermesProxyMiddleware({}));
  const origin = await listen(createServer(proxyApp));
  const response = await fetch(`${origin}/proxy/api/health`);
  assert.equal(response.status, 503);
  assert.deepEqual(await response.json(), {
    error: { code: "HERMES_UPSTREAM_NOT_CONFIGURED", message: "Hermes upstream tunnel is not configured." }
  });
});

test("REST proxy rejects paths outside the proxy prefix", async () => {
  const upstream = createServer((_request, response) => response.end("should not be called"));
  const upstreamOrigin = await listen(upstream);
  const proxyApp = express();
  proxyApp.use("/proxy", createHermesProxyMiddleware({ upstreamUrl: upstreamOrigin }));
  const origin = await listen(createServer(proxyApp));
  const response = await fetch(`${origin}/proxy`);
  assert.equal(response.status, 400);
});

test("WebSocket upgrade proxy authenticates the UI cookie and rewrites the gateway origin", async () => {
  const secret = "proxy-test-secret";
  const expires = Date.now() + 60_000;
  const sessionCookie = createWebAuthSessionToken(expires, secret);
  const upstream = createServer();
  const upstreamRequest: { current: { url?: string; host?: string; origin?: string; cookie?: string; proxySecret?: string } | null } = { current: null };
  upstream.on("upgrade", (request, socket) => {
    upstreamRequest.current = {
      url: request.url,
      host: request.headers.host,
      origin: request.headers.origin,
      cookie: request.headers.cookie,
      proxySecret: request.headers["x-hermes-proxy-secret"] as string | undefined
    };
    const key = request.headers["sec-websocket-key"] ?? "";
    const accept = createHash("sha1").update(`${key}258EAFA5-E914-47DA-95CA-C5AB0DC85B11`).digest("base64");
    socket.write([
      "HTTP/1.1 101 Switching Protocols",
      "Upgrade: websocket",
      "Connection: Upgrade",
      `Sec-WebSocket-Accept: ${accept}`,
      "",
      ""
    ].join("\r\n"));
  });
  const upstreamOrigin = await listen(upstream);
  const proxyApp = express();
  const proxyServer = createServer(proxyApp);
  attachHermesProxyUpgrade(proxyServer, {
    upstreamUrl: upstreamOrigin,
    upstreamHostHeader: "127.0.0.1:9119",
    upstreamOrigin: "http://127.0.0.1:9119",
    upstreamProxySecret: "shared-tunnel-secret",
    authUsername: "hermes-admin",
    authPassword: "test-password",
    authSecret: secret
  });
  const proxyOrigin = await listen(proxyServer);
  const address = new URL(proxyOrigin);
  const socket = net.createConnection(Number(address.port), "127.0.0.1");
  const responseText = await new Promise<string>((resolve, reject) => {
    let data = "";
    socket.on("connect", () => {
      socket.write([
        "GET /proxy/api/ws?ticket=one-use HTTP/1.1",
        `Host: 127.0.0.1:${address.port}`,
        "Upgrade: websocket",
        "Connection: Upgrade",
        "Sec-WebSocket-Key: dGhlIHNhbXBsZSBub25jZQ==",
        "Sec-WebSocket-Version: 13",
        "Origin: https://hermes-web.test",
        `Cookie: hermes_web_session=${sessionCookie}; upstream_session=keep`,
        "",
        ""
      ].join("\r\n"));
    });
    socket.on("data", chunk => {
      data += chunk.toString("utf8");
      if (data.includes("\r\n\r\n")) resolve(data);
    });
    socket.on("error", reject);
    setTimeout(() => reject(new Error("WebSocket proxy handshake timed out")), 3_000);
  });
  assert.match(responseText, /^HTTP\/1\.1 101 Switching Protocols/);
  assert.equal(upstreamRequest.current?.url, "/api/ws?ticket=one-use");
  assert.equal(upstreamRequest.current?.host, "127.0.0.1:9119");
  assert.equal(upstreamRequest.current?.origin, "http://127.0.0.1:9119");
  assert.equal(upstreamRequest.current?.cookie, "upstream_session=keep");
  assert.equal(upstreamRequest.current?.proxySecret, "shared-tunnel-secret");
  socket.destroy();
});
