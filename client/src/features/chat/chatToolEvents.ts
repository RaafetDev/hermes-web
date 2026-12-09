export interface ChatToolRow {
  id: string;
  role: "assistant" | "tool" | "system";
  content: string;
  toolName?: string;
  toolId?: string;
  status?: string;
  progressPreview?: string;
}

export interface ChatToolGatewayEvent {
  type: string;
  name?: string | null;
  toolId?: string | null;
  preview?: string | null;
  payload: Record<string, unknown> | null;
}

function findRunningToolIndex(rows: readonly ChatToolRow[], event: ChatToolGatewayEvent): number {
  for (let index = rows.length - 1; index >= 0; index -= 1) {
    const row = rows[index];
    if (!row || row.role !== "tool" || row.status !== "running") continue;

    // An explicit gateway identity is authoritative. Never attach an event to
    // another invocation merely because both calls use the same tool name.
    if (event.toolId) {
      if (row.toolId === event.toolId) return index;
      continue;
    }
    if (event.name && row.toolName === event.name) return index;
  }
  return -1;
}

function payloadText(payload: Record<string, unknown> | null): string | null {
  if (!payload) return null;
  try {
    return JSON.stringify(payload, null, 2);
  } catch {
    return null;
  }
}

/** Source-aligned tool row lifecycle from ChatWsEventReducer. */
export function reduceChatToolEvent<T extends ChatToolRow>(
  rows: readonly T[],
  event: ChatToolGatewayEvent,
  createId: () => string = () => "tool-live-" + (rows.length + 1)
): T[] {
  if (event.type === "tool.start") {
    const content = payloadText(event.payload) ?? "";
    return [...rows, {
      id: event.toolId ? "tool-" + event.toolId : createId(),
      role: "tool",
      content,
      toolName: event.name || "Tool",
      ...(event.toolId ? { toolId: event.toolId } : {}),
      status: "running"
    } as T];
  }

  if (
    event.type !== "tool.complete" &&
    event.type !== "tool.progress" &&
    event.type !== "tool.generating"
  ) return [...rows];

  const index = findRunningToolIndex(rows, event);
  if (index < 0) return [...rows];

  const current = rows[index];
  if (!current) return [...rows];
  const next = [...rows];

  if (event.type === "tool.complete") {
    next[index] = {
      ...current,
      content: payloadText(event.payload) ?? current.content,
      status: "completed",
      progressPreview: undefined
    } as T;
  } else if (event.type === "tool.progress") {
    next[index] = {
      ...current,
      progressPreview: event.preview ?? undefined
    } as T;
  } else {
    next[index] = { ...current, progressPreview: undefined } as T;
  }

  return next;
}
