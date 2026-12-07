import type { ParsedGatewayEvent } from "../../services/gateway/eventParser.js";

export interface ToolRiskRow {
  role: string;
  toolName?: string;
  toolId?: string;
  status?: string;
  risk?: string;
  findings?: string[];
  redacted?: boolean;
}

/**
 * Mirrors ChatWsEventReducer.onToolOutputRisk:
 * stable tool IDs take precedence, legacy tool names are the fallback,
 * and RUNNING rows take precedence over COMPLETED rows.
 */
export function applyToolOutputRisk<T extends ToolRiskRow>(
  rows: readonly T[],
  event: Pick<ParsedGatewayEvent, "toolId" | "name" | "risk" | "findings" | "redacted">
): T[] {
  const findLast = (matches: (row: T) => boolean): number => {
    for (let index = rows.length - 1; index >= 0; index -= 1) {
      const row = rows[index];
      if (row && matches(row)) return index;
    }
    return -1;
  };

  const matchesId = (row: T) => Boolean(event.toolId) && row.toolId === event.toolId;
  const matchesName = (row: T) => Boolean(event.name) && row.toolName === event.name;
  let index = findLast((row) => row.role === "tool" && row.status === "running" && matchesId(row));
  if (index < 0) index = findLast((row) => row.role === "tool" && row.status === "running" && matchesName(row));
  if (index < 0) index = findLast((row) => row.role === "tool" && row.status === "completed" && matchesId(row));
  if (index < 0) index = findLast((row) => row.role === "tool" && row.status === "completed" && matchesName(row));
  if (index < 0) return [...rows];

  const target = rows[index];
  if (!target) return [...rows];
  const updated = [...rows];
  updated[index] = {
    ...target,
    risk: event.risk ?? "low",
    findings: event.findings ?? [],
    redacted: event.redacted === true
  };
  return updated;
}
