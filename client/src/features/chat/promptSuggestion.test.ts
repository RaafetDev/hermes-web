import { describe, expect, it } from "vitest";
import { shouldAcceptPromptSuggestion, shouldShowPromptSuggestion } from "./promptSuggestion";

const acceptance = {
  currentSessionId: "runtime-1",
  eventSessionId: "runtime-1",
  eventTurnId: "turn-7",
  lastCompletedTurnId: "turn-7",
  mainTurnBusy: false,
  text: "Run the tests"
};

describe("prompt suggestion acceptance", () => {
  it("accepts only a non-empty suggestion for the latest completed turn in the current session", () => {
    expect(shouldAcceptPromptSuggestion(acceptance)).toBe(true);
    expect(shouldAcceptPromptSuggestion({ ...acceptance, eventTurnId: "turn-6" })).toBe(false);
    expect(shouldAcceptPromptSuggestion({ ...acceptance, eventSessionId: "other-session" })).toBe(false);
    expect(shouldAcceptPromptSuggestion({ ...acceptance, mainTurnBusy: true })).toBe(false);
    expect(shouldAcceptPromptSuggestion({ ...acceptance, text: "  " })).toBe(false);
    expect(shouldAcceptPromptSuggestion({ ...acceptance, lastCompletedTurnId: null })).toBe(false);
  });

  it("accepts legacy sessionless events only when a current session exists", () => {
    expect(shouldAcceptPromptSuggestion({ ...acceptance, eventSessionId: null })).toBe(true);
    expect(shouldAcceptPromptSuggestion({ ...acceptance, currentSessionId: null, eventSessionId: null })).toBe(false);
  });
});

describe("prompt suggestion composer visibility", () => {
  const visible = {
    text: "Run the tests",
    draft: "",
    isAgentTyping: false,
    isRecordingVoice: false,
    isTranscribingVoiceNote: false,
    isDictating: false,
    isConnected: true,
    isSessionReady: true
  };

  it("shows an idle suggestion without filling or sending the composer", () => {
    expect(shouldShowPromptSuggestion(visible)).toBe(true);
  });

  it("hides suggestions while the user has a draft, the agent is busy, media is active or session is unavailable", () => {
    expect(shouldShowPromptSuggestion({ ...visible, draft: "My text" })).toBe(false);
    expect(shouldShowPromptSuggestion({ ...visible, isAgentTyping: true })).toBe(false);
    expect(shouldShowPromptSuggestion({ ...visible, isRecordingVoice: true })).toBe(false);
    expect(shouldShowPromptSuggestion({ ...visible, isTranscribingVoiceNote: true })).toBe(false);
    expect(shouldShowPromptSuggestion({ ...visible, isDictating: true })).toBe(false);
    expect(shouldShowPromptSuggestion({ ...visible, isConnected: false })).toBe(false);
    expect(shouldShowPromptSuggestion({ ...visible, isSessionReady: false })).toBe(false);
  });
});
