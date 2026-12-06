import { describe, expect, it } from "vitest";
import { classifyGatewayFrame, createJsonRpcRequest } from "./jsonRpc";

describe("JSON-RPC gateway frame classification", () => {
  it("creates JSON-RPC 2.0 requests with string IDs", () => {
    expect(createJsonRpcRequest("42", "session.list", { limit: 10 })).toEqual({
      jsonrpc: "2.0", id: "42", method: "session.list", params: { limit: 10 }
    });
  });

  it("classifies a gateway-to-client request before response handling", () => {
    expect(classifyGatewayFrame({ jsonrpc: "2.0", id: "server-1", method: "approval.request", params: { kind: "shell" } }))
      .toEqual({ kind: "server-request", id: "server-1", method: "approval.request", params: { kind: "shell" } });
  });

  it("classifies RPC results and errors", () => {
    expect(classifyGatewayFrame({ id: "1", result: { ok: true } }))
      .toEqual({ kind: "rpc-result", id: "1", result: { ok: true } });
    expect(classifyGatewayFrame({ id: "2", error: { code: -1, message: "failed" } }))
      .toEqual({ kind: "rpc-error", id: "2", error: { code: -1, message: "failed" } });
  });

  it("preserves event notifications as notifications", () => {
    expect(classifyGatewayFrame({ method: "event", params: { type: "message.delta", payload: { text: "hi" } } }))
      .toEqual({ kind: "notification", method: "event", params: { type: "message.delta", payload: { text: "hi" } } });
  });

  it("does not discard unknown frames", () => {
    const raw = { id: 5, method: "unknown" };
    expect(classifyGatewayFrame(raw)).toEqual({ kind: "unknown", raw });
  });
});
