import { afterEach, describe, expect, it, vi } from "vitest";
import { ChatStreamingController } from "./chatStreamingController";
import { StreamingBuffer } from "./streamingBuffer";

describe("ChatStreamingController", () => {
  afterEach(() => vi.useRealTimers());

  it("flushes reasoning then tokens at reducer transitions, but not thinking", () => {
    vi.useFakeTimers();
    let now = 100;
    const tokenFlushes: string[] = [];
    const thinkingFlushes: string[] = [];
    const reasoningFlushes: string[] = [];
    const tokens = new StreamingBuffer(33, value => tokenFlushes.push(value), () => now);
    const thinking = new StreamingBuffer(33, value => thinkingFlushes.push(value), () => now);
    const reasoning = new StreamingBuffer(33, value => reasoningFlushes.push(value), () => now);
    const controller = new ChatStreamingController(tokens, thinking, reasoning);

    tokens.append("token-1", true);
    thinking.append("thinking-1", true);
    reasoning.append("reasoning-1", true);
    now += 1;
    tokens.append("-tail");
    thinking.append("-tail");
    reasoning.append("-tail");

    controller.flushPendingTransition();

    expect(reasoningFlushes).toEqual(["reasoning-1", "reasoning-1-tail"]);
    expect(tokenFlushes).toEqual(["token-1", "token-1-tail"]);
    expect(thinkingFlushes).toEqual(["thinking-1"]);
  });

  it("clears every channel and cancels trailing timers without flushing them", () => {
    vi.useFakeTimers();
    let now = 100;
    const tokenFlushes: string[] = [];
    const thinkingFlushes: string[] = [];
    const reasoningFlushes: string[] = [];
    const tokens = new StreamingBuffer(33, value => tokenFlushes.push(value), () => now);
    const thinking = new StreamingBuffer(33, value => thinkingFlushes.push(value), () => now);
    const reasoning = new StreamingBuffer(33, value => reasoningFlushes.push(value), () => now);
    const controller = new ChatStreamingController(tokens, thinking, reasoning);

    tokens.append("token-1", true);
    thinking.append("thinking-1", true);
    reasoning.append("reasoning-1", true);
    now += 1;
    tokens.append("-discard");
    thinking.append("-discard");
    reasoning.append("-discard");

    controller.clearStreamingBuffers();
    vi.advanceTimersByTime(100);

    expect(tokenFlushes).toEqual(["token-1"]);
    expect(thinkingFlushes).toEqual(["thinking-1"]);
    expect(reasoningFlushes).toEqual(["reasoning-1"]);
  });

  it("flushes pending reasoning before reset and clears the other channels", () => {
    vi.useFakeTimers();
    let now = 100;
    const order: string[] = [];
    const tokens = new StreamingBuffer(33, value => order.push("token:" + value), () => now);
    const thinking = new StreamingBuffer(33, value => order.push("thinking:" + value), () => now);
    const reasoning = new StreamingBuffer(33, value => order.push("reasoning:" + value), () => now);
    const controller = new ChatStreamingController(tokens, thinking, reasoning, () => order.push("reset"));

    tokens.append("token", true);
    thinking.append("thinking", true);
    reasoning.append("reasoning", true);
    now += 1;
    tokens.append("-discard");
    thinking.append("-discard");
    reasoning.append("-tail");

    controller.resetStreaming();

    expect(order).toEqual([
      "token:token",
      "thinking:thinking",
      "reasoning:reasoning",
      "reasoning:reasoning-tail",
      "reset"
    ]);
    vi.advanceTimersByTime(100);
    expect(order).toHaveLength(5);
  });

  it("uses the same clean transition for a new assistant message", () => {
    const reset = vi.fn();
    const controller = new ChatStreamingController(
      new StreamingBuffer(0, () => undefined),
      new StreamingBuffer(0, () => undefined),
      new StreamingBuffer(0, () => undefined),
      reset
    );

    controller.beginStreamingMessage();
    expect(reset).toHaveBeenCalledTimes(1);
  });
});
