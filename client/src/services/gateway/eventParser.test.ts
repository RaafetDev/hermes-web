import { describe, expect, it } from "vitest";
import { parseGatewayEvent, parseGatewayServerRequest, segmentStampOf } from "./eventParser";

describe("upstream gateway event parser", () => {
  it("prefers envelope session_id and preserves sequence and message segment identity", () => {
    const event = parseGatewayEvent({
      type: "message.delta",
      session_id: "runtime-session",
      seq: 42,
      payload: {
        session_id: "payload-session",
        text: "hello",
        turn_id: "turn-1",
        segment: 2,
        offset: 5
      }
    });

    expect(event).toMatchObject({
      type: "message.delta",
      sessionId: "runtime-session",
      seq: 42,
      token: "hello",
      turnId: "turn-1",
      stamp: { turnId: "turn-1", segment: 2, offset: 5 }
    });
  });

  it("falls back to payload session_id when the envelope has none", () => {
    expect(parseGatewayEvent({
      type: "message.token",
      payload: { session_id: "session-from-payload", text: "token" }
    })).toMatchObject({ sessionId: "session-from-payload", token: "token", stamp: null });
  });

  it("reads the replay epoch advertised by gateway.ready", () => {
    expect(parseGatewayEvent({
      type: "gateway.ready",
      payload: { replay_epoch: "gateway-epoch-2" }
    })).toMatchObject({ type: "gateway.ready", epoch: "gateway-epoch-2" });
    expect(parseGatewayEvent({
      type: "gateway.ready",
      payload: { replay_epoch: "", epoch: "legacy-epoch" }
    })).toMatchObject({ epoch: "legacy-epoch" });
  });

  it("parses message.interim as a segment seal without an offset", () => {
    expect(parseGatewayEvent({
      type: "message.interim",
      session_id: "s1",
      payload: { turn_id: "t1", segment: 0, text: "thinking aloud", already_streamed: true }
    })).toMatchObject({
      type: "message.interim",
      sessionId: "s1",
      text: "thinking aloud",
      alreadyStreamed: true,
      stamp: { turnId: "t1", segment: 0, offset: null }
    });
  });

  it("parses thinking and reasoning token streams", () => {
    expect(parseGatewayEvent({ type: "thinking.delta", payload: { text: "think" } }))
      .toMatchObject({ type: "thinking.delta", token: "think" });
    expect(parseGatewayEvent({ type: "reasoning.delta", payload: { text: "reason" } }))
      .toMatchObject({ type: "reasoning.delta", token: "reason" });
    expect(parseGatewayEvent({ type: "reasoning.available", payload: { text: "full trace" } }))
      .toMatchObject({ type: "reasoning.available", text: "full trace" });
  });

  it("keeps authoritative completion metadata", () => {
    expect(parseGatewayEvent({
      type: "message.complete",
      payload: {
        text: "final",
        turn_id: "turn-final",
        reasoning: "trace",
        completion_id: "completion-1",
        paused: true,
        admission_id: "admission-1"
      }
    })).toMatchObject({
      text: "final",
      turnId: "turn-final",
      reasoning: "trace",
      completionId: "completion-1",
      paused: true,
      admissionId: "admission-1"
    });
  });

  it("normalizes tool progress and risk metadata without discarding the raw payload", () => {
    const progress = parseGatewayEvent({
      type: "tool.progress",
      payload: { tool_id: "tool-1", name: "shell", preview: "running" }
    });
    expect(progress).toMatchObject({ toolId: "tool-1", name: "shell", preview: "running" });

    const risk = parseGatewayEvent({
      type: "tool.output_risk",
      payload: { tool_id: "tool-2", name: "read_file", risk: "HIGH", redacted: true, findings: ["secret", 2] }
    });
    expect(risk).toMatchObject({
      toolId: "tool-2", name: "read_file", risk: "high", redacted: true, findings: ["secret"]
    });
    expect(risk?.raw.payload).toEqual({
      tool_id: "tool-2", name: "read_file", risk: "HIGH", redacted: true, findings: ["secret", 2]
    });
  });

  it("extracts the stored and runtime identities from session.title and session.reclaimed", () => {
    expect(parseGatewayEvent({
      type: "session.title",
      session_id: "runtime",
      payload: { session_id: "stored", title: "  New title  " }
    })).toMatchObject({ sessionId: "runtime", storedSessionId: "stored", title: "New title" });

    expect(parseGatewayEvent({
      type: "session.reclaimed",
      payload: { session_id: "runtime", stored_session_id: "stored", reason: "idle" }
    })).toMatchObject({ runtimeSessionId: "runtime", storedSessionId: "stored", reason: "idle" });

    expect(parseGatewayEvent({
      type: "session.updated",
      payload: { session_id: "stored", updated_fields: ["title"] }
    })).toMatchObject({ type: "session.updated", payload: { session_id: "stored" } });
  });

  it("parses the side-question completion event without treating it as a chat transcript message", () => {
    expect(parseGatewayEvent({
      type: "btw.complete", session_id: "runtime-side",
      payload: { task_id: "btw-1", question: "What is this?", text: "  A concise answer.  " }
    })).toMatchObject({
      type: "btw.complete", sessionId: "runtime-side", taskId: "btw-1",
      question: "What is this?", text: "A concise answer."
    });
  });

  it("parses session.info mappings and stored identity on message completion", () => {
    expect(parseGatewayEvent({
      type: "session.info",
      session_id: "runtime-1",
      payload: { data: { session_id: "runtime-1", stored_session_id: "stored-1", running: true } }
    })).toMatchObject({
      type: "session.info",
      sessionId: "runtime-1",
      data: { session_id: "runtime-1", stored_session_id: "stored-1", running: true }
    });
    expect(parseGatewayEvent({
      type: "message.complete",
      session_id: "runtime-1",
      payload: { stored_session_id: "stored-1", turn_id: "turn-1", text: "done" }
    })).toMatchObject({ type: "message.complete", storedSessionId: "stored-1", turnId: "turn-1" });
  });

  it("parses prompt suggestions with their source turn identity and trims empty text", () => {
    expect(parseGatewayEvent({
      type: "prompt.suggestion",
      session_id: "runtime-chat",
      payload: { text: "  Run the tests  ", turn_id: "turn-7" }
    })).toMatchObject({
      type: "prompt.suggestion",
      sessionId: "runtime-chat",
      text: "Run the tests",
      turnId: "turn-7"
    });
    expect(parseGatewayEvent({
      type: "prompt.suggestion",
      payload: { text: "  ", turn_id: "turn-7" }
    })).toMatchObject({ type: "prompt.suggestion", text: "", turnId: "turn-7" });
  });

  it("parses source-defined approval choices and validates sandbox targets", () => {
    expect(parseGatewayEvent({
      type: "approval.request", session_id: "runtime-approval",
      payload: { request_id: "approval-1", command: "rm -rf /tmp/cache", description: "Delete cache", allow_session: true, allow_permanent: false }
    })).toMatchObject({
      type: "approval.request", requestId: "approval-1", command: "rm -rf /tmp/cache",
      description: "Delete cache", choices: ["once", "session", "deny"], allowPermanent: false, approvalKind: "command"
    });
    expect(parseGatewayEvent({
      type: "approval.request", session_id: "runtime-approval",
      payload: { prompt_id: "sandbox-1", kind: "network", host: "api.example.test", choices: ["once", "deny"], risk: "Outbound access" }
    })).toMatchObject({ requestId: "sandbox-1", approvalKind: "network", host: "api.example.test", choices: ["once", "deny"], approvalRisk: "Outbound access" });
    expect(parseGatewayEvent({ type: "approval.request", payload: { kind: "access" } })).toBeNull();
    expect(parseGatewayEvent({ type: "approval.request", payload: { kind: "unknown" } })).toBeNull();
  });

  it("parses credential-vault request and expiry events without losing request identity", () => {
    expect(parseGatewayEvent({
      type: "vault.unlock.request", session_id: "runtime-vault",
      payload: { request_id: "unlock-1", backend: "1password", display_name: "1Password", server_request_id: "rpc-1" }
    })).toMatchObject({
      type: "vault.unlock.request", sessionId: "runtime-vault", requestId: "unlock-1",
      backend: "1password", displayName: "1Password", serverRequestId: "rpc-1"
    });
    expect(parseGatewayEvent({
      type: "vault.save_login.request", session_id: "runtime-vault",
      payload: { request_id: "save-1", origin: "https://example.test", site: "Example" }
    })).toMatchObject({ requestId: "save-1", origin: "https://example.test", site: "Example" });
    expect(parseGatewayEvent({
      type: "vault.code.request", session_id: "runtime-vault",
      payload: { request_id: "code-1", site: "Example", hint: "Enter the six-digit code" }
    })).toMatchObject({ requestId: "code-1", site: "Example", hint: "Enter the six-digit code" });
    expect(parseGatewayEvent({
      type: "vault.code.expire", session_id: "runtime-vault", payload: { request_id: "code-1" }
    })).toMatchObject({ type: "vault.code.expire", requestId: "code-1" });
  });

  it("retains gateway backend error payloads for the chat error surface", () => {
    expect(parseGatewayEvent({
      type: "error",
      payload: { message: "Backend unavailable", error: "gateway unavailable" }
    })).toMatchObject({
      type: "error",
      sessionId: null,
      payload: { message: "Backend unavailable", error: "gateway unavailable" }
    });
    expect(parseGatewayEvent({
      type: "error",
      session_id: "runtime-1",
      payload: { message: "Session-scoped failure" }
    })).toMatchObject({ type: "error", sessionId: "runtime-1" });
  });

  it("retains unknown event types and their payload for future feature reducers", () => {
    const raw = { type: "future.feature.event", session_id: "s1", payload: { value: 1 } };
    expect(parseGatewayEvent(raw)).toMatchObject({
      type: "future.feature.event", sessionId: "s1", payload: { value: 1 }, raw
    });
  });

  it("rejects malformed envelopes and validates segment stamps", () => {
    expect(parseGatewayEvent(null)).toBeNull();
    expect(parseGatewayEvent({ type: "" })).toBeNull();
    expect(segmentStampOf("", 0, 0)).toBeNull();
    expect(segmentStampOf("t1", -1, 0)).toBeNull();
    expect(segmentStampOf("t1", 0, -1)).toEqual({ turnId: "t1", segment: 0, offset: null });
  });
  it("parses legacy single clarification fields and request identity", () => {
    expect(parseGatewayEvent({
      type: "clarify.request",
      session_id: "runtime-clarify",
      payload: { text: "Select an environment?", options: ["staging", "production"], request_id: "clarify-1" }
    })).toMatchObject({
      type: "clarify.request",
      sessionId: "runtime-clarify",
      clarifyId: "clarify-1",
      question: "Select an environment?",
      choices: ["staging", "production"],
      questionId: null,
      multiSelect: false,
      questions: []
    });
  });

  it("parses canonical owner single prompts with execution generation", () => {
    expect(parseGatewayEvent({
      type: "clarify.request",
      session_id: "s1",
      payload: {
        prompt_id: "prompt-9",
        execution_generation: 5,
        question: "Fix now?",
        choices: ["Yes", "No"],
        multi_select: false
      }
    })).toMatchObject({
      clarifyId: "prompt-9",
      executionGeneration: 5,
      question: "Fix now?",
      choices: ["Yes", "No"]
    });
  });

  it("parses batch questions, multi-select flags and locked answers", () => {
    expect(parseGatewayEvent({
      type: "clarify.request",
      session_id: "s1",
      payload: {
        request_id: "batch-1",
        questions: [
          { qid: "q0", question: "Pick languages:", choices: ["Python", "Go"], multi_select: true },
          { qid: "q1", question: "Any comments?", choices: [], multi_select: false }
        ],
        locked_answers: { q0: "Python" }
      }
    })).toMatchObject({
      clarifyId: "batch-1",
      question: "1. Pick languages:\n\n2. Any comments?",
      questions: [
        { qid: "q0", question: "Pick languages:", choices: ["Python", "Go"], multiSelect: true },
        { qid: "q1", question: "Any comments?", choices: [], multiSelect: false }
      ],
      lockedAnswers: { q0: "Python" }
    });
  });

  it("parses clarify expiry and settled lifecycle events", () => {
    expect(parseGatewayEvent({
      type: "clarify.expire", session_id: "s1", payload: { request_id: "clarify-2" }
    })).toMatchObject({ type: "clarify.expire", clarifyId: "clarify-2", settled: false });
    expect(parseGatewayEvent({
      type: "clarify.settled", session_id: "s1", payload: { prompt_id: "prompt-9" }
    })).toMatchObject({ type: "clarify.settled", clarifyId: "prompt-9", settled: true });
  });

  it("parses cancellation of an outstanding clarify server request", () => {
    expect(parseGatewayEvent({
      type: "request.cancel",
      session_id: "s1",
      payload: { id: "server-request-1", method: "clarify", reason: "expired" }
    })).toMatchObject({
      type: "request.cancel",
      requestId: "server-request-1",
      requestMethod: "clarify",
      reason: "expired"
    });
  });

  it("retains the JSON-RPC server request id for modern clarify prompts", () => {
    expect(parseGatewayEvent({
      type: "clarify.request",
      session_id: "s1",
      server_request_id: "srq-clarify-1",
      payload: { prompt_id: "prompt-1", question: "Continue?", choices: ["Yes", "No"] }
    })).toMatchObject({
      sessionId: "s1",
      clarifyId: "prompt-1",
      serverRequestId: "srq-clarify-1",
      question: "Continue?"
    });
  });

});

describe("gateway JSON-RPC server request parsing", () => {
  it("maps approval requests and retains the exact server request id", () => {
    expect(parseGatewayServerRequest("rpc-approval-1", "approval", {
      session_id: "session-1",
      request_id: "approval-legacy-1",
      kind: "command",
      command: "npm test",
      choices: ["once", "deny"]
    })).toMatchObject({
      type: "approval.request",
      sessionId: "session-1",
      requestId: "approval-legacy-1",
      serverRequestId: "rpc-approval-1",
      command: "npm test",
      choices: ["once", "deny"]
    });
  });

  it("maps each supported vault server request to its notification event shape", () => {
    expect(parseGatewayServerRequest("rpc-unlock", "vault.unlock_prompt", {
      session_id: "session-1", backend: "bitwarden", display_name: "Work Vault"
    })).toMatchObject({
      type: "vault.unlock.request",
      sessionId: "session-1",
      serverRequestId: "rpc-unlock",
      backend: "bitwarden",
      displayName: "Work Vault"
    });
    expect(parseGatewayServerRequest("rpc-save", "vault.save_login", {
      session_id: "session-1", origin: "https://example.com", site: "Example"
    })).toMatchObject({
      type: "vault.save_login.request",
      serverRequestId: "rpc-save",
      origin: "https://example.com",
      site: "Example"
    });
    expect(parseGatewayServerRequest("rpc-code", "vault.code", {
      session_id: "session-1", site: "Example", hint: "Authenticator"
    })).toMatchObject({
      type: "vault.code.request",
      serverRequestId: "rpc-code",
      site: "Example",
      hint: "Authenticator"
    });
  });

  it("preserves modern clarify request handling and ignores unsupported server methods", () => {
    expect(parseGatewayServerRequest("rpc-clarify", "clarify", {
      session_id: "session-1", question: "Continue?", choices: ["Yes", "No"]
    })).toMatchObject({
      type: "clarify.request",
      serverRequestId: "rpc-clarify",
      question: "Continue?"
    });
    expect(parseGatewayServerRequest("rpc-unknown", "unknown.method", {})).toBeNull();
    expect(parseGatewayServerRequest("", "approval", {})).toBeNull();
  });
});

describe("sudo and secret prompt parsing", () => {
  it("parses legacy sudo and secret notifications with request identity", () => {
    expect(parseGatewayEvent({
      type: "sudo.request", session_id: "session-1",
      payload: { request_id: "sudo-1" }
    })).toMatchObject({ type: "sudo.request", requestId: "sudo-1", sessionId: "session-1" });
    expect(parseGatewayEvent({
      type: "secret.request", session_id: "session-1",
      payload: { request_id: "secret-1", env_var: "OPENAI_API_KEY", prompt: "Enter the API key" }
    })).toMatchObject({
      type: "secret.request",
      requestId: "secret-1",
      envVar: "OPENAI_API_KEY",
      prompt: "Enter the API key"
    });
    expect(parseGatewayEvent({
      type: "sudo.expire", session_id: "session-1", payload: { request_id: "sudo-1" }
    })).toMatchObject({ type: "sudo.expire", requestId: "sudo-1" });
    expect(parseGatewayEvent({
      type: "secret.expire", session_id: "session-1", payload: { request_id: "secret-1" }
    })).toMatchObject({ type: "secret.expire", requestId: "secret-1" });
  });

  it("maps modern sudo and secret server requests to same-id prompt events", () => {
    expect(parseGatewayServerRequest("rpc-sudo", "sudo", {
      session_id: "session-1", request_id: "sudo-legacy"
    })).toMatchObject({
      type: "sudo.request", requestId: "sudo-legacy", serverRequestId: "rpc-sudo"
    });
    expect(parseGatewayServerRequest("rpc-secret", "secret", {
      session_id: "session-1", env_var: "SERVICE_TOKEN", prompt: "Provide service token"
    })).toMatchObject({
      type: "secret.request", serverRequestId: "rpc-secret",
      envVar: "SERVICE_TOKEN", prompt: "Provide service token"
    });
  });
});
