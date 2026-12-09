import { describe, expect, it, vi } from "vitest";
import { mobileGatewayMethods, type MobileGatewayMethod } from "../../services/gateway/methods";
import { compressSessionContext, createSessionBranch, createSubmissionId, dispatchSlashCommand, interruptSession, redirectSession, steerSession, submitPrompt, submitSideQuestion, switchSessionModel, type GatewayRpcSender } from "./chatService";

function gatewayReturning<T>(result: T) {
  const sendRpc = vi.fn(async () => result);
  return { gateway: { sendRpc } as unknown as GatewayRpcSender, sendRpc };
}

describe("submitPrompt", () => {
  it("sends the exact prompt.submit wire fields and returns the gateway receipt", async () => {
    const receipt = { status: "streaming", admission_id: "admission-1" };
    const { gateway, sendRpc } = gatewayReturning(receipt);

    await expect(submitPrompt(gateway, {
      sessionId: "runtime-session-1",
      text: "  Keep this text unchanged  "
    })).resolves.toBe(receipt);

    expect(sendRpc).toHaveBeenCalledOnce();
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.PROMPT_SUBMIT, {
      session_id: "runtime-session-1",
      text: "  Keep this text unchanged  "
    });
  });

  it("omits false queued, empty attachments and blank submission IDs", async () => {
    const { gateway, sendRpc } = gatewayReturning({ status: "queued" });

    await submitPrompt(gateway, {
      sessionId: "runtime-session-1",
      text: "next",
      queued: false,
      attachments: [],
      submissionId: "  "
    });

    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.PROMPT_SUBMIT, {
      session_id: "runtime-session-1",
      text: "next"
    });
  });

  it("includes queued=true, image refs and the original nonblank submission ID", async () => {
    const { gateway, sendRpc } = gatewayReturning({ status: "queued" });

    await submitPrompt(gateway, {
      sessionId: "runtime-session-1",
      text: "describe this",
      queued: true,
      attachments: [{ path: "/gateway/uploads/image.webp", mime: "image/webp" }],
      submissionId: "  send-123  "
    });

    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.PROMPT_SUBMIT, {
      session_id: "runtime-session-1",
      text: "describe this",
      queued: true,
      attachments: [{ path: "/gateway/uploads/image.webp", mime: "image/webp" }],
      submission_id: "  send-123  "
    });
  });

  it("does not send blank prompts or missing runtime session IDs", async () => {
    const { gateway, sendRpc } = gatewayReturning({});

    await expect(submitPrompt(gateway, { sessionId: " ", text: "hello" }))
      .rejects.toThrow("runtime session ID");
    await expect(submitPrompt(gateway, { sessionId: "session-1", text: " \n " }))
      .rejects.toThrow("must not be blank");
    expect(sendRpc).not.toHaveBeenCalled();
  });

  it("allows an empty text field only when attachments were already attached or are included", async () => {
    const { gateway, sendRpc } = gatewayReturning({ status: "streaming" });

    await submitPrompt(gateway, {
      sessionId: "session-1",
      text: "",
      allowEmptyText: true
    });

    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.PROMPT_SUBMIT, {
      session_id: "session-1",
      text: ""
    });
  });

  it("rejects malformed image references before issuing an RPC", async () => {
    const { gateway, sendRpc } = gatewayReturning({});

    await expect(submitPrompt(gateway, {
      sessionId: "session-1",
      text: "hello",
      attachments: [{ path: "", mime: "image/png" }]
    })).rejects.toThrow("path and MIME type");
    expect(sendRpc).not.toHaveBeenCalled();
  });
});

describe("interruptSession", () => {
  it("sends session.interrupt with only the runtime session ID", async () => {
    const { gateway, sendRpc } = gatewayReturning({ status: "interrupting" });

    await expect(interruptSession(gateway, "runtime-session-9"))
      .resolves.toEqual({ status: "interrupting" });

    expect(sendRpc).toHaveBeenCalledOnce();
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.SESSION_INTERRUPT, {
      session_id: "runtime-session-9"
    });
  });

  it("rejects a blank runtime session ID without sending", async () => {
    const { gateway, sendRpc } = gatewayReturning({});

    await expect(interruptSession(gateway, "  ")).rejects.toThrow("runtime session ID");
    expect(sendRpc).not.toHaveBeenCalled();
  });
});

describe("session correction routes", () => {
  it("sends session.redirect with only session_id and text", async () => {
    const response = { status: "redirected", text: "replace" };
    const { gateway, sendRpc } = gatewayReturning(response);
    await expect(redirectSession(gateway, "runtime-redirect", "replace")).resolves.toBe(response);
    expect(sendRpc).toHaveBeenCalledOnce();
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.SESSION_REDIRECT, {
      session_id: "runtime-redirect", text: "replace"
    });
  });

  it("sends session.steer with only session_id and text", async () => {
    const response = { status: "steered", text: "guide" };
    const { gateway, sendRpc } = gatewayReturning(response);
    await expect(steerSession(gateway, "runtime-steer", "guide")).resolves.toBe(response);
    expect(sendRpc).toHaveBeenCalledOnce();
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.SESSION_STEER, {
      session_id: "runtime-steer", text: "guide"
    });
  });

  it("rejects blank session IDs or correction text before sending", async () => {
    const { gateway, sendRpc } = gatewayReturning({});
    await expect(redirectSession(gateway, "", "text")).rejects.toThrow("runtime session ID");
    await expect(steerSession(gateway, "runtime-1", "  ")).rejects.toThrow("steering instruction");
    expect(sendRpc).not.toHaveBeenCalled();
  });
});

describe("createSubmissionId", () => {
  it("creates a cryptographically random UUID", () => {
    expect(createSubmissionId()).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i);
  });
});

describe("dispatchSlashCommand", () => {
  it("uses command.dispatch with exact name, argument and runtime session", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params: Record<string, unknown> }> = [];
    const gateway: GatewayRpcSender = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown>) {
        calls.push({ method, params });
        return { type: "prefill", message: "recovered prompt" } as T;
      }
    };
    await expect(dispatchSlashCommand(gateway, "runtime-1", "/undo 2")).resolves.toEqual({
      type: "prefill", message: "recovered prompt"
    });
    expect(calls).toEqual([{
      method: mobileGatewayMethods.COMMAND_DISPATCH,
      params: { name: "undo", arg: "2", session_id: "runtime-1" }
    }]);
  });

  it("rejects missing session or command name before sending", async () => {
    const gateway: GatewayRpcSender = { async sendRpc<T>() { return {} as T; } };
    expect(() => dispatchSlashCommand(gateway, "", "/undo")).toThrow("runtime session ID");
    expect(() => dispatchSlashCommand(gateway, "runtime-1", "/")).toThrow("command name");
  });
});

describe("createSessionBranch", () => {
  it("prefers session.branch_whole and preserves both runtime and stored IDs", async () => {
    const calls: Array<{ method: MobileGatewayMethod; params: Record<string, unknown> }> = [];
    const gateway: GatewayRpcSender = {
      async sendRpc<T>(method: MobileGatewayMethod, params: Record<string, unknown>) {
        calls.push({ method, params });
        return { session_id: "runtime-branch", stored_session_id: "stored-branch", title: "Branch title" } as T;
      }
    };
    await expect(createSessionBranch(gateway, "runtime-parent", "Branch title")).resolves.toEqual({
      session_id: "runtime-branch", stored_session_id: "stored-branch", title: "Branch title"
    });
    expect(calls).toEqual([{
      method: mobileGatewayMethods.SESSION_BRANCH_WHOLE,
      params: { session_id: "runtime-parent", name: "Branch title" }
    }]);
  });

  it("falls back to session.branch only for JSON-RPC method-not-found", async () => {
    const calls: MobileGatewayMethod[] = [];
    const gateway: GatewayRpcSender = {
      async sendRpc<T>(method: MobileGatewayMethod) {
        calls.push(method);
        if (method === mobileGatewayMethods.SESSION_BRANCH_WHOLE) throw { code: -32601 };
        return { session_id: "runtime-legacy" } as T;
      }
    };
    await expect(createSessionBranch(gateway, "runtime-parent")).resolves.toEqual({
      session_id: "runtime-legacy", stored_session_id: "runtime-legacy"
    });
    expect(calls).toEqual([mobileGatewayMethods.SESSION_BRANCH_WHOLE, mobileGatewayMethods.SESSION_BRANCH]);
  });

  it("does not hide unrelated errors or accept a response without a runtime ID", async () => {
    const failing: GatewayRpcSender = { async sendRpc<T>() { throw { code: 4001 }; } };
    await expect(createSessionBranch(failing, "runtime-parent")).rejects.toMatchObject({ code: 4001 });
    const invalid: GatewayRpcSender = { async sendRpc<T>() { return {} as T; } };
    await expect(createSessionBranch(invalid, "runtime-parent")).rejects.toThrow("runtime session ID");
  });
});


describe("switchSessionModel", () => {
  it("uses config.set with the model key, original spec and runtime session", async () => {
    const response = { key: "model", value: "claude-sonnet" };
    const { gateway, sendRpc } = gatewayReturning(response);
    await expect(switchSessionModel(gateway, "runtime-model-1", "claude-sonnet --provider anthropic --session"))
      .resolves.toBe(response);
    expect(sendRpc).toHaveBeenCalledOnce();
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.CONFIG_SET, {
      key: "model", value: "claude-sonnet --provider anthropic --session", session_id: "runtime-model-1"
    });
  });

  it("adds expensive-model confirmation only after explicit confirmation", async () => {
    const { gateway, sendRpc } = gatewayReturning({ key: "model", value: "opus" });
    await switchSessionModel(gateway, "runtime-model-2", "opus --provider anthropic --session", true);
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.CONFIG_SET, {
      key: "model", value: "opus --provider anthropic --session", session_id: "runtime-model-2", confirm_expensive_model: true
    });
  });

  it("rejects missing sessions, blank specs and malformed responses", async () => {
    const { gateway, sendRpc } = gatewayReturning({});
    await expect(switchSessionModel(gateway, "", "gpt-4o")).rejects.toThrow("runtime session ID");
    await expect(switchSessionModel(gateway, "runtime-1", "  ")).rejects.toThrow("model specification");
    expect(sendRpc).not.toHaveBeenCalled();
    const invalid: GatewayRpcSender = { async sendRpc<T>() { return { key: "reasoning" } as T; } };
    await expect(switchSessionModel(invalid, "runtime-1", "gpt-4o")).rejects.toThrow("different key");
  });
});


describe("submitSideQuestion", () => {
  it("uses prompt.btw with trimmed text and runtime session without prompt.submit", async () => {
    const response = { task_id: "btw-task-1" };
    const { gateway, sendRpc } = gatewayReturning(response);
    await expect(submitSideQuestion(gateway, "runtime-side-1", "  explain this detail  ")).resolves.toBe(response);
    expect(sendRpc).toHaveBeenCalledOnce();
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.PROMPT_BTW, {
      session_id: "runtime-side-1", text: "explain this detail"
    });
  });

  it("rejects missing session, blank question and malformed task IDs", async () => {
    const { gateway, sendRpc } = gatewayReturning({ task_id: 12 });
    await expect(submitSideQuestion(gateway, "", "question")).rejects.toThrow("runtime session ID");
    await expect(submitSideQuestion(gateway, "runtime-1", "  ")).rejects.toThrow("side question");
    expect(sendRpc).not.toHaveBeenCalled();
    await expect(submitSideQuestion(gateway, "runtime-1", "question")).rejects.toThrow("task ID");
  });
});


describe("compressSessionContext", () => {
  it("uses session.compress with the runtime ID, optional focus topic and five-minute timeout", async () => {
    const response = { status: "compressed", target_session_id: "session-tip", summary: { headline: "Context compressed" } };
    const { gateway, sendRpc } = gatewayReturning(response);
    await expect(compressSessionContext(gateway, "runtime-compress-1", "focus on API decisions")).resolves.toBe(response);
    expect(sendRpc).toHaveBeenCalledOnce();
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.SESSION_COMPRESS, {
      session_id: "runtime-compress-1", focus_topic: "focus on API decisions"
    }, 300_000);
  });

  it("omits blank focus topics and rejects missing sessions or malformed responses", async () => {
    const { gateway, sendRpc } = gatewayReturning({ status: "noop" });
    await expect(compressSessionContext(gateway, "runtime-compress-2", "  ")).resolves.toMatchObject({ status: "noop" });
    expect(sendRpc).toHaveBeenCalledWith(mobileGatewayMethods.SESSION_COMPRESS, { session_id: "runtime-compress-2" }, 300_000);
    await expect(compressSessionContext(gateway, "", "focus")).rejects.toThrow("runtime session ID");
    const invalid: GatewayRpcSender = { async sendRpc<T>() { return null as T; } };
    await expect(compressSessionContext(invalid, "runtime-1")).rejects.toThrow("Invalid session.compress response");
  });
});
