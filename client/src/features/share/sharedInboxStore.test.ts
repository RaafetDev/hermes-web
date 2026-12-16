import { describe, expect, it } from "vitest";
import { isSharedInboxExpired, SHARED_INBOX_MAX_AGE_MS } from "./sharedInboxStore";

describe("shared inbox retention", () => {
  const now = 2_000_000_000_000;

  it("uses the seven-day retention window used by Android pasted-image cache cleanup", () => {
    expect(SHARED_INBOX_MAX_AGE_MS).toBe(7 * 24 * 60 * 60 * 1000);
  });

  it("keeps a record inside the retention window", () => {
    expect(isSharedInboxExpired(now - SHARED_INBOX_MAX_AGE_MS + 1, now)).toBe(false);
    expect(isSharedInboxExpired(now, now)).toBe(false);
  });

  it("expires records older than seven days but keeps the exact cutoff", () => {
    expect(isSharedInboxExpired(now - SHARED_INBOX_MAX_AGE_MS, now)).toBe(false);
    expect(isSharedInboxExpired(now - SHARED_INBOX_MAX_AGE_MS - 1, now)).toBe(true);
  });

  it("fails closed for missing or invalid creation timestamps", () => {
    expect(isSharedInboxExpired(undefined, now)).toBe(true);
    expect(isSharedInboxExpired(Number.NaN, now)).toBe(true);
    expect(isSharedInboxExpired(-1, now)).toBe(true);
  });
});
