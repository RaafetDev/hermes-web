export interface SessionEventsSinceParams {
  session_id: string;
  last_seen: number;
}

export interface SessionEventsSinceResult {
  events?: readonly unknown[] | null;
  latest_seq?: number | null;
  truncated?: boolean | null;
  epoch?: string | null;
}

export type FetchSessionEventsSince = (
  params: SessionEventsSinceParams
) => Promise<SessionEventsSinceResult>;

export type ReplayEventRecord = Record<string, unknown>;

interface HeldEvent<T> {
  seq: number | null;
  event: T;
}

function isRecord(value: unknown): value is ReplayEventRecord {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sequenceOf(value: unknown): number | null {
  return typeof value === "number" && Number.isSafeInteger(value) && value >= 0 ? value : null;
}

/**
 * Mirrors the upstream ReplayTracker contract:
 * - per-session sequence watermarks suppress duplicate notifications;
 * - reconnect replay is requested with session.events.since;
 * - live events are held while replay is in flight, then drained after replay;
 * - truncated buffers or changed gateway epochs request a full transcript resync.
 *
 * The caller owns transport, event parsing, and the concrete resync event shape.
 */
export class GatewayReplayTracker<T> {
  private readonly lastSeenSeq = new Map<string, number>();
  private readonly replayHold = new Map<string, HeldEvent<T>[]>();
  private replayEpoch: string | null = null;
  private replayInFlight = false;
  private generation = 0;
  private replayPromise: Promise<void> | null = null;

  constructor(
    private readonly fetchEventsSince: FetchSessionEventsSince,
    private readonly parseEvent: (event: ReplayEventRecord) => T,
    private readonly emitEvent: (event: T) => void,
    private readonly createResyncEvent: (sessionId: string) => T,
    private readonly decorateEvent: (event: T) => T = (event) => event,
    private readonly onReplayFailure: (sessionId: string, error: Error) => void = () => undefined
  ) {}

  updateEpoch(epoch: string | null | undefined): void {
    if (!epoch) return;
    if (this.replayEpoch !== null && this.replayEpoch !== epoch) {
      this.lastSeenSeq.clear();
    }
    this.replayEpoch = epoch;
  }

  isDuplicate(sessionId: string, seq: number): boolean {
    return seq <= (this.lastSeenSeq.get(sessionId) ?? 0);
  }

  acceptLiveEvent(sessionId: string, seq: number, event: T | (() => T)): void {
    if (!sessionId || !Number.isSafeInteger(seq) || seq < 0 || this.isDuplicate(sessionId, seq)) {
      return;
    }

    const parsed = this.decorateEvent(typeof event === "function" ? (event as () => T)() : event);
    const hold = this.replayHold.get(sessionId);
    if (this.replayInFlight && hold) {
      hold.push({ seq, event: parsed });
      return;
    }

    this.lastSeenSeq.set(sessionId, seq);
    this.emitEvent(parsed);
  }

  /**
   * Arms hold buffers synchronously before the first await, preventing live
   * notifications racing the replay response from being emitted out of order.
   */
  triggerReplay(): Promise<void> {
    if (this.replayInFlight || this.lastSeenSeq.size === 0) return Promise.resolve();

    this.replayInFlight = true;
    const generation = ++this.generation;
    const sessions = [...this.lastSeenSeq.keys()];
    for (const sessionId of sessions) this.replayHold.set(sessionId, []);

    const replay = this.fetchReplay(sessions, generation);
    this.replayPromise = replay;
    return replay;
  }

  private async fetchReplay(sessions: readonly string[], generation: number): Promise<void> {
    try {
      for (const sessionId of sessions) {
        if (generation !== this.generation) return;
        const lastSeen = this.lastSeenSeq.get(sessionId);
        if (lastSeen === undefined) continue;

        try {
          const result = await this.fetchEventsSince({ session_id: sessionId, last_seen: lastSeen });
          if (generation !== this.generation) return;

          const epoch = result.epoch;
          const epochChanged = Boolean(epoch && this.replayEpoch !== null && this.replayEpoch !== epoch);
          const truncated = result.truncated === true;
          if (epoch) this.replayEpoch = epoch;

          if (epochChanged || truncated) {
            if (epochChanged) this.lastSeenSeq.clear();
            if (result.latest_seq !== null && result.latest_seq !== undefined && !epochChanged) {
              this.lastSeenSeq.set(sessionId, result.latest_seq);
            }
            this.emitEvent(this.createResyncEvent(sessionId));
            continue;
          }

          for (const rawEvent of result.events ?? []) {
            if (!isRecord(rawEvent)) continue;
            const seq = sequenceOf(rawEvent.seq);
            const eventSessionId =
              typeof rawEvent.session_id === "string" && rawEvent.session_id.length > 0
                ? rawEvent.session_id
                : sessionId;

            if (seq !== null) {
              const previous = this.lastSeenSeq.get(eventSessionId) ?? 0;
              if (seq <= previous) continue;
              this.lastSeenSeq.set(eventSessionId, seq);
            }

            this.emitEvent(this.decorateEvent(this.parseEvent(rawEvent)));
          }
        } catch (cause) {
          if (generation !== this.generation) return;
          const error = cause instanceof Error ? cause : new Error("Session event replay failed");
          this.onReplayFailure(sessionId, error);
          this.emitEvent(this.createResyncEvent(sessionId));
        }
      }
    } finally {
      if (generation === this.generation) {
        for (const sessionId of sessions) {
          const held = this.replayHold.get(sessionId);
          this.replayHold.delete(sessionId);
          if (!held) continue;

          for (const { seq, event } of held) {
            if (seq !== null) {
              const previous = this.lastSeenSeq.get(sessionId) ?? 0;
              if (seq <= previous) continue;
              this.lastSeenSeq.set(sessionId, seq);
            }
            this.emitEvent(event);
          }
        }
        this.replayInFlight = false;
        this.replayPromise = null;
      }
    }
  }

  clear(): void {
    this.generation += 1;
    this.lastSeenSeq.clear();
    this.replayHold.clear();
    this.replayEpoch = null;
    this.replayInFlight = false;
    this.replayPromise = null;
  }

  forget(sessionIds: ReadonlySet<string>): void {
    for (const sessionId of sessionIds) {
      this.lastSeenSeq.delete(sessionId);
      this.replayHold.delete(sessionId);
    }
  }

  getSequenceWatermarks(): ReadonlyMap<string, number> {
    return new Map(this.lastSeenSeq);
  }

  get isReplaying(): boolean {
    return this.replayInFlight;
  }

  get activeReplay(): Promise<void> | null {
    return this.replayPromise;
  }
}
