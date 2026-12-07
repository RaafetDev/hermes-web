import { describe, expect, it } from "vitest";
import { applyToolOutputRisk, type ToolRiskRow } from "./toolRisk";

describe("applyToolOutputRisk", () => {
  it("prefers the exact stable tool ID over another running tool with the same name", () => {
    const rows: ToolRiskRow[] = [
      { role: "tool", toolName: "read_file", toolId: "tool-a", status: "running" },
      { role: "tool", toolName: "read_file", toolId: "tool-b", status: "running" }
    ];

    expect(applyToolOutputRisk(rows, {
      toolId: "tool-b",
      name: "read_file",
      risk: "high",
      findings: ["credential"],
      redacted: true
    })).toEqual([
      rows[0],
      { ...rows[1], risk: "high", findings: ["credential"], redacted: true }
    ]);
  });

  it("falls back to the tool name when the stable ID is missing or unmatched", () => {
    const rows: ToolRiskRow[] = [
      { role: "tool", toolName: "shell", toolId: "tool-1", status: "completed" }
    ];

    expect(applyToolOutputRisk(rows, {
      toolId: "unknown-id",
      name: "shell",
      risk: "medium",
      findings: [],
      redacted: false
    })[0]).toMatchObject({ risk: "medium", redacted: false });
  });

  it("prefers a running row over a completed row when only the name is available", () => {
    const rows: ToolRiskRow[] = [
      { role: "tool", toolName: "search", toolId: "old", status: "completed" },
      { role: "tool", toolName: "search", toolId: "new", status: "running" }
    ];

    const result = applyToolOutputRisk(rows, {
      toolId: null,
      name: "search",
      risk: "high",
      findings: ["sensitive output"],
      redacted: false
    });

    expect(result[0]?.risk).toBeUndefined();
    expect(result[1]?.risk).toBe("high");
  });

  it("does not modify rows when no matching tool exists", () => {
    const rows: ToolRiskRow[] = [{ role: "tool", toolName: "read_file", toolId: "tool-1", status: "completed" }];

    expect(applyToolOutputRisk(rows, {
      toolId: "other",
      name: "shell",
      risk: "high",
      findings: [],
      redacted: false
    })).toEqual(rows);
  });
});
