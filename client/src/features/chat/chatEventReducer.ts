export interface ChatTodoItem {
  id: string;
  content: string;
  status: string;
  parent: string | null;
}

export interface ChatSubagentLogLine {
  text: string;
  isError: boolean;
  isSummary: boolean;
}

export interface ChatSubagentIndicator {
  type: string;
  goal: string | null;
  taskIndex: number | null;
  taskCount: number | null;
  text: string | null;
  status: string;
  summary: string | null;
  subagentId: string | null;
  childSessionId: string | null;
  logs: ChatSubagentLogLine[];
  durationSeconds: number | null;
  model: string | null;
  lastEventTimestamp: number;
}

export interface ChatUsageSnapshot {
  [key: string]: string | number | boolean | string[] | null;
}

export interface ChatAuxiliaryState {
  todos: ChatTodoItem[];
  todoRevision: number | null;
  subagents: ChatSubagentIndicator[];
  usage: ChatUsageSnapshot;
}

export interface AuxiliaryGatewayEvent {
  type: string;
  sessionId: string | null;
  payload: Record<string, unknown> | null;
  name?: string | null;
  revision?: number | null;
  todos?: unknown;
}

const EMPTY_STATE: ChatAuxiliaryState = {
  todos: [],
  todoRevision: null,
  subagents: [],
  usage: {}
};

export function createInitialChatAuxiliaryState(): ChatAuxiliaryState {
  return { ...EMPTY_STATE, todos: [], subagents: [], usage: {} };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function finiteNumber(value: unknown): number | null {
  return typeof value === "number" && Number.isFinite(value) ? value : null;
}

function parseTodos(payload: Record<string, unknown> | null, event: AuxiliaryGatewayEvent): ChatTodoItem[] {
  const candidates: unknown[] = [
    event.todos,
    payload?.todos,
    isRecord(payload?.args) ? payload.args.todos : undefined,
    isRecord(payload?.parameters) ? payload.parameters.todos : undefined,
    isRecord(payload?.result) ? payload.result.todos : undefined
  ];
  const raw = candidates.find(Array.isArray);
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry): ChatTodoItem[] => {
    if (!isRecord(entry) || typeof entry.id !== "string") return [];
    const content = typeof entry.content === "string"
      ? entry.content
      : typeof entry.text === "string" ? entry.text : "";
    const status = typeof entry.status === "string" ? entry.status : "pending";
    const parent = typeof entry.parent === "string" && entry.parent.trim() ? entry.parent : null;
    return [{ id: entry.id, content, status, parent }];
  });
}

export function resolveUsageModel(
  currentModel: string | null | undefined,
  incomingModel: unknown
): string | null {
  const incoming = typeof incomingModel === "string" ? incomingModel.trim() : "";
  if (!incoming) return currentModel?.trim() || null;
  const current = currentModel?.trim();
  if (!current) return incoming;
  const unchanged = incoming.toLowerCase() === current.toLowerCase() ||
    (current.includes("/") && incoming.toLowerCase() === current.slice(current.indexOf("/") + 1).toLowerCase());
  return unchanged ? current : incoming;
}

function mergeUsage(
  previous: ChatUsageSnapshot,
  payload: Record<string, unknown> | null,
  currentModelFallback?: string | null,
  allowModelUpdate = true
): ChatUsageSnapshot {
  const source = isRecord(payload?.usage) ? payload.usage : payload;
  if (!source) return previous;
  const previousModel = typeof previous.model === "string" && previous.model.trim()
    ? previous.model
    : currentModelFallback ?? null;
  const incomingModel = typeof source.model === "string" ? source.model : null;
  // A pending model switch owns the model identity. Usage counters may still
  // arrive from the previous turn, but they must not roll the active model or
  // its context denominator backwards while the switch RPC is unresolved.
  const resolvedModel = allowModelUpdate
    ? resolveUsageModel(previousModel, incomingModel)
    : previousModel;
  const modelChanged = allowModelUpdate && Boolean(incomingModel?.trim()) &&
    (!previousModel || resolvedModel !== previousModel);
  const incomingContextMax = finiteNumber(source.context_max ?? source.context_length);
  const hasIncomingPositiveContextMax = incomingContextMax !== null && incomingContextMax > 0;
  const fields: Record<string, "number" | "string" | "boolean" | "string[]"> = {
    model: "string", provider: "string",
    input_tokens: "number", output_tokens: "number", reasoning_tokens: "number",
    prompt_tokens: "number", completion_tokens: "number", total_tokens: "number",
    api_calls: "number", cache_read_tokens: "number", cache_write_tokens: "number",
    compressions: "number", context_used: "number", context_max: "number",
    context_percent: "number", context_source: "string", context_estimated: "boolean",
    cache_hit_percent: "number", avg_latency_seconds: "number", avg_tps: "number",
    active_subagents: "number", dev_credits_spent_micros: "number", cost_usd: "number",
    cost_status: "string", cost_source: "string", credits_lines: "string[]"
  };
  const aliases: Record<string, string> = {
    provider: "billing_provider",
    input_tokens: "input", output_tokens: "output", reasoning_tokens: "reasoning",
    prompt_tokens: "prompt", completion_tokens: "completion", total_tokens: "total",
    api_calls: "calls", cache_read_tokens: "cache_read", cache_write_tokens: "cache_write",
    compressions: "compression_count", context_used: "context_tokens", context_max: "context_length",
    cache_hit_percent: "cache_hit_pct", avg_latency_seconds: "avg_latency_s", avg_tps: "tokens_per_s",
    cost_usd: "estimated_cost_usd"
  };
  const next = { ...previous };
  for (const [key, kind] of Object.entries(fields)) {
    if (key === "model") {
      if (allowModelUpdate && resolvedModel) next.model = resolvedModel;
      continue;
    }
    if (key === "context_max" && !allowModelUpdate) continue;
    const value = source[key] ?? (aliases[key] ? source[aliases[key]!] : undefined);
    if (kind === "number" && finiteNumber(value) !== null) next[key] = value as number;
    else if (kind === "string" && typeof value === "string") next[key] = value;
    else if (kind === "boolean" && typeof value === "boolean") next[key] = value;
    else if (kind === "string[]" && Array.isArray(value)) {
      next[key] = value.filter((item): item is string => typeof item === "string");
    }
  }
  // Android retains the previous positive counters when omitted or invalid.
  if (!(typeof next.avg_tps === "number" && next.avg_tps > 0)) delete next.avg_tps;
  if (!(typeof next.context_used === "number" && next.context_used > 0)) delete next.context_used;
  if (!(typeof next.context_max === "number" && next.context_max > 0)) delete next.context_max;
  const merged = { ...previous, ...next };
  // A model switch invalidates the previous context denominator unless the new snapshot supplies one.
  if (modelChanged && !hasIncomingPositiveContextMax) {
    delete merged.context_max;
  }
  return merged;
}


/** Android rejects model identity/context updates from a turn that began before the latest model switch. */
export function canApplyUsageModelUpdate(
  modelSwitchPending: boolean,
  activeTurnModelGeneration: number,
  modelGeneration: number
): boolean {
  return !modelSwitchPending && activeTurnModelGeneration === modelGeneration;
}

/** A newly requested model invalidates the previous model's context-window denominator immediately. */
export function clearUsageContextWindow(state: ChatAuxiliaryState): ChatAuxiliaryState {
  if (!Object.prototype.hasOwnProperty.call(state.usage, "context_max")) return state;
  const usage = { ...state.usage };
  delete usage.context_max;
  return { ...state, usage };
}

/** Source-aligned subset of ChatWsEventReducer for todos, subagents and cumulative usage. */
export function reduceChatAuxiliaryEvent(
  state: ChatAuxiliaryState,
  event: AuxiliaryGatewayEvent,
  currentSessionId: string,
  now = Date.now(),
  currentModelFallback?: string | null,
  allowModelUpdate = true
): ChatAuxiliaryState {
  if (event.sessionId && event.sessionId !== currentSessionId) return state;

  if (event.type === "message.start") {
    const terminalStatuses = new Set(["completed", "done", "failed", "interrupted"]);
    if (state.subagents.every((item) => item.type === "subagent.complete" || terminalStatuses.has(item.status))) {
      return { ...state, subagents: [] };
    }
    return state;
  }

  if (event.type === "todo.updated") {
    return {
      ...state,
      todos: parseTodos(event.payload, event),
      todoRevision: typeof event.revision === "number" ? event.revision : null
    };
  }

  // Android also hydrates the current plan from the todo tool's start/complete
  // payload. Empty or malformed tool payloads must not erase a known plan.
  if ((event.type === "tool.start" || event.type === "tool.complete") && event.name === "todo") {
    const todos = parseTodos(event.payload, event);
    if (todos.length > 0) return { ...state, todos };
  }

  if (event.type === "session.usage") {
    return { ...state, usage: mergeUsage(state.usage, event.payload, currentModelFallback, allowModelUpdate) };
  }

  if (!event.type.startsWith("subagent.")) return state;

  const payload = event.payload ?? {};
  const goal = typeof payload.goal === "string" ? payload.goal : null;
  const taskIndex = finiteNumber(payload.task_index);
  const taskCount = finiteNumber(payload.task_count);
  const text = typeof payload.text === "string" ? payload.text : null;
  const status = typeof payload.status === "string" ? payload.status : null;
  const summary = typeof payload.summary === "string" ? payload.summary : null;
  const durationSeconds = finiteNumber(payload.duration_seconds);
  const model = typeof payload.model === "string" ? payload.model : null;
  const subagentId = typeof payload.subagent_id === "string"
    ? payload.subagent_id
    : typeof payload.child_session_id === "string" ? payload.child_session_id : null;
  const childSessionId = typeof payload.child_session_id === "string" ? payload.child_session_id : null;

  let index = -1;
  if (subagentId) {
    for (let cursor = state.subagents.length - 1; cursor >= 0; cursor -= 1) {
      if (state.subagents[cursor]?.subagentId === subagentId) { index = cursor; break; }
    }
  } else if (goal) {
    for (let cursor = state.subagents.length - 1; cursor >= 0; cursor -= 1) {
      if (state.subagents[cursor]?.goal === goal) { index = cursor; break; }
    }
  }
  const existing = index >= 0 ? state.subagents[index] : undefined;
  const logs = existing ? [...existing.logs] : [];
  if (text?.trim() && logs.at(-1)?.text !== text) {
    logs.push({ text, isError: status === "failed", isSummary: false });
  }
  if (event.type === "subagent.complete" && summary?.trim() && logs.at(-1)?.text !== summary) {
    logs.push({ text: summary, isError: false, isSummary: true });
  }

  const finalStatus = event.type === "subagent.complete"
    ? status ?? "completed"
    : status ?? existing?.status ?? "running";
  const indicator: ChatSubagentIndicator = {
    type: event.type,
    goal: goal ?? existing?.goal ?? null,
    taskIndex: taskIndex === null ? existing?.taskIndex ?? null : Math.trunc(taskIndex),
    taskCount: taskCount === null ? existing?.taskCount ?? null : Math.trunc(taskCount),
    text: summary ?? text ?? existing?.text ?? null,
    status: finalStatus,
    summary: summary ?? existing?.summary ?? null,
    subagentId: subagentId ?? existing?.subagentId ?? null,
    childSessionId: childSessionId ?? existing?.childSessionId ?? null,
    logs: logs.slice(-30),
    durationSeconds: durationSeconds ?? existing?.durationSeconds ?? null,
    model: model ?? existing?.model ?? null,
    lastEventTimestamp: now
  };
  const subagents = [...state.subagents];
  if (index >= 0) subagents[index] = indicator;
  else subagents.push(indicator);
  return { ...state, subagents };
}
