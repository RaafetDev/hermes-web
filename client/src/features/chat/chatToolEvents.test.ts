import { describe, expect, it } from "vitest";
import { reduceChatToolEvent, type ChatToolRow } from "./chatToolEvents";

const initial: ChatToolRow[] = [];

describe("chat tool event lifecycle", () => {
  it("keeps tool arguments while showing progress separately and clears it when generation resumes", () => {
    let rows = reduceChatToolEvent(initial, {
      type: "tool.start",
      name: "web_search",
      toolId: "call-1",
      payload: { name: "web_search", tool_id: "call-1", query: "Hermes" }
    });
    const originalContent = rows[0]?.content;
    rows = reduceChatToolEvent(rows, {
      type: "tool.progress", name: "web_search", toolId: "call-1",
      preview: "Fetching search results…", payload: null
    });
    expect(rows[0]).toMatchObject({
      content: originalContent,
      status: "running",
      progressPreview: "Fetching search results…"
    });

    rows = reduceChatToolEvent(rows, {
      type: "tool.generating", name: "web_search", toolId: "call-1", payload: null
    });
    expect(rows[0]?.progressPreview).toBeUndefined();
    expect(rows[0]?.content).toBe(originalContent);
  });

  it("completes only the matching stable tool invocation and replaces its result", () => {
    let rows = reduceChatToolEvent(initial, {
      type: "tool.start", name: "web_search", toolId: "call-1",
      payload: { tool_id: "call-1", query: "first" }
    });
    rows = reduceChatToolEvent(rows, {
      type: "tool.start", name: "web_search", toolId: "call-2",
      payload: { tool_id: "call-2", query: "second" }
    });
    rows = reduceChatToolEvent(rows, {
      type: "tool.complete", name: "web_search", toolId: "call-1",
      payload: { tool_id: "call-1", output: "first result" }
    });
    expect(rows.map(row => row.status)).toEqual(["completed", "running"]);
    expect(rows[0]?.content).toContain("first result");
    expect(rows[1]?.content).toContain("second");
  });

  it("does not fall back to tool name when an explicit ID does not match", () => {
    const rows: ChatToolRow[] = [{
      id: "existing", role: "tool", content: "arguments",
      toolName: "web_search", toolId: "different-id", status: "running"
    }];
    const next = reduceChatToolEvent(rows, {
      type: "tool.complete", name: "web_search", toolId: "missing-id",
      payload: { output: "must not attach" }
    });
    expect(next[0]).toEqual(rows[0]);
  });

  it("uses tool-name matching only for legacy events without a stable ID", () => {
    const rows: ChatToolRow[] = [{
      id: "legacy", role: "tool", content: "arguments",
      toolName: "web_search", status: "running"
    }];
    const next = reduceChatToolEvent(rows, {
      type: "tool.progress", name: "web_search", payload: null, preview: "working"
    });
    expect(next[0]?.progressPreview).toBe("working");
  });
});
