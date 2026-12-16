import assert from "node:assert/strict";
import { after, test } from "node:test";
import type { AddressInfo } from "node:net";
import { app } from "./app.js";

const server = app.listen(0, "127.0.0.1");
const origin = await new Promise<string>((resolve) => {
  server.once("listening", () => {
    const address = server.address() as AddressInfo;
    resolve(`http://127.0.0.1:${address.port}`);
  });
});

after(async () => {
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

test("CSP permits user-selected Hermes dashboard HTTP, HTTPS and WebSocket transports", async () => {
  const response = await fetch(`${origin}/api/health`);
  const policy = response.headers.get("content-security-policy") ?? "";
  assert.match(policy, /connect-src[^;]*https:/);
  assert.match(policy, /connect-src[^;]*http:/);
  assert.match(policy, /connect-src[^;]*wss:/);
  assert.match(policy, /connect-src[^;]*ws:/);
});

test("unknown routes return a stable JSON 404", async () => {
  const response = await fetch(`${origin}/api/not-a-route`);
  assert.equal(response.status, 404);
  assert.deepEqual(await response.json(), {
    error: { code: "NOT_FOUND", message: "Route not found" }
  });
});
