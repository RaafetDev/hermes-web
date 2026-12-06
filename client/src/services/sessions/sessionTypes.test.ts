import { describe, expect, it } from "vitest";
import { flattenSessionsWithBranches } from "@hermes-web/shared/types/sessionBranchTree";
import {
  parseLenientNullableBoolean,
  parseMessageReactions,
  sessionMessageDisplayReasoningText,
  sessionMessageTimestampMs,
  sessionMessageTokenCount,
  sessionMessageVisibleText,
  transcriptText
} from "@hermes-web/shared/types/serialization";
import type { SessionInfo } from "@hermes-web/shared/types/sessions";

const session = (id: string, values: Partial<SessionInfo> = {}): SessionInfo => ({ id, ...values });

describe("source-derived session data helpers", () => {
  it("decodes boolean, SQLite integer and string boolean representations", () => {
    expect(parseLenientNullableBoolean(true)).toBe(true);
    expect(parseLenientNullableBoolean(1)).toBe(true);
    expect(parseLenientNullableBoolean("1")).toBe(true);
    expect(parseLenientNullableBoolean(false)).toBe(false);
    expect(parseLenientNullableBoolean(0)).toBe(false);
    expect(parseLenientNullableBoolean("false")).toBe(false);
    expect(parseLenientNullableBoolean("null")).toBeNull();
    expect(parseLenientNullableBoolean("unknown")).toBeNull();
    expect(parseLenientNullableBoolean(0.5)).toBeNull();
  });

  it("renders text-only multipart transcript blocks and omits image scaffolding", () => {
    expect(transcriptText([
      { type: "text", text: "first" },
      { type: "image", data: "hidden-bytes" },
      { text: "legacy text block" },
      { type: "tool_use", id: "x" }
    ])).toBe("first\nlegacy text block");
  });


  it("combines display commentary with visible reply text without duplicating equivalent content", () => {
    expect(sessionMessageVisibleText({
      content: "raw",
      display_content: "Final answer",
      display_commentary: ["Checking the result", "One more pass"]
    })).toBe("Checking the result\n\nOne more pass\n\nFinal answer");
    expect(sessionMessageVisibleText({
      content: "same   answer",
      display_commentary: ["same answer"]
    })).toBe("same   answer");
    expect(sessionMessageVisibleText({
      content: "fallback reply",
      display_content: null,
      display_commentary: []
    })).toBe("fallback reply");
  });

  it("uses source precedence for reasoning and normalizes timestamp/token fields", () => {
    expect(sessionMessageDisplayReasoningText({
      reasoning: "raw reasoning",
      reasoning_text: "normalized reasoning",
      display_reasoning: "visible reasoning"
    })).toBe("visible reasoning");
    expect(sessionMessageDisplayReasoningText({ reasoning: "raw reasoning", reasoning_text: "normalized reasoning" })).toBe("raw reasoning");
    expect(sessionMessageDisplayReasoningText({ reasoning: { step: 1 } })).toBe('{"step":1}');
    expect(sessionMessageTimestampMs({ timestamp: 1_700_000_000 })).toBe(1_700_000_000_000);
    expect(sessionMessageTimestampMs({ timestamp: 1_700_000_000_000 })).toBe(1_700_000_000_000);
    expect(sessionMessageTokenCount({ token_count: "123" })).toBe(123);
    expect(sessionMessageTokenCount({ token_count: "not-a-number" })).toBeNull();
  });

  it("parses message reactions from display metadata", () => {
    expect(parseMessageReactions({ reactions: [
      { emoji: "👍", author: "alice" },
      { emoji: "", author: "nobody" },
      { emoji: "❤️" },
      null
    ] })).toEqual([
      { emoji: "👍", author: "alice" },
      { emoji: "❤️", author: "" }
    ]);
  });

  it("sorts root families by freshest descendant and children by their own recency", () => {
    const rows = [
      session("old-root", { last_active: 10 }),
      session("mid-root", { last_active: 60 }),
      session("child", { parent_session_id: "old-root", last_active: 100 }),
      session("sibling", { parent_session_id: "old-root", last_active: 80 })
    ];
    const result = flattenSessionsWithBranches(rows);
    expect(result.map((item) => item.session.id)).toEqual(["old-root", "child", "sibling", "mid-root"]);
    expect(result[1]).toMatchObject({ depth: 1, branchStem: "├─", isFork: true });
    expect(result[2]).toMatchObject({ depth: 1, branchStem: "└─", isFork: true });
  });

  it("honors reset markers and lineage-root aliases", () => {
    const rows = [
      session("visible-root", { last_active: 1 }),
      session("compressed-tip", { _lineage_root_id: "original-root", last_active: 50 }),
      session("reset-child", { parent_session_id: "visible-root", _reset_from: "old-turn", last_active: 100 }),
      session("fork", { parent_session_id: "original-root", last_active: 60 })
    ];
    const result = flattenSessionsWithBranches(rows);
    expect(result.find((item) => item.session.id === "reset-child")?.depth).toBe(0);
    expect(result.find((item) => item.session.id === "fork")?.depth).toBe(1);
  });

  it("preserves caller root order when requested and keeps every row through cycles", () => {
    const rows = [
      session("first", { last_active: 1 }),
      session("second", { last_active: 99 }),
      session("cycle-a", { parent_session_id: "cycle-b" }),
      session("cycle-b", { parent_session_id: "cycle-a" })
    ];
    expect(flattenSessionsWithBranches(rows, true).slice(0, 2).map((item) => item.session.id)).toEqual(["first", "second"]);
    expect(flattenSessionsWithBranches(rows).map((item) => item.session.id).sort()).toEqual(rows.map((item) => item.id).sort());
  });
});
