import { describe, expect, it } from "vitest";
import { GatewayReconnectPolicy } from "./reconnectPolicy";

describe("GatewayReconnectPolicy", () => {
  it("uses a one-second initial ceiling and jittered delay", () => {
    const policy = new GatewayReconnectPolicy();
    expect(policy.currentBackoffMs).toBe(1_000);
    expect(policy.nextDelayMs(() => 0)).toBe(300);
    expect(policy.nextDelayMs(() => 0.5)).toBe(500);
    expect(policy.nextDelayMs(() => 0.999)).toBe(999);
  });

  it("doubles to a 30-second cap", () => {
    const policy = new GatewayReconnectPolicy();
    [2_000, 4_000, 8_000, 16_000, 30_000, 30_000].forEach((expected) => {
      policy.advance();
      expect(policy.currentBackoffMs).toBe(expected);
    });
  });

  it("pins server-not-ready failures to the short three-second lane", () => {
    const policy = new GatewayReconnectPolicy();
    policy.advance();
    policy.advance();
    policy.advance(true);
    expect(policy.currentBackoffMs).toBe(3_000);
    policy.advance(true);
    expect(policy.currentBackoffMs).toBe(3_000);
    expect(policy.nextDelayMs(() => 0.999)).toBe(2_997);
  });

  it("returns to the initial ceiling after a successful ready handshake", () => {
    const policy = new GatewayReconnectPolicy();
    policy.advance();
    policy.advance();
    policy.reset();
    expect(policy.currentBackoffMs).toBe(1_000);
  });

  it("supports deterministic test delays and rejects invalid overrides", () => {
    const policy = new GatewayReconnectPolicy();
    policy.setBackoffForTest(1_500);
    policy.advance();
    expect(policy.nextDelayMs(() => 0)).toBe(1_500);
    expect(() => policy.setBackoffForTest(-1)).toThrow("non-negative");
  });
});
