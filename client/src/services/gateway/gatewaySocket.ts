import { mobileGatewayMethods, type MobileGatewayMethod } from "./methods";
import { parseGatewayEvent, type ParsedGatewayEvent } from "./eventParser.js";
import { classifyGatewayFrame, createJsonRpcRequest, type IncomingGatewayFrame, type JsonRpcError } from "./jsonRpc";
import { ServerEndpoint } from "../network/serverEndpoint";
import { decorateGatewayProfileParams } from "@hermes-web/shared/gateway/profileScope";
import { GatewayReplayTracker, type SessionEventsSinceResult } from "./replayTracker";
import { allowsProfileLockRpc } from "../profiles/profileLockPolicy";
import { profileLockPolicyState } from "../profiles/profileLockRuntime";

export type GatewayConnectionStatus = "disconnected" | "connecting" | "open" | "ready" | "closed" | "error" | "auth-expired";
export type WebSocketFactory = (url: string) => WebSocket;

export interface GatewayCapabilities {
  sessionAuthority: boolean;
  declinesNotShown: boolean;
  canonicalClarifyBatch: boolean;
  clientActivity: boolean;
}

const EMPTY_GATEWAY_CAPABILITIES: GatewayCapabilities = {
  sessionAuthority: false,
  declinesNotShown: false,
  canonicalClarifyBatch: false,
  clientActivity: false
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

interface PendingRequest {
  method: MobileGatewayMethod;
  params: Record<string, unknown>;
  resolve: (result: unknown) => void;
  reject: (error: Error) => void;
  timeout: ReturnType<typeof setTimeout>;
}

export class GatewayRpcError extends Error {
  constructor(readonly code: number, message: string, readonly data?: unknown) {
    super(message);
    this.name = "GatewayRpcError";
  }
}

/**
 * Direct browser WebSocket transport for the upstream /api/ws JSON-RPC gateway.
 *
 * This transport deliberately leaves reconnect policy to the owning app: gated
 * sessions need a fresh server-minted ticket for each handshake. Sequence replay
 * is handled here whenever the owner reconnects this socket.
 */
export class HermesGatewaySocket {
  static readonly REQUEST_TIMEOUT_MS = 120_000;
  static readonly CONNECT_TIMEOUT_MS = 15_000;

  private socket: WebSocket | null = null;
  private readonly pending = new Map<string, PendingRequest>();
  private gatewayReadyAnnounced = false;
  /** Upstream RpcChannel caches the GUI source fallback for the current gateway host. */
  private guiCreateSourceRequired = false;
  private activeProfile: string | null = null;
  private readonly socketFactory: WebSocketFactory;
  private readonly replayTracker: GatewayReplayTracker<ParsedGatewayEvent>;
  /** Maps persisted History ids to the runtime ids used by sequenced Gateway events. */
  private readonly sessionAliases = new Map<string, string>();
  private readonly eventListeners = new Set<(event: ParsedGatewayEvent) => void>();
  private readonly statusListeners = new Set<(status: GatewayConnectionStatus) => void>();

  status: GatewayConnectionStatus = "disconnected";
  capabilities: GatewayCapabilities = { ...EMPTY_GATEWAY_CAPABILITIES };
  onStatus?: (status: GatewayConnectionStatus) => void;
  onFrame?: (frame: IncomingGatewayFrame) => void;
  onEvent?: (event: ParsedGatewayEvent) => void;

  constructor(socketFactory: WebSocketFactory = (url) => new WebSocket(url)) {
    this.socketFactory = socketFactory;
    this.replayTracker = new GatewayReplayTracker<ParsedGatewayEvent>(
      (params) => this.sendRpc<SessionEventsSinceResult>(
        mobileGatewayMethods.SESSION_EVENTS_SINCE,
        { ...params },
        10_000
      ),
      (raw) => parseGatewayEvent(raw) ?? {
        type: "unknown",
        sessionId: null,
        seq: null,
        payload: null,
        raw
      },
      (event) => this.emitEvent(event),
      (sessionId) => ({
        type: "transcript.resync_required",
        sessionId,
        seq: null,
        payload: null,
        raw: { type: "transcript.resync_required", session_id: sessionId }
      })
    );
  }

  connect(
    endpoint: ServerEndpoint,
    authParameter: "token" | "ticket",
    credential: string,
    profile?: string | null
  ): Promise<void> {
    if (this.socket && this.socket.readyState !== WebSocket.CLOSED) {
      return Promise.reject(new Error("Gateway socket is already active"));
    }
    if (!credential) return Promise.reject(new TypeError("Gateway credential is required"));

    const url = endpoint.webSocketUrl(authParameter, credential);
    const nextProfile = profile?.trim() || null;
    if (this.activeProfile !== nextProfile) this.sessionAliases.clear();
    this.activeProfile = nextProfile;
    this.gatewayReadyAnnounced = false;
    this.capabilities = { ...EMPTY_GATEWAY_CAPABILITIES };
    this.setStatus("connecting");

    return new Promise<void>((resolve, reject) => {
      let settled = false;
      let opened = false;
      const socket = this.socketFactory(url);
      this.socket = socket;
      const connectTimer = setTimeout(() => {
        if (settled) return;
        settled = true;
        this.setStatus("error");
        reject(new Error("WebSocket connection timed out"));
        socket.close();
      }, HermesGatewaySocket.CONNECT_TIMEOUT_MS);

      socket.onopen = () => {
        opened = true;
        settled = true;
        clearTimeout(connectTimer);
        this.setStatus("open");
        resolve();
      };

      socket.onmessage = (event) => this.handleMessage(event.data);

      socket.onerror = () => {
        this.setStatus("error");
        this.rejectPending(new Error("Gateway socket error"));
        if (!settled) {
          settled = true;
          clearTimeout(connectTimer);
          reject(new Error("WebSocket connection failed"));
        }
        socket.close();
      };

      socket.onclose = (event) => {
        clearTimeout(connectTimer);
        const authExpired = event.code === 4401 || event.code === 4403 ||
          /unauthorized/i.test(event.reason) || /^auth:/i.test(event.reason);
        if (authExpired) this.setStatus("auth-expired");
        else if (this.status !== "error") this.setStatus("closed");
        this.rejectPending(new Error(`Gateway socket closed (${event.code})`));
        if (!settled) {
          settled = true;
          reject(new Error(`Gateway socket closed before opening (${event.code})`));
        }
        if (!opened) this.socket = null;
      };
    });
  }

  addEventListener(listener: (event: ParsedGatewayEvent) => void): () => void {
    this.eventListeners.add(listener);
    return () => this.eventListeners.delete(listener);
  }

  addStatusListener(listener: (status: GatewayConnectionStatus) => void): () => void {
    this.statusListeners.add(listener);
    listener(this.status);
    return () => this.statusListeners.delete(listener);
  }

  private emitEvent(event: ParsedGatewayEvent): void {
    this.onEvent?.(event);
    for (const listener of this.eventListeners) {
      try { listener(event); } catch { /* A view listener must not interrupt gateway delivery. */ }
    }
  }

  sendRpc<T = unknown>(
    method: MobileGatewayMethod,
    params: Record<string, unknown> = {},
    timeoutMs = HermesGatewaySocket.REQUEST_TIMEOUT_MS
  ): Promise<T> {
    if (!allowsProfileLockRpc(profileLockPolicyState.value.enabled, method, params)) {
      return Promise.reject(new Error("Global configuration changes are disabled while the profile lock is active."));
    }
    if (!Number.isFinite(timeoutMs) || timeoutMs <= 0) {
      return Promise.reject(new TypeError("Gateway RPC timeout must be a positive finite number"));
    }
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      return Promise.reject(new Error("Gateway socket is not open"));
    }

    const id = this.createRequestId();
    const sourceParams = method === mobileGatewayMethods.SESSION_CREATE &&
      params.source === "desktop" && this.guiCreateSourceRequired
      ? { ...params, source: "gui" }
      : params;
    const wireParams = decorateGatewayProfileParams(method, sourceParams, this.activeProfile);
    const request = createJsonRpcRequest(id, method, wireParams);

    return new Promise<T>((resolve, reject) => {
      const timeout = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Gateway request timed out: ${method}`));
      }, timeoutMs);

      this.pending.set(id, {
        method,
        params: wireParams,
        resolve: (result) => resolve(result as T),
        reject,
        timeout
      });

      try {
        socket.send(JSON.stringify(request));
      } catch (error) {
        clearTimeout(timeout);
        this.pending.delete(id);
        reject(error instanceof Error ? error : new Error("Could not send gateway request"));
      }
    });
  }

  respondToServerRequest(id: string, result: unknown): void {
    this.sendRaw({ jsonrpc: "2.0", id, result });
  }

  rejectServerRequest(id: string, error: JsonRpcError): void {
    this.sendRaw({ jsonrpc: "2.0", id, error });
  }

  /** Register the storage/runtime identity pair for a resumed chat session. */
  registerSessionAlias(storedSessionId: string, runtimeSessionId: string): void {
    const stored = storedSessionId.trim();
    const runtime = runtimeSessionId.trim();
    if (!stored || !runtime) return;
    this.sessionAliases.set(stored, runtime);
  }

  /**
   * Stop reconnect replay for deleted History rows. The Gateway watermark is keyed
   * by runtime session id, which can differ from the persisted History id.
   */
  forgetDeletedSessions(sessionIds: ReadonlySet<string>): void {
    const idsToForget = new Set<string>();
    for (const id of sessionIds) {
      const normalized = id.trim();
      if (normalized) idsToForget.add(normalized);
    }
    for (const [storedId, runtimeId] of this.sessionAliases) {
      if (idsToForget.has(storedId) || idsToForget.has(runtimeId)) {
        idsToForget.add(storedId);
        idsToForget.add(runtimeId);
        this.sessionAliases.delete(storedId);
      }
    }
    this.replayTracker.forget(idsToForget);
  }

  disconnect(): void {
    this.replayTracker.clear();
    this.sessionAliases.clear();
    const socket = this.socket;
    if (!socket) {
      this.setStatus("disconnected");
      return;
    }
    this.rejectPending(new Error("Gateway socket disconnected"));
    if (socket.readyState === WebSocket.CONNECTING || socket.readyState === WebSocket.OPEN) {
      socket.close(1000, "Client closed");
    } else {
      this.socket = null;
      this.rejectPending(new Error("Gateway socket disconnected"));
      this.setStatus("disconnected");
    }
  }

  private handleMessage(data: unknown): void {
    if (typeof data !== "string") {
      this.onFrame?.({ kind: "unknown", raw: data });
      return;
    }

    let raw: unknown;
    try {
      raw = JSON.parse(data);
    } catch {
      this.onFrame?.({ kind: "unknown", raw: data });
      return;
    }

    const frame = classifyGatewayFrame(raw);
    if (frame.kind === "rpc-result" || frame.kind === "rpc-error") {
      const pending = this.pending.get(frame.id);
      if (pending) {
        if (frame.kind === "rpc-error" && this.retryCreateWithGuiSource(frame.id, frame.error)) {
          // Keep the original timeout and promise pending while retrying the same JSON-RPC ID.
        } else {
          clearTimeout(pending.timeout);
          this.pending.delete(frame.id);
          if (frame.kind === "rpc-result") pending.resolve(frame.result);
          else pending.reject(new GatewayRpcError(frame.error.code, frame.error.message, frame.error.data));
        }
      }
    }

    if (
      frame.kind === "notification" &&
      frame.method === "event" &&
      frame.params.type === "gateway.ready" &&
      !this.gatewayReadyAnnounced
    ) {
      this.gatewayReadyAnnounced = true;
      const readyEvent = parseGatewayEvent(frame.params);
      this.capabilities = {
        ...this.capabilities,
        sessionAuthority: readyEvent?.payload?.session_authority === true
      };
      this.setStatus("ready");
      // Do not advertise server-request handling until the corresponding approval,
      // secret, sudo and connection-request workflows have been ported.
      void this.sendRpc<unknown>(mobileGatewayMethods.CLIENT_CAPABILITIES, {
        client: { name: "hermes-web", version: "0.1.0", kind: "webapp" }
      }).then((result) => {
        const advertised = isRecord(result) ? result : {};
        this.capabilities = {
          ...this.capabilities,
          declinesNotShown: advertised.declines_not_shown === true,
          canonicalClarifyBatch: advertised.canonical_clarify_batch === true,
          clientActivity: advertised.client_activity === true
        };
      }).catch(() => undefined);
    }

    if (frame.kind === "notification" && frame.method === "event") {
      const parsedEvent = parseGatewayEvent(frame.params);
      if (parsedEvent) {
        if (parsedEvent.type === "gateway.ready") {
          // Android reads replay_epoch from gateway.ready before replaying any missed events.
          this.replayTracker.updateEpoch(parsedEvent.epoch);
          this.emitEvent(parsedEvent);
          void this.replayTracker.triggerReplay();
        } else if (parsedEvent.sessionId && parsedEvent.seq !== null) {
          this.replayTracker.acceptLiveEvent(parsedEvent.sessionId, parsedEvent.seq, parsedEvent);
        } else {
          this.emitEvent(parsedEvent);
        }
      }
    }

    this.onFrame?.(frame);
  }

  /**
   * Mirrors RpcChannel.retryCreateWithGuiSource: only a 4001 refusal whose
   * structured fields include "source" triggers a same-ID retry from desktop to gui.
   */
  private retryCreateWithGuiSource(id: string, error: JsonRpcError): boolean {
    const pending = this.pending.get(id);
    if (
      !pending ||
      pending.method !== mobileGatewayMethods.SESSION_CREATE ||
      pending.params.source !== "desktop" ||
      error.code !== 4001 ||
      typeof error.data !== "object" ||
      error.data === null ||
      Array.isArray(error.data)
    ) return false;

    const fields = (error.data as Record<string, unknown>).fields;
    if (!Array.isArray(fields) || !fields.includes("source")) return false;

    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) return false;

    const retryParams = { ...pending.params, source: "gui" };
    pending.params = retryParams;
    this.guiCreateSourceRequired = true;
    try {
      socket.send(JSON.stringify(createJsonRpcRequest(id, pending.method, retryParams)));
    } catch (cause) {
      clearTimeout(pending.timeout);
      this.pending.delete(id);
      pending.reject(cause instanceof Error ? cause : new Error("Could not retry session.create with GUI source"));
    }
    return true;
  }

  private sendRaw(frame: Record<string, unknown>): void {
    const socket = this.socket;
    if (!socket || socket.readyState !== WebSocket.OPEN) {
      throw new Error("Gateway socket is not open");
    }
    socket.send(JSON.stringify(frame));
  }

  private rejectPending(error: Error): void {
    for (const pending of this.pending.values()) {
      clearTimeout(pending.timeout);
      pending.reject(error);
    }
    this.pending.clear();
  }

  private createRequestId(): string {
    if (typeof crypto !== "undefined" && typeof crypto.randomUUID === "function") {
      return crypto.randomUUID();
    }
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (byte) => byte.toString(16).padStart(2, "0")).join("");
  }

  private setStatus(status: GatewayConnectionStatus): void {
    this.status = status;
    this.onStatus?.(status);
    for (const listener of this.statusListeners) {
      try { listener(status); } catch { /* A view listener must not interrupt connection state. */ }
    }
  }
}
