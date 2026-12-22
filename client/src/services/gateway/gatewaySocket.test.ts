import { describe, expect, it, vi } from "vitest";
import { GatewayRpcError, HermesGatewaySocket } from "./gatewaySocket";
import { ServerEndpoint } from "../network/serverEndpoint";
import { mobileGatewayMethods } from "./methods";
import { createProfileLockPolicy, EMPTY_PROFILE_LOCK_POLICY } from "../profiles/profileLockPolicy";
import { commitProfileLockPolicy, refreshProfileLockPolicy } from "../profiles/profileLockRuntime";

class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  readyState = FakeWebSocket.CONNECTING;
  sent: string[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;

  constructor(readonly url: string) {}
  send(data: string): void { this.sent.push(data); }
  close(code = 1000, reason = ""): void {
    this.readyState = FakeWebSocket.CLOSED;
    this.onclose?.({ code, reason } as CloseEvent);
  }
  open(): void {
    this.readyState = FakeWebSocket.OPEN;
    this.onopen?.(new Event("open"));
  }
  receive(frame: unknown): void {
    this.onmessage?.({ data: JSON.stringify(frame) } as MessageEvent);
  }
}

describe("HermesGatewaySocket", () => {
  it("connects to the upstream path with the ticket query parameter", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/prefix/"), "ticket", "short-lived");
    expect(fake.url).toBe("wss://dashboard.test/prefix/api/ws?ticket=short-lived");
    fake.open();
    await opening;
    expect(client.status).toBe("open");
  });

  it("supports independent event and status subscribers without replacing app callbacks", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const appEvent = vi.fn();
    const viewEvent = vi.fn();
    const viewStatus = vi.fn();
    client.onEvent = appEvent;
    const removeEvent = client.addEventListener(viewEvent);
    const removeStatus = client.addStatusListener(viewStatus);
    expect(viewStatus).toHaveBeenLastCalledWith("disconnected");

    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "ticket", "ticket-value");
    fake.open();
    await opening;
    expect(viewStatus).toHaveBeenLastCalledWith("open");

    fake.receive({
      method: "event",
      params: {
        type: "session.info",
        session_id: "runtime-1",
        payload: { data: { session_id: "runtime-1", stored_session_id: "stored-1", running: true } }
      }
    });
    expect(appEvent).toHaveBeenCalledTimes(1);
    expect(viewEvent).toHaveBeenCalledTimes(1);
    expect(viewEvent.mock.calls[0]?.[0]).toMatchObject({ type: "session.info", sessionId: "runtime-1" });

    removeEvent();
    removeStatus();
    fake.receive({ method: "event", params: { type: "session.updated", session_id: "runtime-1", payload: {} } });
    expect(appEvent).toHaveBeenCalledTimes(2);
    expect(viewEvent).toHaveBeenCalledTimes(1);
  });

  it("correlates JSON-RPC responses by ID", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value");
    fake.open();
    await opening;

    const response = client.sendRpc<{ ok: boolean }>("session.list", { limit: 10 });
    const request = JSON.parse(fake.sent[0]!);
    expect(request).toMatchObject({ jsonrpc: "2.0", method: "session.list", params: { limit: 10 } });
    fake.receive({ jsonrpc: "2.0", id: request.id, result: { ok: true } });
    await expect(response).resolves.toEqual({ ok: true });
  });

  it("blocks global config writes while allowing session-scoped config writes under profile lock", async () => {
    const values = new Map<string, string>();
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => { values.set(key, value); },
      removeItem: (key: string) => { values.delete(key); }
    });
    refreshProfileLockPolicy();
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value");
    fake.open();
    await opening;
    const policy = await createProfileLockPolicy({ connectionProfileId: null, profileName: "work" }, "2468");
    expect(commitProfileLockPolicy(policy)).toBe(true);
    try {
      await expect(client.sendRpc("config.set", { key: "model", value: "x", scope: "global" }))
        .rejects.toThrow("Global configuration changes are disabled");
      expect(fake.sent).toHaveLength(0);
      const sessionWrite = client.sendRpc("config.set", { key: "reasoning", value: "high", scope: "session" });
      const request = JSON.parse(fake.sent[0]!);
      expect(request.params.scope).toBe("session");
      fake.receive({ jsonrpc: "2.0", id: request.id, result: { key: "reasoning", value: "high" } });
      await expect(sessionWrite).resolves.toEqual({ key: "reasoning", value: "high" });
    } finally {
      expect(commitProfileLockPolicy({ ...EMPTY_PROFILE_LOCK_POLICY })).toBe(true);
      vi.unstubAllGlobals();
    }
  });

  it("sends the web client identity after gateway.ready without claiming server-request support", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "ticket", "ticket-value");
    fake.open();
    await opening;
    fake.receive({ method: "event", params: { type: "gateway.ready", payload: {} } });

    expect(client.status).toBe("ready");
    const hello = JSON.parse(fake.sent[0]!);
    expect(hello.method).toBe("client.capabilities");
    expect(hello.params).toEqual({ client: { name: "hermes-web", version: "0.1.0", kind: "webapp" } });
    expect(hello.params.server_requests).toBeUndefined();
    fake.receive({ id: hello.id, result: { server_requests: [] } });
  });

  it("captures session-authority and advertised client capabilities", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "ticket", "ticket-value");
    fake.open();
    await opening;

    fake.receive({
      method: "event",
      params: {
        type: "gateway.ready",
        payload: { session_authority: true, epoch: "epoch-7" }
      }
    });
    expect(client.capabilities.sessionAuthority).toBe(true);

    const hello = JSON.parse(fake.sent[0]!);
    fake.receive({
      jsonrpc: "2.0",
      id: hello.id,
      result: {
        declines_not_shown: true,
        canonical_clarify_batch: true,
        client_activity: true
      }
    });
    // sendRpc resolves the pending promise; let the capability projection run.
    await Promise.resolve();

    expect(client.capabilities).toEqual({
      sessionAuthority: true,
      declinesNotShown: true,
      canonicalClarifyBatch: true,
      clientActivity: true
    });
  });

  it("surfaces gateway-to-client requests without pretending to handle them", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "ticket", "ticket-value");
    fake.open();
    await opening;
    const onFrame = vi.fn();
    client.onFrame = onFrame;
    fake.receive({ id: "server-request-1", method: "approval.request", params: { kind: "shell" } });
    expect(onFrame).toHaveBeenCalledWith({
      kind: "server-request", id: "server-request-1", method: "approval.request", params: { kind: "shell" }
    });
    expect(fake.sent).toHaveLength(0);
  });

  it("rejects pending calls when the socket closes", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value");
    fake.open();
    await opening;
    const pending = client.sendRpc("session.list");
    fake.close(1006, "network");
    await expect(pending).rejects.toThrow("Gateway socket closed");
    expect(client.status).toBe("closed");
  });

  it("classifies terminal authentication close codes without retryable closed status", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "ticket", "ticket-value");
    fake.open();
    await opening;
    fake.close(4401, "unauthorized");
    expect(client.status).toBe("auth-expired");
  });

  it("honors an explicit long-running RPC timeout", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value");
    fake.open();
    await opening;
    const timeoutSpy = vi.spyOn(globalThis, "setTimeout");
    const pending = client.sendRpc(mobileGatewayMethods.SESSION_COMPRESS, { session_id: "runtime-1" }, 300_000);
    const request = JSON.parse(fake.sent[0]!);
    expect(timeoutSpy).toHaveBeenCalledWith(expect.any(Function), 300_000);
    fake.receive({ id: request.id, result: { status: "noop" } });
    await expect(pending).resolves.toEqual({ status: "noop" });
    timeoutSpy.mockRestore();
  });

  it("rejects non-positive RPC timeouts before sending", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value");
    fake.open();
    await opening;
    await expect(client.sendRpc(mobileGatewayMethods.SESSION_COMPRESS, {}, 0)).rejects.toThrow("positive finite number");
    expect(fake.sent).toHaveLength(0);
  });

  it("maps JSON-RPC errors to GatewayRpcError", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value");
    fake.open();
    await opening;
    const pending = client.sendRpc("session.list");
    const request = JSON.parse(fake.sent[0]!);
    fake.receive({ id: request.id, error: { code: -32000, message: "not allowed" } });
    await expect(pending).rejects.toBeInstanceOf(GatewayRpcError);
  });
  it("retries session.create with GUI source on the exact upstream source refusal and reuses that choice", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value");
    fake.open();
    await opening;

    const created = client.sendRpc<{ session_id: string }>(mobileGatewayMethods.SESSION_CREATE, {
      source: "desktop",
      profile: "main"
    });
    const first = JSON.parse(fake.sent[0]!);
    expect(first.params.source).toBe("desktop");

    fake.receive({
      jsonrpc: "2.0",
      id: first.id,
      error: { code: 4001, message: "Invalid source", data: { fields: ["source"] } }
    });

    expect(fake.sent).toHaveLength(2);
    const retry = JSON.parse(fake.sent[1]!);
    expect(retry).toMatchObject({
      jsonrpc: "2.0",
      id: first.id,
      method: mobileGatewayMethods.SESSION_CREATE,
      params: { source: "gui", profile: "main" }
    });
    fake.receive({ jsonrpc: "2.0", id: first.id, result: { session_id: "runtime-1" } });
    await expect(created).resolves.toEqual({ session_id: "runtime-1" });

    const second = client.sendRpc(mobileGatewayMethods.SESSION_CREATE, { source: "desktop" });
    const secondRequest = JSON.parse(fake.sent[2]!);
    expect(secondRequest.params.source).toBe("gui");
    fake.receive({ jsonrpc: "2.0", id: secondRequest.id, result: { session_id: "runtime-2" } });
    await expect(second).resolves.toEqual({ session_id: "runtime-2" });
  });

  it("does not retry session.create for unrelated 4001 validation fields", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value");
    fake.open();
    await opening;

    const created = client.sendRpc(mobileGatewayMethods.SESSION_CREATE, { source: "desktop" });
    const request = JSON.parse(fake.sent[0]!);
    fake.receive({
      jsonrpc: "2.0",
      id: request.id,
      error: { code: 4001, message: "Invalid profile", data: { fields: ["profile"] } }
    });

    await expect(created).rejects.toBeInstanceOf(GatewayRpcError);
    expect(fake.sent).toHaveLength(1);
  });

  it("replays missed session events after a fresh-ticket reconnect and drains racing live events in order", async () => {
    const sockets: FakeWebSocket[] = [];
    const client = new HermesGatewaySocket((url) => {
      const socket = new FakeWebSocket(url);
      sockets.push(socket);
      return socket as unknown as WebSocket;
    });
    const onEvent = vi.fn();
    client.onEvent = onEvent;

    const firstConnect = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "ticket", "ticket-1");
    sockets[0]!.open();
    await firstConnect;

    const live = {
      method: "event",
      params: {
        type: "message.delta",
        session_id: "session-replay",
        seq: 12,
        payload: { text: "live-12", turn_id: "turn-1", segment: 0, offset: 0 }
      }
    };
    sockets[0]!.receive(live);
    sockets[0]!.receive(live);
    expect(onEvent.mock.calls.filter(([event]) => event.type === "message.delta")).toHaveLength(1);

    // A dropped transport is re-opened by the owner with a newly minted ticket.
    sockets[0]!.close(1006, "network lost");
    const secondConnect = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "ticket", "ticket-2");
    sockets[1]!.open();
    await secondConnect;
    sockets[1]!.receive({
      method: "event",
      params: { type: "gateway.ready", payload: { replay_epoch: "epoch-1" } }
    });

    const replayRequest = sockets[1]!.sent
      .map((frame) => JSON.parse(frame) as { id: string; method: string; params: Record<string, unknown> })
      .find((frame) => frame.method === mobileGatewayMethods.SESSION_EVENTS_SINCE);
    expect(replayRequest).toBeDefined();
    expect(replayRequest?.params).toEqual({ session_id: "session-replay", last_seen: 12 });

    // This live frame races the replay response and must be held behind replay seq 13.
    sockets[1]!.receive({
      method: "event",
      params: {
        type: "message.delta",
        session_id: "session-replay",
        seq: 14,
        payload: { text: "live-14", turn_id: "turn-1", segment: 0, offset: 7 }
      }
    });
    sockets[1]!.receive({
      jsonrpc: "2.0",
      id: replayRequest!.id,
      result: {
        events: [{
          type: "message.delta",
          session_id: "session-replay",
          seq: 13,
          payload: { text: "replayed-13", turn_id: "turn-1", segment: 0, offset: 6 }
        }]
      }
    });
    await Promise.resolve();
    await Promise.resolve();

    const messageEvents = onEvent.mock.calls
      .map(([event]) => event as { type: string; token?: string })
      .filter((event) => event.type === "message.delta");
    expect(messageEvents.map((event) => event.token)).toEqual(["live-12", "replayed-13", "live-14"]);
  });

  it("forgets the runtime replay watermark when its stored History session is deleted", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => {
      fake = new FakeWebSocket(url);
      return fake as unknown as WebSocket;
    });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "ticket", "ticket-value");
    fake.open();
    await opening;
    const onEvent = vi.fn();
    client.onEvent = onEvent;

    client.registerSessionAlias("stored-session", "runtime-session");
    const notification = {
      method: "event",
      params: {
        type: "message.delta",
        session_id: "runtime-session",
        seq: 1,
        payload: { text: "first", turn_id: "turn-1", segment: 0, offset: 0 }
      }
    };
    fake.receive(notification);
    expect(onEvent.mock.calls.filter(([event]) => event.type === "message.delta")).toHaveLength(1);

    client.forgetDeletedSessions(new Set(["stored-session"]));
    fake.receive(notification);

    // A stale runtime watermark must not survive deletion of its persisted History alias.
    expect(onEvent.mock.calls.filter(([event]) => event.type === "message.delta")).toHaveLength(2);
  });

  it("emits typed upstream chat events alongside the raw notification frame", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "ticket", "ticket-value");
    fake.open();
    await opening;
    const onEvent = vi.fn();
    client.onEvent = onEvent;

    fake.receive({
      method: "event",
      params: {
        type: "message.delta",
        session_id: "session-1",
        seq: 12,
        payload: { text: "hello", turn_id: "turn-1", segment: 0, offset: 0 }
      }
    });

    expect(onEvent).toHaveBeenCalledWith(expect.objectContaining({
      type: "message.delta",
      sessionId: "session-1",
      seq: 12,
      token: "hello",
      turnId: "turn-1",
      stamp: { turnId: "turn-1", segment: 0, offset: 0 }
    }));
  });

});

describe("WebSocket profile scoping", () => {
  it("injects active profile into profile-scoped RPC params", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value", "work");
    fake.open();
    await opening;
    const pending = client.sendRpc("session.list");
    const request = JSON.parse(fake.sent[0]!);
    expect(request.params).toEqual({ profile: "work" });
    fake.receive({ id: request.id, result: [] });
    await expect(pending).resolves.toEqual([]);
  });

  it("injects the active profile into MCP runtime status RPC", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value", "work");
    fake.open();
    await opening;
    const pending = client.sendRpc("mcp.servers.status");
    const request = JSON.parse(fake.sent[0]!) as { id: string; method: string; params: Record<string, unknown> };
    expect(request.method).toBe("mcp.servers.status");
    expect(request.params).toEqual({ profile: "work" });
    fake.receive({ id: request.id, result: { servers: [] } });
    await expect(pending).resolves.toEqual({ servers: [] });
  });

  it("does not decorate global RPCs or override explicit profile", async () => {
    let fake!: FakeWebSocket;
    const client = new HermesGatewaySocket((url) => { fake = new FakeWebSocket(url); return fake as unknown as WebSocket; });
    const opening = client.connect(ServerEndpoint.parse("https://dashboard.test/"), "token", "token-value", "work");
    fake.open();
    await opening;
    const globalPending = client.sendRpc("gateway.ping", { nonce: "n" });
    const globalRequest = JSON.parse(fake.sent[0]!);
    expect(globalRequest.params).toEqual({ nonce: "n" });
    fake.receive({ id: globalRequest.id, result: { ok: true } });
    await globalPending;
    const explicitPending = client.sendRpc("session.list", { profile: "archive" });
    const explicitRequest = JSON.parse(fake.sent[1]!);
    expect(explicitRequest.params).toEqual({ profile: "archive" });
    fake.receive({ id: explicitRequest.id, result: [] });
    await explicitPending;
  });
});
