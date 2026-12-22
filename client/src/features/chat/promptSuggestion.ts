export interface PromptSuggestionAcceptanceInput {
  currentSessionId: string | null;
  eventSessionId: string | null;
  eventTurnId: string | null;
  lastCompletedTurnId: string | null;
  mainTurnBusy: boolean;
  text: string | null;
}

/** Accept only a non-empty suggestion for the most recently completed turn in the active session. */
export function shouldAcceptPromptSuggestion(input: PromptSuggestionAcceptanceInput): boolean {
  const sessionMatches = input.currentSessionId !== null &&
    (input.eventSessionId === null || input.eventSessionId === input.currentSessionId);
  return sessionMatches &&
    !input.mainTurnBusy &&
    input.lastCompletedTurnId !== null &&
    input.eventTurnId === input.lastCompletedTurnId &&
    typeof input.text === "string" &&
    input.text.trim().length > 0;
}

export interface PromptSuggestionVisibilityInput {
  text: string | null;
  draft: string;
  isAgentTyping: boolean;
  isRecordingVoice: boolean;
  isTranscribingVoiceNote: boolean;
  isDictating: boolean;
  isConnected: boolean;
  isSessionReady: boolean;
}

/** Mirrors the Android composer visibility gate; a suggestion is a draft aid, never an auto-send. */
export function shouldShowPromptSuggestion(input: PromptSuggestionVisibilityInput): boolean {
  return typeof input.text === "string" &&
    input.text.trim().length > 0 &&
    input.draft.trim().length === 0 &&
    !input.isAgentTyping &&
    !input.isRecordingVoice &&
    !input.isTranscribingVoiceNote &&
    !input.isDictating &&
    input.isConnected &&
    input.isSessionReady;
}
