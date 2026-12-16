import { mintWebSocketTicket } from "../../features/auth/authService";
import type { RestAuthentication } from "../http/httpClient";
import { ServerEndpoint } from "../network/serverEndpoint";

export interface KanbanLiveEvent {
  id: number;
  task_id?: string | null;
  run_id?: string | number | null;
  kind: string;
  payload?: Record<string, unknown> | null;
  created_at?: number | null;
}
export interface KanbanEventsEnvelope {
  events: KanbanLiveEvent[];
  cursor?: number | null;
}
export type KanbanLiveStatus = "connecting" | "connected" | "disconnected" | "auth-failed" | "board-unavailable";
export type KanbanWebSocketFactory = (url: string) => WebSocket;

export function parseKanbanEventsFrame(frame: unknown): KanbanEventsEnvelope | null {
  if (typeof frame !== "string") return null;
  let value: unknown;
  try { value = JSON.parse(frame); } catch { return null; }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const raw = value as Record<string, unknown>;
  if (!Array.isArray(raw.events)) return null;
  const events = raw.events.flatMap((item): KanbanLiveEvent[] => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return [];
    const event = item as Record<string, unknown>;
    if (typeof event.id !== "number" || !Number.isFinite(event.id) || typeof event.kind !== "string") return [];
    const payload = typeof event.payload === "object" && event.payload !== null && !Array.isArray(event.payload)
      ? event.payload as Record<string, unknown> : null;
    return [{
      id: event.id,
      kind: event.kind,
      ...(typeof event.task_id === "string" ? { task_id: event.task_id } : {}),
      ...(typeof event.run_id === "string" || typeof event.run_id === "number" ? { run_id: event.run_id } : {}),
      ...(payload ? { payload } : {}),
      ...(typeof event.created_at === "number" ? { created_at: event.created_at } : {})
    }];
  });
  return {
    events,
    ...(typeof raw.cursor === "number" && Number.isFinite(raw.cursor) ? { cursor: raw.cursor } : {})
  };
}

export interface KanbanEventsClientOptions {
  endpoint: ServerEndpoint;
  authentication: RestAuthentication;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
  socketFactory?: KanbanWebSocketFactory;
}

/** Board-scoped WebSocket tail. Event payloads are partial, so callers refresh the REST snapshot. */
export class HermesKanbanEventsClient {
  private readonly socketFactory: KanbanWebSocketFactory;
  private generation = 0;
  private board: string | null = null;
  private cursor: number | null = null;
  private socket: WebSocket | null = null;
  private reconnectTimer: ReturnType<typeof setTimeout> | null = null;
  private backoffMs = 1_000;
  private onEvents?: (envelope: KanbanEventsEnvelope) => void;
  private onStatus?: (status: KanbanLiveStatus) => void;

  constructor(private readonly options: KanbanEventsClientOptions) {
    this.socketFactory = options.socketFactory ?? (url => new WebSocket(url));
  }

  connect(
    board: string,
    since: number,
    onEvents: (envelope: KanbanEventsEnvelope) => void,
    onStatus: (status: KanbanLiveStatus) => void
  ): void {
    if (!board.trim()) throw new TypeError("Kanban board is required for live events");
    if (!Number.isFinite(since) || since < 0) throw new TypeError("Kanban event cursor must be a non-negative number");
    this.disconnect(false);
    const generation = this.generation;
    this.board = board;
    this.cursor = since;
    this.backoffMs = 1_000;
    this.onEvents = onEvents;
    this.onStatus = onStatus;
    this.emitStatus("connecting");
    void this.openSocket(generation);
  }

  advanceCursor(cursor: number | null | undefined): void {
    if (typeof cursor === "number" && Number.isFinite(cursor)) {
      this.cursor = Math.max(this.cursor ?? 0, cursor);
    }
  }

  disconnect(notify = true): void {
    const wasActive = this.board !== null;
    this.generation++;
    if (this.reconnectTimer !== null) clearTimeout(this.reconnectTimer);
    this.reconnectTimer = null;
    const socket = this.socket;
    this.socket = null;
    this.board = null;
    this.cursor = null;
    this.onEvents = undefined;
    this.onStatus = undefined;
    if (socket && socket.readyState < WebSocket.CLOSING) {
      try { socket.close(1000, "Kanban stream stopped"); } catch { socket.close(); }
    }
    if (notify && wasActive) this.emitStatus("disconnected");
  }

  private isCurrent(generation: number, socket?: WebSocket): boolean {
    return generation === this.generation && this.board !== null && (!socket || this.socket === socket);
  }

  private emitStatus(status: KanbanLiveStatus): void {
    this.onStatus?.(status);
  }

  private async openSocket(generation: number): Promise<void> {
    const board = this.board;
    if (!board || !this.isCurrent(generation)) return;
    try {
      let authParameter: "token" | "ticket";
      let credential: string;
      if (this.options.authentication.mode === "token") {
        authParameter = "token";
        credential = this.options.authentication.accessToken;
        if (!credential) throw new TypeError("Bearer token is required for Kanban live events");
      } else {
        authParameter = "ticket";
        const ticket = await mintWebSocketTicket(this.options.endpoint, {
          fetcher: this.options.fetcher,
          customHeaders: this.options.customHeaders
        });
        credential = ticket.ticket;
      }
      if (!this.isCurrent(generation)) return;
      const extraParams: Record<string, string> = { board };
      if (this.cursor !== null) extraParams.since = String(this.cursor);
      const url = this.options.endpoint.webSocketUrlForPath(
        "api/plugins/kanban/events", authParameter, credential, extraParams
      );
      const socket = this.socketFactory(url);
      this.socket = socket;
      socket.onopen = () => {
        if (!this.isCurrent(generation, socket)) return;
        this.backoffMs = 1_000;
        this.emitStatus("connected");
      };
      socket.onmessage = event => {
        if (!this.isCurrent(generation, socket)) return;
        const envelope = parseKanbanEventsFrame(event.data);
        if (!envelope) return;
        this.advanceCursor(envelope.cursor);
        if (envelope.events.length) this.onEvents?.(envelope);
      };
      socket.onerror = () => {
        if (this.isCurrent(generation, socket)) this.emitStatus("disconnected");
      };
      socket.onclose = event => {
        if (!this.isCurrent(generation, socket)) return;
        this.socket = null;
        if (event.code === 1008) {
          this.emitStatus("board-unavailable");
        } else if (event.code === 4401 || event.code === 4403) {
          this.emitStatus("auth-failed");
        } else {
          this.scheduleReconnect(generation);
        }
      };
    } catch {
      if (this.isCurrent(generation)) this.emitStatus("auth-failed");
    }
  }

  private scheduleReconnect(generation: number): void {
    if (!this.isCurrent(generation) || this.reconnectTimer !== null) return;
    this.emitStatus("disconnected");
    const delay = this.backoffMs;
    this.backoffMs = Math.min(this.backoffMs * 2, 30_000);
    this.reconnectTimer = setTimeout(() => {
      this.reconnectTimer = null;
      void this.openSocket(generation);
    }, delay);
  }
}
