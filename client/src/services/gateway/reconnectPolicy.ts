/** Exponential reconnect backoff matching the pinned Android ReconnectPolicy. */
export class GatewayReconnectPolicy {
  static readonly INITIAL_BACKOFF_MS = 1_000;
  static readonly MIN_DELAY_MS = 300;
  static readonly MAX_BACKOFF_MS = 30_000;
  static readonly SERVER_NOT_READY_CEILING_MS = 3_000;

  private initialBackoffMs = GatewayReconnectPolicy.INITIAL_BACKOFF_MS;
  private testBackoffOverrideMs: number | null = null;
  currentBackoffMs = GatewayReconnectPolicy.INITIAL_BACKOFF_MS;

  nextDelayMs(random: () => number = Math.random): number {
    if (this.testBackoffOverrideMs !== null) return this.testBackoffOverrideMs;
    const ceiling = this.currentBackoffMs;
    if (ceiling <= 0) return 0;
    return Math.min(ceiling, Math.max(
      GatewayReconnectPolicy.MIN_DELAY_MS,
      Math.floor(random() * ceiling)
    ));
  }

  advance(serverNotReady = false): void {
    this.currentBackoffMs = serverNotReady
      ? GatewayReconnectPolicy.SERVER_NOT_READY_CEILING_MS
      : Math.min(GatewayReconnectPolicy.MAX_BACKOFF_MS, this.currentBackoffMs * 2);
  }

  reset(): void {
    this.currentBackoffMs = this.initialBackoffMs;
  }

  setBackoffForTest(initialMs: number): void {
    if (!Number.isFinite(initialMs) || initialMs < 0) throw new TypeError("Backoff must be a finite non-negative number");
    this.initialBackoffMs = initialMs;
    this.currentBackoffMs = initialMs;
    this.testBackoffOverrideMs = initialMs;
  }
}
