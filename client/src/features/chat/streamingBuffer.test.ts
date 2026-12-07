import { afterEach, describe, expect, it, vi } from "vitest";
import { StreamingBuffer } from "./streamingBuffer";

describe("StreamingBuffer", () => {
  afterEach(() => vi.useRealTimers());

  it("flushes the first delta immediately and keeps cumulative content", () => {
    let now = 1;
    const flush = vi.fn();
    const buffer = new StreamingBuffer(33, flush, () => now);

    buffer.append("Hello");
    expect(flush).toHaveBeenLastCalledWith("Hello");

    now = 10;
    buffer.append(" world");
    expect(flush).toHaveBeenCalledTimes(1);

    buffer.flushPending();
    expect(flush).toHaveBeenLastCalledWith("Hello world");
  });

  it("coalesces fast deltas into a trailing flush", () => {
    vi.useFakeTimers();
    let now = 1;
    const flush = vi.fn();
    const buffer = new StreamingBuffer(33, flush, () => now);

    buffer.append("A");
    now = 8;
    buffer.append("B");
    now = 15;
    buffer.append("C");
    expect(flush).toHaveBeenCalledTimes(1);

    now = 48;
    vi.advanceTimersByTime(33);
    expect(flush).toHaveBeenLastCalledWith("ABC");
    expect(flush).toHaveBeenCalledTimes(2);
  });

  it("flushes immediately when requested and cancels the trailing timer", () => {
    vi.useFakeTimers();
    let now = 1;
    const flush = vi.fn();
    const buffer = new StreamingBuffer(33, flush, () => now);

    buffer.append("A");
    now = 5;
    buffer.append("B");
    now = 6;
    buffer.append("C", true);

    expect(flush).toHaveBeenLastCalledWith("ABC");
    vi.advanceTimersByTime(100);
    expect(flush).toHaveBeenCalledTimes(2);
  });

  it("supports transition flush overrides without discarding accumulated text", () => {
    let now = 1;
    const flush = vi.fn();
    const override = vi.fn();
    const buffer = new StreamingBuffer(33, flush, () => now);

    buffer.append("partial");
    buffer.flushPending(override);
    expect(override).toHaveBeenCalledWith("partial");
    // The initial append flushes immediately; the transition override must not
    // send that same snapshot through the normal callback a second time.
    expect(flush).toHaveBeenCalledTimes(1);
    expect(flush).toHaveBeenLastCalledWith("partial");

    now = 40;
    buffer.append(" final");
    expect(flush).toHaveBeenCalledTimes(2);
    expect(flush).toHaveBeenLastCalledWith("partial final");
  });

  it("clears content and cancels scheduled flushes", () => {
    vi.useFakeTimers();
    let now = 1;
    const flush = vi.fn();
    const buffer = new StreamingBuffer(33, flush, () => now);

    buffer.append("A");
    now = 2;
    buffer.append("B");
    buffer.clear();
    now = 40;
    vi.advanceTimersByTime(100);

    expect(flush).toHaveBeenCalledTimes(1);
    buffer.append("new");
    expect(flush).toHaveBeenLastCalledWith("new");
  });
});
