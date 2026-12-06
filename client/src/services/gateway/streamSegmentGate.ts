export interface SegmentStamp {
  turnId: string;
  segment: number;
  /** UTF-16 code-unit offset within this segment; null means legacy/unsequenced. */
  offset: number | null;
}

export interface StreamSegmentEvent {
  type: string;
  sessionId?: string | null;
  turnId?: string | null;
  token?: string;
  stamp?: SegmentStamp | null;
  [key: string]: unknown;
}

export type GateAdmission<T extends StreamSegmentEvent> =
  | { kind: "accept"; event: T }
  | { kind: "drop" }
  | {
      kind: "gap";
      sessionId: string;
      turnId: string;
      expectedOffset: number;
      incomingOffset: number;
    };

interface TurnProgress {
  turnId: string;
  turnIndex: number;
  highestSegment: number;
  appliedEnd: number;
  highestSealedSegment: number;
  started: boolean;
  isQuarantined: boolean;
  isCompleted: boolean;
}

interface SessionState {
  turnCounter: number;
  highestObservedTurnIndex: number;
  turns: BoundedLruMap<string, TurnProgress>;
}

/** Small access-ordered map matching the upstream bounded LinkedHashMap behavior. */
class BoundedLruMap<K, V> {
  private readonly values = new Map<K, V>();

  constructor(private readonly maxSize: number) {}

  get size(): number {
    return this.values.size;
  }

  get(key: K): V | undefined {
    if (!this.values.has(key)) return undefined;
    const value = this.values.get(key)!;
    this.values.delete(key);
    this.values.set(key, value);
    return value;
  }

  set(key: K, value: V): void {
    this.values.delete(key);
    this.values.set(key, value);
    if (this.values.size > this.maxSize) {
      const oldest = this.values.keys().next();
      if (!oldest.done) this.values.delete(oldest.value);
    }
  }

  delete(key: K): boolean {
    return this.values.delete(key);
  }

  clear(): void {
    this.values.clear();
  }

  keys(): IterableIterator<K> {
    return this.values.keys();
  }
}

function normalizedStamp(stamp: SegmentStamp | null | undefined): SegmentStamp | null {
  if (!stamp || typeof stamp.turnId !== "string" || stamp.turnId.length === 0) return null;
  if (!Number.isInteger(stamp.segment) || stamp.segment < 0) return null;
  const offset =
    stamp.offset !== null && stamp.offset !== undefined &&
    Number.isInteger(stamp.offset) && stamp.offset >= 0
      ? stamp.offset
      : null;
  return { turnId: stamp.turnId, segment: stamp.segment, offset };
}

/**
 * Browser port of upstream StreamSegmentGate.
 *
 * It prevents duplicate/reordered streamed chunks from being appended twice,
 * trims overlapping chunks by UTF-16 offset, detects missing ranges, and bounds
 * retained session/turn state with LRU eviction.
 */
export class StreamSegmentGate {
  static readonly DEFAULT_MAX_SESSIONS = 50;
  static readonly DEFAULT_MAX_TURNS_PER_SESSION = 20;

  private currentScopeKey: string;
  private readonly sessions: BoundedLruMap<string, SessionState>;

  constructor(
    private readonly scopeKeyProvider: () => string = () => "default",
    maxSessions = StreamSegmentGate.DEFAULT_MAX_SESSIONS,
    maxTurnsPerSession = StreamSegmentGate.DEFAULT_MAX_TURNS_PER_SESSION
  ) {
    this.currentScopeKey = scopeKeyProvider();
    this.sessions = new BoundedLruMap(Math.max(0, Math.floor(maxSessions)));
    this.maxTurnsPerSession = Math.max(0, Math.floor(maxTurnsPerSession));
  }

  private readonly maxTurnsPerSession: number;

  reset(): void {
    this.sessions.clear();
    this.currentScopeKey = this.scopeKeyProvider();
  }

  resetSession(sessionId: string): void {
    this.sessions.delete(sessionId);
  }

  markTurnCompleted(sessionId: string, turnId: string): void {
    const turn = this.sessions.get(sessionId)?.turns.get(turnId);
    if (!turn) return;
    turn.isCompleted = true;
    turn.isQuarantined = false;
  }

  evaluate<T extends StreamSegmentEvent>(event: T): GateAdmission<T> {
    this.checkScope();

    if (event.type === "message.start") {
      return this.evaluateStart(event);
    }
    if (event.type === "message.delta" || event.type === "message.token") {
      return this.evaluateDelta(event);
    }
    if (event.type === "message.interim") {
      return this.evaluateSeal(event);
    }
    return { kind: "accept", event };
  }

  /** Compatibility helper: returns null for both duplicates and detected gaps. */
  admit<T extends StreamSegmentEvent>(event: T): T | null {
    const result = this.evaluate(event);
    return result.kind === "accept" ? result.event : null;
  }

  private checkScope(): void {
    const activeKey = this.scopeKeyProvider();
    if (activeKey !== this.currentScopeKey) {
      this.sessions.clear();
      this.currentScopeKey = activeKey;
    }
  }

  private getOrCreateSession(sessionId: string): SessionState {
    const existing = this.sessions.get(sessionId);
    if (existing) return existing;
    const created: SessionState = {
      turnCounter: 0,
      highestObservedTurnIndex: 0,
      turns: new BoundedLruMap(this.maxTurnsPerSession)
    };
    this.sessions.set(sessionId, created);
    return created;
  }

  private getOrCreateTurn(session: SessionState, turnId: string): TurnProgress {
    let turn = session.turns.get(turnId);
    if (!turn) {
      turn = {
        turnId,
        turnIndex: ++session.turnCounter,
        highestSegment: 0,
        appliedEnd: 0,
        highestSealedSegment: -1,
        started: false,
        isQuarantined: false,
        isCompleted: false
      };
      session.turns.set(turnId, turn);
    }
    if (turn.turnIndex > session.highestObservedTurnIndex) {
      session.highestObservedTurnIndex = turn.turnIndex;
    }
    return turn;
  }

  private evaluateStart<T extends StreamSegmentEvent>(event: T): GateAdmission<T> {
    const turnId = event.turnId;
    if (!turnId) return { kind: "accept", event };

    const session = this.getOrCreateSession(event.sessionId ?? "");
    const existing = session.turns.get(turnId);
    if (
      existing &&
      (existing.started || existing.isCompleted || existing.turnIndex < session.highestObservedTurnIndex)
    ) {
      return { kind: "drop" };
    }

    const turn = this.getOrCreateTurn(session, turnId);
    turn.started = true;
    return { kind: "accept", event };
  }

  private evaluateDelta<T extends StreamSegmentEvent>(event: T): GateAdmission<T> {
    const stamp = normalizedStamp(event.stamp);
    if (!stamp || stamp.offset === null) return { kind: "accept", event };

    const sessionId = event.sessionId ?? "";
    const session = this.getOrCreateSession(sessionId);
    const turn = this.getOrCreateTurn(session, stamp.turnId);
    const token = event.token ?? "";
    const end = stamp.offset + token.length;

    if (turn.isCompleted || turn.isQuarantined) return { kind: "drop" };
    if (token.length === 0) return { kind: "accept", event };

    if (stamp.segment < turn.highestSegment) return { kind: "drop" };

    if (stamp.segment > turn.highestSegment) {
      if (stamp.offset > 0) {
        turn.isQuarantined = true;
        return {
          kind: "gap",
          sessionId,
          turnId: stamp.turnId,
          expectedOffset: 0,
          incomingOffset: stamp.offset
        };
      }
      turn.highestSegment = stamp.segment;
      turn.appliedEnd = end;
      return { kind: "accept", event };
    }

    if (end <= turn.appliedEnd) return { kind: "drop" };

    if (stamp.offset > turn.appliedEnd) {
      turn.isQuarantined = true;
      return {
        kind: "gap",
        sessionId,
        turnId: stamp.turnId,
        expectedOffset: turn.appliedEnd,
        incomingOffset: stamp.offset
      };
    }

    const overlap = turn.appliedEnd - stamp.offset;
    turn.appliedEnd = end;
    if (overlap > 0) {
      return {
        kind: "accept",
        event: { ...event, token: token.substring(overlap) }
      };
    }
    return { kind: "accept", event };
  }

  private evaluateSeal<T extends StreamSegmentEvent>(event: T): GateAdmission<T> {
    const stamp = normalizedStamp(event.stamp);
    if (!stamp) return { kind: "accept", event };

    const session = this.getOrCreateSession(event.sessionId ?? "");
    const turn = this.getOrCreateTurn(session, stamp.turnId);

    if (turn.isCompleted || stamp.segment <= turn.highestSealedSegment) {
      return { kind: "drop" };
    }

    turn.highestSealedSegment = stamp.segment;
    if (stamp.segment >= turn.highestSegment) {
      turn.highestSegment = stamp.segment + 1;
      turn.appliedEnd = 0;
    }
    return { kind: "accept", event };
  }
}
