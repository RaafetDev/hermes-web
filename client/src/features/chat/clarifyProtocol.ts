import type { ParsedClarifyQuestion } from "../../services/gateway/eventParser.js";

export interface ClarifyPromptState {
  sessionId: string | null;
  clarifyId: string | null;
  question: string;
  choices: string[];
  questionId: string | null;
  multiSelect: boolean;
  questions: ParsedClarifyQuestion[];
  serverRequestId: string | null;
  executionGeneration: number | null;
  lockedAnswers: Record<string, string>;
}

export function combineClarifyAnswer(selected: readonly string[], custom: string): string {
  const extra = custom.trim();
  return selected.length > 0 && extra
    ? [...selected, extra].join(", ")
    : selected.length > 0
      ? selected.join(", ")
      : extra;
}

/** Android's legacy batch path never resubmits answers already locked by the gateway. */
export function buildLegacyClarifyBatchResponses(
  questions: readonly ParsedClarifyQuestion[],
  answers: Readonly<Record<string, string>>,
  lockedAnswers: Readonly<Record<string, string>>
): Array<[string, string]> {
  return questions
    .filter(question => !(question.qid in lockedAnswers))
    .map(question => [question.qid, answers[question.qid]?.trim() ?? ""]);
}

/** Canonical single-owner prompts accept exactly these four wire keys. */
export function canonicalClarifyRespondParams(
  fallbackSessionId: string,
  prompt: ClarifyPromptState,
  answer: string
): Record<string, unknown> | null {
  if (prompt.executionGeneration == null || !prompt.clarifyId) return null;
  return {
    session_id: prompt.sessionId || fallbackSessionId,
    execution_generation: prompt.executionGeneration,
    prompt_id: prompt.clarifyId,
    answer
  };
}

export function legacyClarifyRespondParams(
  sessionId: string,
  prompt: ClarifyPromptState,
  answer: string,
  questionId?: string | null
): Record<string, unknown> {
  return {
    session_id: sessionId,
    response: answer,
    answer,
    ...(prompt.clarifyId ? { clarify_id: prompt.clarifyId, request_id: prompt.clarifyId } : {}),
    ...(questionId ? { question_id: questionId } : {})
  };
}
