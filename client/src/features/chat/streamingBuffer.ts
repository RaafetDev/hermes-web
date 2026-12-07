/** Browser port of the upstream Chat StreamingBuffer (33 ms throttled stream channel). */
export class StreamingBuffer {
  private content = "";
  private lastFlushMs = 0;
  private trailingTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    private readonly intervalMs: number,
    private readonly flush: (content: string) => void,
    private readonly nowMs: () => number = () => performance.now()
  ) {
    if (!Number.isFinite(intervalMs) || intervalMs < 0) {
      throw new TypeError("Streaming buffer interval must be a non-negative finite number");
    }
  }

  append(delta: string, flushImmediately = false): void {
    this.content += delta;
    const now = this.nowMs();
    if (flushImmediately || this.lastFlushMs === 0 || now - this.lastFlushMs >= this.intervalMs) {
      this.cancelTrailingFlush();
      this.flushNow(now);
    } else if (this.trailingTimer === null) {
      this.trailingTimer = setTimeout(() => {
        this.trailingTimer = null;
        this.flushNow(this.nowMs());
      }, this.intervalMs);
    }
  }

  /** Flush synchronously before a reducer transition; cumulative text is retained. */
  flushPending(override?: (content: string) => void): void {
    this.cancelTrailingFlush();
    this.flushNow(this.nowMs(), override);
  }

  clear(): void {
    this.cancelTrailingFlush();
    this.content = "";
    this.lastFlushMs = 0;
  }

  private cancelTrailingFlush(): void {
    if (this.trailingTimer !== null) clearTimeout(this.trailingTimer);
    this.trailingTimer = null;
  }

  private flushNow(now: number, override?: (content: string) => void): void {
    if (this.content.length === 0) return;
    this.lastFlushMs = now;
    (override ?? this.flush)(this.content);
  }
}
