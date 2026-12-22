export interface CronJobsCacheOptions {
  maxCapacity?: number;
  ttlMs?: number;
  now?: () => number;
}

/** Small profile-scoped LRU cache mirroring Android's five-minute SwrCache. */
export class CronJobsCache<T> {
  private readonly entries = new Map<string, { value: T; storedAt: number }>();
  private readonly maxCapacity: number;
  private readonly ttlMs: number;
  private readonly now: () => number;

  constructor(options: CronJobsCacheOptions = {}) {
    this.maxCapacity = Math.max(1, Math.floor(options.maxCapacity ?? 50));
    this.ttlMs = Math.max(0, options.ttlMs ?? 5 * 60 * 1000);
    this.now = options.now ?? Date.now;
  }

  get(key: string): T | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    if (this.ttlMs > 0 && this.now() - entry.storedAt > this.ttlMs) {
      this.entries.delete(key);
      return null;
    }
    this.entries.delete(key);
    this.entries.set(key, entry);
    return entry.value;
  }

  put(key: string, value: T): void {
    this.entries.delete(key);
    this.entries.set(key, { value, storedAt: this.now() });
    while (this.entries.size > this.maxCapacity) {
      const oldest = this.entries.keys().next().value as string | undefined;
      if (oldest === undefined) break;
      this.entries.delete(oldest);
    }
  }

  remove(key: string): T | null {
    const entry = this.entries.get(key);
    if (!entry) return null;
    this.entries.delete(key);
    return entry.value;
  }

  clear(): void {
    this.entries.clear();
  }

  get size(): number {
    return this.entries.size;
  }
}
