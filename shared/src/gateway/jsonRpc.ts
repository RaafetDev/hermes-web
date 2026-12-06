export interface JsonRpcRequest<P extends Record<string, unknown> = Record<string, unknown>> {
  jsonrpc: "2.0";
  id: string;
  method: string;
  params: P;
}

export interface JsonRpcError {
  code: number;
  message: string;
  data?: unknown;
}

export interface JsonRpcResponse {
  jsonrpc?: string;
  id?: string;
  result?: unknown;
  error?: JsonRpcError;
  method?: string;
  params?: Record<string, unknown>;
}

export type IncomingGatewayFrame =
  | { kind: "server-request"; id: string; method: string; params: Record<string, unknown> }
  | { kind: "rpc-result"; id: string; result: unknown }
  | { kind: "rpc-error"; id: string; error: JsonRpcError }
  | { kind: "notification"; method: string; params: Record<string, unknown> }
  | { kind: "unknown"; raw: unknown };

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/**
 * Mirrors the ordering in upstream EventParser: gateway-to-client requests
 * (id + method) must be distinguished from responses before notifications.
 * Unknown frames are retained rather than silently discarded.
 */
export function classifyGatewayFrame(raw: unknown): IncomingGatewayFrame {
  if (!isRecord(raw)) return { kind: "unknown", raw };

  const id = typeof raw.id === "string" ? raw.id : null;
  const method = typeof raw.method === "string" ? raw.method : null;
  const params = isRecord(raw.params) ? raw.params : {};

  if (id !== null && method !== null) {
    return { kind: "server-request", id, method, params };
  }

  if (method === null && id !== null && raw.error !== undefined) {
    if (!isRecord(raw.error) || typeof raw.error.code !== "number" || typeof raw.error.message !== "string") {
      return { kind: "unknown", raw };
    }
    return {
      kind: "rpc-error",
      id,
      error: {
        code: raw.error.code,
        message: raw.error.message,
        ...(raw.error.data === undefined ? {} : { data: raw.error.data })
      }
    };
  }

  if (method === null && id !== null && Object.prototype.hasOwnProperty.call(raw, "result")) {
    return { kind: "rpc-result", id, result: raw.result };
  }

  if (id === null && method !== null && isRecord(raw.params)) {
    return { kind: "notification", method, params };
  }

  return { kind: "unknown", raw };
}

export function createJsonRpcRequest(
  id: string,
  method: string,
  params: Record<string, unknown> = {}
): JsonRpcRequest {
  if (!id) throw new TypeError("JSON-RPC request ID is required");
  if (!method) throw new TypeError("JSON-RPC method is required");
  return { jsonrpc: "2.0", id, method, params };
}
