import {
  VOICE_LIVE_PREWARMABLE,
  type VoiceLiveEngine,
  type VoiceLiveHistoryMessage,
  type VoiceLiveSessionResponse
} from "@hermes-web/shared/types";
import type { HermesVoiceLiveService } from "./voiceLiveService";

interface CachedGrant {
  historyKey: string;
  mintedAt: number;
  promise: Promise<VoiceLiveSessionResponse>;
}

export const VOICE_LIVE_GRANT_TTL_MS: Readonly<Partial<Record<VoiceLiveEngine, number>>> = {
  "gemini-live": 90_000,
  "grok-live": 240_000,
  "elevenlabs-live": 240_000
};

/**
 * One-use, profile-pinned prewarm cache. Construct one cache per scoped HermesVoiceLiveService;
 * never reuse it after endpoint/profile/service replacement.
 */
export class HermesVoiceLiveGrantCache {
  private readonly grants = new Map<VoiceLiveEngine, CachedGrant>();

  constructor(
    private readonly service: HermesVoiceLiveService,
    private readonly now: () => number = Date.now
  ) {}

  prewarm(
    engine: VoiceLiveEngine,
    history: readonly VoiceLiveHistoryMessage[] = []
  ): Promise<VoiceLiveSessionResponse> | null {
    const ttl = VOICE_LIVE_GRANT_TTL_MS[engine];
    if (!(VOICE_LIVE_PREWARMABLE as readonly string[]).includes(engine) || !ttl) return null;
    const historyKey = JSON.stringify(history);
    const now = this.now();
    const existing = this.grants.get(engine);
    if (existing && existing.historyKey === historyKey && this.isFresh(existing, ttl, now)) {
      return existing.promise;
    }
    const promise = this.service.createSession(engine, { history: [...history] });
    this.grants.set(engine, { historyKey, mintedAt: now, promise });
    return promise;
  }

  async take(
    engine: VoiceLiveEngine,
    history: readonly VoiceLiveHistoryMessage[] = []
  ): Promise<VoiceLiveSessionResponse> {
    const cached = this.grants.get(engine);
    this.grants.delete(engine);
    const ttl = VOICE_LIVE_GRANT_TTL_MS[engine] ?? 0;
    if (cached && cached.historyKey === JSON.stringify(history) && this.isFresh(cached, ttl, this.now())) {
      try {
        return await cached.promise;
      } catch {
        // A failed prewarm is not reused; obtain a fresh grant for this call.
      }
    }
    return this.service.createSession(engine, { history: [...history] });
  }

  clear(): void {
    this.grants.clear();
  }

  private isFresh(grant: CachedGrant, ttl: number, now: number): boolean {
    const age = now - grant.mintedAt;
    return ttl > 0 && age >= 0 && age < ttl;
  }
}
