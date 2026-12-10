import { describe, expect, it } from "vitest";
import { matchesCancelledServerRequest, matchesPromptExpiry } from "./requestCancellation";
import {
  canApplyUsageModelUpdate,
  clearUsageContextWindow,
  createInitialChatAuxiliaryState,
  reduceChatAuxiliaryEvent,
  resolveUsageModel
} from "./chatEventReducer";

describe("chat auxiliary gateway event reducer", () => {
  it("replaces todo snapshots and supports nested tool argument shapes", () => {
    const state = createInitialChatAuxiliaryState();
    const next = reduceChatAuxiliaryEvent(state, {
      type: "todo.updated",
      sessionId: "runtime-1",
      revision: 7,
      payload: { args: { todos: [
        { id: "t1", text: "Inspect source", status: "in_progress" },
        { id: "t2", content: "Write tests", parent: "t1" },
        { content: "invalid: no id" }
      ] } }
    }, "runtime-1");
    expect(next.todoRevision).toBe(7);
    expect(next.todos).toEqual([
      { id: "t1", content: "Inspect source", status: "in_progress", parent: null },
      { id: "t2", content: "Write tests", status: "pending", parent: "t1" }
    ]);
  });

  it("ignores events from a different runtime session", () => {
    const state = createInitialChatAuxiliaryState();
    expect(reduceChatAuxiliaryEvent(state, {
      type: "todo.updated", sessionId: "other", payload: { todos: [{ id: "x" }] }
    }, "runtime-1")).toBe(state);
  });

  it("merges cumulative usage snapshots without erasing omitted fields", () => {
    const state = createInitialChatAuxiliaryState();
    const first = reduceChatAuxiliaryEvent(state, {
      type: "session.usage", sessionId: "runtime-1",
      payload: { usage: { context_used: 1200, context_max: 8000, avg_tps: 24.5, model: "provider/model" } }
    }, "runtime-1");
    const second = reduceChatAuxiliaryEvent(first, {
      type: "session.usage", sessionId: "runtime-1",
      payload: { usage: { output_tokens: 40, avg_tps: 0 } }
    }, "runtime-1");
    expect(second.usage).toMatchObject({
      context_used: 1200, context_max: 8000, avg_tps: 24.5,
      model: "provider/model", output_tokens: 40
    });
  });

  it("maps session.stats aliases into the same cumulative usage snapshot", () => {
    const state = createInitialChatAuxiliaryState();
    const next = reduceChatAuxiliaryEvent(state, {
      type: "session.usage", sessionId: "runtime-1",
      payload: { usage: { input_tokens: 18, output_tokens: 22, context_tokens: 900, context_length: 4096, tokens_per_s: 12.5 } }
    }, "runtime-1");
    expect(next.usage).toMatchObject({
      input_tokens: 18, output_tokens: 22, context_used: 900, context_max: 4096, avg_tps: 12.5
    });
  });

  it("clears only terminal subagent indicators at the start of a new turn", () => {
    let state = createInitialChatAuxiliaryState();
    state = reduceChatAuxiliaryEvent(state, {
      type: "subagent.complete", sessionId: "runtime-1",
      payload: { subagent_id: "child-1", status: "completed" }
    }, "runtime-1");
    const next = reduceChatAuxiliaryEvent(state, {
      type: "message.start", sessionId: "runtime-1", payload: null
    }, "runtime-1");
    expect(next.subagents).toEqual([]);
  });

  it("retains cancelled subagents when Android would not clear the indicator", () => {
    let state = createInitialChatAuxiliaryState();
    state = reduceChatAuxiliaryEvent(state, {
      type: "subagent.progress", sessionId: "runtime-1",
      payload: { subagent_id: "child-cancelled", status: "cancelled" }
    }, "runtime-1");
    const next = reduceChatAuxiliaryEvent(state, {
      type: "message.start", sessionId: "runtime-1", payload: null
    }, "runtime-1");
    expect(next.subagents).toHaveLength(1);
  });

  it("upserts subagents by stable id, deduplicates log tails and caps logs at 30", () => {
    let state = createInitialChatAuxiliaryState();
    state = reduceChatAuxiliaryEvent(state, {
      type: "subagent.start", sessionId: "runtime-1",
      payload: { subagent_id: "child-1", goal: "Research", task_index: 1, task_count: 2, text: "Started" }
    }, "runtime-1", 10);
    state = reduceChatAuxiliaryEvent(state, {
      type: "subagent.progress", sessionId: "runtime-1",
      payload: { subagent_id: "child-1", text: "Started" }
    }, "runtime-1", 20);
    expect(state.subagents).toHaveLength(1);
    expect(state.subagents[0]?.logs).toHaveLength(1);
    for (let i = 0; i < 35; i += 1) {
      state = reduceChatAuxiliaryEvent(state, {
        type: "subagent.progress", sessionId: "runtime-1",
        payload: { subagent_id: "child-1", text: `line-${i}` }
      }, "runtime-1", 30 + i);
    }
    expect(state.subagents[0]?.logs).toHaveLength(30);
    state = reduceChatAuxiliaryEvent(state, {
      type: "subagent.complete", sessionId: "runtime-1",
      payload: { subagent_id: "child-1", status: "completed", summary: "Finished" }
    }, "runtime-1", 99);
    expect(state.subagents[0]).toMatchObject({ status: "completed", summary: "Finished" });
    expect(state.subagents[0]?.logs.at(-1)).toMatchObject({ text: "Finished", isSummary: true });
  });
  it("hydrates todos from the todo tool payload when no todo.updated event was sent", () => {
    const next = reduceChatAuxiliaryEvent(createInitialChatAuxiliaryState(), {
      type: "tool.start",
      name: "todo",
      sessionId: "runtime-1",
      payload: { args: { todos: [{ id: "t1", text: "Review source", status: "in_progress" }] } }
    }, "runtime-1");
    expect(next.todos).toEqual([
      { id: "t1", content: "Review source", status: "in_progress", parent: null }
    ]);
  });

  it("does not erase an existing todo plan when a todo tool payload is empty or malformed", () => {
    const existing = {
      ...createInitialChatAuxiliaryState(),
      todos: [{ id: "t1", content: "Keep this", status: "pending", parent: null }]
    };
    const next = reduceChatAuxiliaryEvent(existing, {
      type: "tool.complete", name: "todo", sessionId: "runtime-1", payload: { result: { todos: [] } }
    }, "runtime-1");
    expect(next.todos).toEqual(existing.todos);
  });

  it("preserves a qualified provider model when usage reports only its unchanged model suffix", () => {
    expect(resolveUsageModel("provider/model-v2", "MODEL-V2")).toBe("provider/model-v2");
    expect(resolveUsageModel("provider/model-v2", "provider/model-v2")).toBe("provider/model-v2");
  });

  it("updates a changed session model and invalidates a stale context denominator", () => {
    const existing = {
      ...createInitialChatAuxiliaryState(),
      usage: {
        model: "provider/old-model",
        context_max: 64_000,
        context_used: 12_000,
        avg_tps: 31
      }
    };
    const next = reduceChatAuxiliaryEvent(existing, {
      type: "session.usage",
      sessionId: "runtime-1",
      payload: { usage: { model: "new-provider/new-model", output_tokens: 80 } }
    }, "runtime-1");
    expect(next.usage).toMatchObject({
      model: "new-provider/new-model",
      context_used: 12_000,
      avg_tps: 31,
      output_tokens: 80
    });
    expect(next.usage).not.toHaveProperty("context_max");
  });

  it("retains the context denominator for an unchanged model when the snapshot omits it", () => {
    const existing = {
      ...createInitialChatAuxiliaryState(),
      usage: { model: "provider/model", context_max: 32_000, context_used: 5_000 }
    };
    const next = reduceChatAuxiliaryEvent(existing, {
      type: "session.usage",
      sessionId: "runtime-1",
      payload: { usage: { model: "model", output_tokens: 10 } }
    }, "runtime-1");
    expect(next.usage).toMatchObject({
      model: "provider/model", context_max: 32_000, context_used: 5_000, output_tokens: 10
    });
  });

  it("uses the active model label as fallback and ignores blank model updates", () => {
    const initial = createInitialChatAuxiliaryState();
    const first = reduceChatAuxiliaryEvent(initial, {
      type: "session.usage", sessionId: "runtime-1",
      payload: { usage: { model: "model" } }
    }, "runtime-1", Date.now(), "provider/model");
    expect(first.usage.model).toBe("provider/model");
    const second = reduceChatAuxiliaryEvent(first, {
      type: "session.usage", sessionId: "runtime-1",
      payload: { usage: { model: "   ", output_tokens: 4 } }
    }, "runtime-1");
    expect(second.usage).toMatchObject({ model: "provider/model", output_tokens: 4 });
  });


  it("keeps the active model and context denominator while a model switch is pending", () => {
    const existing = {
      ...createInitialChatAuxiliaryState(),
      usage: {
        model: "provider/current-model",
        context_max: 64_000,
        context_used: 8_000,
        avg_tps: 22
      }
    };
    const next = reduceChatAuxiliaryEvent(existing, {
      type: "session.usage",
      sessionId: "runtime-1",
      payload: {
        usage: {
          model: "provider/previous-turn-model",
          context_max: 32_000,
          context_used: 9_000,
          output_tokens: 48,
          avg_tps: 0
        }
      }
    }, "runtime-1", Date.now(), "provider/current-model", false);

    expect(next.usage).toMatchObject({
      model: "provider/current-model",
      context_max: 64_000,
      context_used: 9_000,
      output_tokens: 48,
      avg_tps: 22
    });
  });

  it("accepts the new model and invalidates the stale context denominator after the switch settles", () => {
    const existing = {
      ...createInitialChatAuxiliaryState(),
      usage: {
        model: "provider/current-model",
        context_max: 64_000,
        context_used: 8_000
      }
    };
    const next = reduceChatAuxiliaryEvent(existing, {
      type: "session.usage",
      sessionId: "runtime-1",
      payload: { usage: { model: "provider/new-model", output_tokens: 12 } }
    }, "runtime-1", Date.now(), "provider/current-model", true);

    expect(next.usage.model).toBe("provider/new-model");
    expect(next.usage).not.toHaveProperty("context_max");
    expect(next.usage.context_used).toBe(8_000);
  });

  it("rejects model updates from a turn that predates the latest model generation", () => {
    expect(canApplyUsageModelUpdate(false, 4, 5)).toBe(false);
    expect(canApplyUsageModelUpdate(true, 5, 5)).toBe(false);
    expect(canApplyUsageModelUpdate(false, 5, 5)).toBe(true);
  });

  it("clears only the stale context denominator when a model switch is initiated", () => {
    const state = {
      ...createInitialChatAuxiliaryState(),
      usage: { model: "provider/old", context_used: 12_000, context_max: 128_000, output_tokens: 80 }
    };
    const next = clearUsageContextWindow(state);
    expect(next.usage).toMatchObject({ model: "provider/old", context_used: 12_000, output_tokens: 80 });
    expect(next.usage).not.toHaveProperty("context_max");
    expect(state.usage.context_max).toBe(128_000);
  });
});

describe("server request cancellation identity", () => {
  it("matches modern JSON-RPC ids and legacy request ids", () => {
    expect(matchesCancelledServerRequest({ requestId: null, serverRequestId: "rpc-1" }, "rpc-1")).toBe(true);
    expect(matchesCancelledServerRequest({ requestId: "legacy-1", serverRequestId: null }, "legacy-1")).toBe(true);
    expect(matchesCancelledServerRequest({ requestId: "legacy-1", serverRequestId: "rpc-1" }, "rpc-1")).toBe(true);
  });

  it("does not cancel a different prompt or an unidentified prompt", () => {
    expect(matchesCancelledServerRequest({ requestId: "request-a", serverRequestId: "rpc-a" }, "rpc-b")).toBe(false);
    expect(matchesCancelledServerRequest(null, "rpc-a")).toBe(false);
    expect(matchesCancelledServerRequest({ requestId: null, serverRequestId: null }, null)).toBe(false);
  });
});

describe("credential prompt expiry identity", () => {
  it("prefers the exact server request id over legacy prompt identity", () => {
    expect(matchesPromptExpiry(
      { requestId: "legacy-a", serverRequestId: "rpc-a" },
      { requestId: "legacy-a", serverRequestId: "rpc-b" }
    )).toBe(false);
    expect(matchesPromptExpiry(
      { requestId: "legacy-a", serverRequestId: "rpc-a" },
      { serverRequestId: "rpc-a" }
    )).toBe(true);
  });

  it("uses legacy request ids when no server id exists and permits id-less expiry", () => {
    expect(matchesPromptExpiry(
      { requestId: "legacy-a", serverRequestId: null },
      { requestId: "legacy-b" }
    )).toBe(false);
    expect(matchesPromptExpiry(
      { requestId: "legacy-a", serverRequestId: null },
      { requestId: "legacy-a" }
    )).toBe(true);
    expect(matchesPromptExpiry(
      { requestId: "legacy-a", serverRequestId: null },
      {}
    )).toBe(true);
    expect(matchesPromptExpiry(null, {})).toBe(false);
  });
});
