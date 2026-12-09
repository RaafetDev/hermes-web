import { afterEach, describe, expect, it, vi } from "vitest";
import { REPLY_PAUSE_CAP_MS, ReplyPauseLifecycle } from "./replyPauseLifecycle";

describe("ReplyPauseLifecycle", () => {
  afterEach(() => vi.useRealTimers());

  it("holds sends through a continuation and restarts the 120-second cap", () => {
    vi.useFakeTimers();
    const changes = vi.fn();
    const expired = vi.fn();
    const lifecycle = new ReplyPauseLifecycle(changes, expired);

    lifecycle.pause();
    expect(lifecycle.isPaused).toBe(true);
    expect(changes).toHaveBeenLastCalledWith(true);

    vi.advanceTimersByTime(REPLY_PAUSE_CAP_MS - 1);
    lifecycle.continue();
    vi.advanceTimersByTime(REPLY_PAUSE_CAP_MS - 1);
    expect(lifecycle.isPaused).toBe(true);
    expect(expired).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(lifecycle.isPaused).toBe(false);
    expect(changes).toHaveBeenLastCalledWith(false);
    expect(expired).toHaveBeenCalledTimes(1);
  });

  it("clears the cap when a continuation completes", () => {
    vi.useFakeTimers();
    const expired = vi.fn();
    const lifecycle = new ReplyPauseLifecycle(() => undefined, expired);

    lifecycle.pause();
    lifecycle.complete();
    vi.advanceTimersByTime(REPLY_PAUSE_CAP_MS + 1);

    expect(lifecycle.isPaused).toBe(false);
    expect(expired).not.toHaveBeenCalled();
  });

  it("lets Stop and reset cancel a pending continuation", () => {
    vi.useFakeTimers();
    const expired = vi.fn();
    const lifecycle = new ReplyPauseLifecycle(() => undefined, expired);

    lifecycle.pause();
    lifecycle.stop();
    lifecycle.pause();
    lifecycle.reset();
    vi.advanceTimersByTime(REPLY_PAUSE_CAP_MS + 1);

    expect(lifecycle.isPaused).toBe(false);
    expect(expired).not.toHaveBeenCalled();
  });

  it("rejects invalid pause caps", () => {
    expect(() => new ReplyPauseLifecycle(() => undefined, () => undefined, 0)).toThrow();
  });
});
