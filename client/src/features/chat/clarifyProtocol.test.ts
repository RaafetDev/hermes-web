import { describe, expect, it } from "vitest";
import {
  buildLegacyClarifyBatchResponses,
  canonicalClarifyRespondParams,
  combineClarifyAnswer,
  legacyClarifyRespondParams,
  type ClarifyPromptState
} from "./clarifyProtocol";

const prompt: ClarifyPromptState = {
  sessionId: "runtime-1",
  clarifyId: "prompt-1",
  question: "Continue?",
  choices: ["Yes", "No"],
  questionId: "q0",
  multiSelect: false,
  questions: [],
  serverRequestId: null,
  executionGeneration: 7,
  lockedAnswers: {}
};

describe("clarify response protocol", () => {
  it("combines selected options and custom text without empty separators", () => {
    expect(combineClarifyAnswer(["Python", "Go"], "Rust too")).toBe("Python, Go, Rust too");
    expect(combineClarifyAnswer(["Yes"], "  ")).toBe("Yes");
    expect(combineClarifyAnswer([], " free text ")).toBe("free text");
  });

  it("does not resend questions already locked by the server", () => {
    const questions = [
      { qid: "q0", question: "First?", choices: [], multiSelect: false },
      { qid: "q1", question: "Second?", choices: [], multiSelect: false }
    ];
    expect(buildLegacyClarifyBatchResponses(questions, { q0: "ignored", q1: " answer " }, { q0: "accepted" }))
      .toEqual([["q1", "answer"]]);
  });

  it("uses the exact canonical single-prompt parameter set", () => {
    expect(canonicalClarifyRespondParams("fallback", prompt, "yes")).toEqual({
      session_id: "runtime-1",
      execution_generation: 7,
      prompt_id: "prompt-1",
      answer: "yes"
    });
    expect(canonicalClarifyRespondParams("fallback", { ...prompt, executionGeneration: null }, "yes")).toBeNull();
  });

  it("preserves legacy aliases and only sends an explicit question id", () => {
    expect(legacyClarifyRespondParams("runtime-1", prompt, "yes", "q0")).toEqual({
      session_id: "runtime-1", response: "yes", answer: "yes",
      clarify_id: "prompt-1", request_id: "prompt-1", question_id: "q0"
    });
    expect(legacyClarifyRespondParams("runtime-1", { ...prompt, clarifyId: null }, "yes")).toEqual({
      session_id: "runtime-1", response: "yes", answer: "yes"
    });
  });
});
