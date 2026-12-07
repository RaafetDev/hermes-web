import { describe, expect, it, vi } from "vitest";
import { GatewayRpcError, HermesGatewaySocket } from "./gatewaySocket";
import { ServerEndpoint } from "../network/serverEndpoint";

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
