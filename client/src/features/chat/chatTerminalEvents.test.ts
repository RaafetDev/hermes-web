import { describe, expect, it } from "vitest";
import {
  CONTINUING_NOTICE,
  REPETITION_LOOP_INTERRUPTED,
  isGatewayInterruptSentinel,
  isTitleGenerationFailure,
  replyFailureFromPayload,
  resolveReplyFailureProjectionIdentity,
  sanitizeReplyErrorDetails
} from "./chatTerminalEvents";

describe("chat terminal gateway outcomes", () => {
  it("recognizes only exact gateway interruption sentinel forms", () => {
    for (const value of [
      REPETITION_LOOP_INTERRUPTED,
      "Operation interrupted.",
      "Operation interrupted: provider retry exhausted.",
      "Operation interrupted during retry (timeout, attempt 1/3).",
      "  Operation interrupted.\n"
    ]) expect(isGatewayInterruptSentinel(value)).toBe(true);
    for (const value of [
      "Operation interrupted",
      "Operation interrupted. Here is what I found",
      "The operation was interrupted.",
      "Operation interrupted: first line.\nsecond line."
    ]) expect(isGatewayInterruptSentinel(value)).toBe(false);
    expect(CONTINUING_NOTICE).toBe("Continuing…");
  });

  it("does not classify ordinary completions as reply failures", () => {
    expect(replyFailureFromPayload({ status: "ok" }, "fallback")).toBeNull();
    expect(replyFailureFromPayload(null, "fallback")).toBeNull();
  });

  it("exports only approved error metadata and a sanitized diagnostic", () => {
    const failure = replyFailureFromPayload({
      status: "error",
      error: "HTTP 429",
      error_surface: {
        provider: "example", code: "rate_limit",
        unknown_field: "private-information", message: "private-conversation"
      }
    }, "fallback", "completion-1");
    expect(failure).toEqual({
      id: "reply-failure-completion-1",
      details: "code: rate_limit\nprovider: example\nHTTP 429"
    });
  });

  it("uses the gateway event sequence when a completion id is absent", () => {
    expect(replyFailureFromPayload({ status: "error", error: "failed" }, "", null, 91)?.id)
      .toBe("reply-failure-seq-91");
  });

  it("uses Android session-scoped failure and completion projection identities", () => {
    expect(resolveReplyFailureProjectionIdentity({
      sessionIdentity: "stored-session",
      completionId: "completion-7",
      candidateFailureId: "reply-failure-completion-7",
      hasPartial: true
    })).toEqual({
      messageId: "reply-failure-message-completion-7",
      failureId: "reply-failure-stored-session-completion-7",
      completionId: "completion-7"
    });
  });

  it("reuses the existing transient projection identity across repeated terminal failures", () => {
    const existing = {
      messageId: "reply-failure-message-first",
      failureId: "reply-failure-session-first",
      completionId: "first"
    };
    expect(resolveReplyFailureProjectionIdentity({
      sessionIdentity: "session",
      completionId: "second",
      candidateFailureId: "reply-failure-second",
      existing,
      hasPartial: true
    })).toEqual({ ...existing, completionId: "second" });
  });

  it("falls back to a failure-scoped partial identity only when visible partial content exists", () => {
    expect(resolveReplyFailureProjectionIdentity({
      sessionIdentity: "session",
      candidateFailureId: "reply-failure-seq-91",
      hasPartial: false
    })).toEqual({ messageId: null, failureId: "reply-failure-seq-91", completionId: null });
    expect(resolveReplyFailureProjectionIdentity({
      sessionIdentity: "session",
      candidateFailureId: "reply-failure-seq-91",
      hasPartial: true
    })).toEqual({
      messageId: "reply-failure-message-reply-failure-seq-91",
      failureId: "reply-failure-seq-91",
      completionId: null
    });
  });

  it("redacts credentials, private keys, bearer values and URLs", () => {
    const raw = [
      "Provider failed with HTTP 429",
      "Authorization: Bearer private-bearer",
      "Cookie: sid=private-cookie; csrf=private-csrf",
      '{"api_key":"private-key", "password": "private password", "access_token": "private-access"}',
      "https://user:private-pass@example.test/path?token=private-query",
      "OPENAI_API_KEY=private-env",
      "-----BEGIN PRIVATE KEY-----",
      "private-key-material",
      "-----END PRIVATE KEY-----"
    ].join("\n");
    const safe = sanitizeReplyErrorDetails(raw);
    expect(safe).toContain("HTTP 429");
    expect(safe).toContain("[REDACTED]");
    expect(safe).not.toContain("private-");
    expect(safe).not.toContain("private password");
  });

  it("bounds details and handles missing diagnostics safely", () => {
    expect(sanitizeReplyErrorDetails("x".repeat(100_000))).toBe("x".repeat(8192));
    expect(sanitizeReplyErrorDetails(null)).toBe("Unknown gateway error");
    expect(replyFailureFromPayload({ status: "error", partial: true }, "secret fallback")?.details)
      .toBe("Unknown gateway error");
  });

  it("filters only title-generation failures from durable notices", () => {
    expect(isTitleGenerationFailure("Title generation failed: HTTP 429")).toBe(true);
    expect(isTitleGenerationFailure("auxiliary title generation unavailable")).toBe(true);
    expect(isTitleGenerationFailure("goal reached")).toBe(false);
    expect(isTitleGenerationFailure(null)).toBe(false);
  });
});
