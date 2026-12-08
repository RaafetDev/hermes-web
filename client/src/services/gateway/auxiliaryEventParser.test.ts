import { describe, expect, it } from "vitest";
import { parseGatewayEvent } from "./eventParser";

describe("auxiliary Hermes chat event parsing", () => {
  it("preserves todo snapshots and their revision", () => {
    expect(parseGatewayEvent({
      type: "todo.updated", session_id: "runtime-1",
      payload: { revision: 12, todos: [{ id: "t1", content: "Build", status: "pending" }] }
    })).toMatchObject({ type: "todo.updated", revision: 12, todos: [{ id: "t1" }] });
  });

  it("parses subagent and review event envelopes without losing payload fields", () => {
    expect(parseGatewayEvent({
      type: "subagent.progress", session_id: "runtime-1",
      payload: { subagent_id: "child-1", text: "Searching", status: "running" }
    })).toMatchObject({ type: "subagent.progress", sessionId: "runtime-1", payload: { subagent_id: "child-1" } });
    expect(parseGatewayEvent({
      type: "review.summary", payload: { text: "  Review complete  " }
    })).toMatchObject({ type: "review.summary", text: "Review complete" });
  });

  it("parses message reactions with validated row identity and emoji entries", () => {
    expect(parseGatewayEvent({
      type: "message.reaction", session_id: "runtime-1",
      payload: { row_id: 44, role: "assistant", reactions: [
        { emoji: "👍", author: "user" }, { emoji: "", author: "invalid" }, { author: "invalid" }
      ] }
    })).toMatchObject({
      rowId: 44, reactionRole: "assistant",
      reactions: [{ emoji: "👍", author: "user" }]
    });
    expect(parseGatewayEvent({ type: "message.reaction", payload: { row_id: "44" } })).toBeNull();
  });

  it("validates plugin cards and retains only string directive attributes", () => {
    expect(parseGatewayEvent({
      type: "plugin.card", session_id: "runtime-1",
      payload: {
        plugin_id: "weather", card_id: "c1", text: "Forecast",
        directive: { name: "forecast", attrs: { city: "Algiers", units: "c", ignored: 3 } }
      }
    })).toMatchObject({
      pluginId: "weather", cardId: "c1", text: "Forecast",
      directiveName: "forecast", directiveAttrs: { city: "Algiers", units: "c" }
    });
    expect(parseGatewayEvent({ type: "plugin.card", payload: { plugin_id: "weather", card_id: "c1", text: " " } })).toBeNull();
  });

  it("reads background job labels with the upstream name fallback", () => {
    expect(parseGatewayEvent({ type: "background.complete", payload: { name: "Memory review" } }))
      .toMatchObject({ label: "Memory review" });
  });
});
