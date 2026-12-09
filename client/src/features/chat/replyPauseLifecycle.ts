/** Source-aligned lifecycle for gateway message.complete(paused) continuations. */
export const REPLY_PAUSE_CAP_MS = 120_000;

export class ReplyPauseLifecycle {
  private timer: ReturnType<typeof setTimeout> | null = null;
  private generation = 0;
  private paused = false;

  constructor(
    private readonly onChange: (paused: boolean) => void,
    private readonly onExpired: () => void,
    private readonly capMs = REPLY_PAUSE_CAP_MS
  ) {
    if (!Number.isFinite(capMs) || capMs <= 0) {
      throw new TypeError("Reply pause cap must be a positive finite duration");
    }
  }

  get isPaused(): boolean {
    return this.paused;
  }

  /** A paused completion holds queued sends until continuation, Stop, or the 120s cap. */
  pause(): void {
    if (!this.paused) {
      this.paused = true;
      this.onChange(true);
    }
    this.armCap();
  }

  /** A continuation starts; keep the queue held and restart the cap. */
  continue(): void {
    if (this.paused) this.armCap();
  }

  /** A non-paused completion settled the continuation. */
  complete(): void {
    this.clearTimer();
    if (!this.paused) return;
    this.paused = false;
    this.onChange(false);
  }

  /** User Stop wins over a pending continuation. */
  stop(): void {
    this.complete();
  }

  /** A session switch or component teardown invalidates the pause timer. */
  reset(): void {
    this.complete();
  }

  dispose(): void {
    this.reset();
  }

  private armCap(): void {
    this.clearTimer();
    const generation = this.generation;
    this.timer = setTimeout(() => {
      if (generation !== this.generation || !this.paused) return;
      this.timer = null;
      this.paused = false;
      this.onChange(false);
      this.onExpired();
    }, this.capMs);
  }

  private clearTimer(): void {
    this.generation += 1;
    if (this.timer !== null) clearTimeout(this.timer);
    this.timer = null;
  }
}
