import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { AddressInfo } from "node:net";
import express from "express";
import { app } from "./app.js";
import { createBasicAuthMiddleware } from "./security/basicAuth.js";

const server = app.listen(0, "127.0.0.1");
const origin = await new Promise<string>((resolve) => {
  server.once("listening", () => {
    const address = server.address() as AddressInfo;
    resolve(`http://127.0.0.1:${address.port}`);
  });
});

after(async () => {
  server.closeAllConnections();
  await new Promise<void>((resolve, reject) => {
    server.close((error) => error ? reject(error) : resolve());
  });
});

test("health endpoint returns service identity without exposing framework headers", async () => {
  const response = await fetch(`${origin}/api/health`);
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-powered-by"), null);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.deepEqual(await response.json(), {
    status: "ok",
    service: "hermes-web",
    version: "0.1.0"
  });
});

test("hosted UI Basic Auth challenges, rejects wrong credentials and accepts the configured user", async () => {
  const protectedApp = express();
  protectedApp.use(createBasicAuthMiddleware({ username: "hermes-admin", password: "test-only-secret", secret: "test-session-secret" }));
  protectedApp.get("/", (_request, response) => response.status(200).send("private"));
  const protectedServer = protectedApp.listen(0, "127.0.0.1");
  const protectedOrigin = await new Promise<string>((resolve) => {
    protectedServer.once("listening", () => {
      const address = protectedServer.address() as AddressInfo;
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
  try {
    const anonymous = await fetch(protectedOrigin);
    assert.equal(anonymous.status, 401);
    await anonymous.arrayBuffer();
    assert.match(anonymous.headers.get("www-authenticate") ?? "", /Basic realm="Hermes Web"/);
    const rejected = await fetch(protectedOrigin, { headers: { authorization: `Basic ${Buffer.from("hermes-admin:wrong").toString("base64")}` } });
    assert.equal(rejected.status, 401);
    await rejected.arrayBuffer();
    const accepted = await fetch(protectedOrigin, { headers: { authorization: `Basic ${Buffer.from("hermes-admin:test-only-secret").toString("base64")}` } });
    assert.equal(accepted.status, 200);
    assert.equal(await accepted.text(), "private");
    const cookie = accepted.headers.get("set-cookie")?.split(";")[0];
    assert.ok(cookie);
    const bearerRequest = await fetch(protectedOrigin, { headers: { authorization: "Bearer upstream-token", cookie } });
    assert.equal(bearerRequest.status, 200);
    assert.equal(await bearerRequest.text(), "private");
  } finally {
    protectedServer.closeAllConnections();
    await new Promise<void>((resolve, reject) => protectedServer.close(error => error ? reject(error) : resolve()));
  }
});

test("hosted UI Basic Auth fails closed when deployment credentials are missing", async () => {
  const protectedApp = express();
  protectedApp.use(createBasicAuthMiddleware({ username: undefined, password: undefined, secret: undefined }));
  protectedApp.get("/", (_request, response) => response.status(200).send("must not reach"));
  const protectedServer = protectedApp.listen(0, "127.0.0.1");
  const protectedOrigin = await new Promise<string>((resolve) => {
    protectedServer.once("listening", () => {
      const address = protectedServer.address() as AddressInfo;
      resolve(`http://127.0.0.1:${address.port}`);
    });
  });
  try {
    const response = await fetch(protectedOrigin);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), {
      error: { code: "WEB_AUTH_NOT_CONFIGURED", message: "Web access authentication is not configured." }
    });
  } finally {
    await new Promise<void>((resolve, reject) => protectedServer.close(error => error ? reject(error) : resolve()));
  }
});

test("CSP permits user-selected Hermes dashboard HTTP, HTTPS and WebSocket transports", async () => {
  const response = await fetch(`${origin}/api/health`);
  const policy = response.headers.get("content-security-policy") ?? "";
  assert.match(policy, /connect-src[^;]*https:/);
  assert.match(policy, /connect-src[^;]*http:/);
  assert.match(policy, /connect-src[^;]*wss:/);
  assert.match(policy, /connect-src[^;]*ws:/);
  await response.arrayBuffer();
});

test("unknown routes return a stable JSON 404", async () => {
  const response = await fetch(`${origin}/api/not-a-route`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: { code: "NOT_FOUND", message: "Route not found" }
  });
});
