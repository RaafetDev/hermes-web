import type { LiveAuthFallback, VoiceLiveHistoryMessage } from "@hermes-web/shared/types";

export type LiveSpeaker = "user" | "assistant";
export type VoiceLivePhase = "idle" | "connecting" | "listening" | "thinking" | "speaking" | "error";
export type VoiceLiveDelegationAction = "aside" | "ask" | "cancel" | "steer";

export interface LiveTranscriptFragment {
  speaker: LiveSpeaker;
  text: string;
  startMs: number;
  endMs: number;
  utterance?: number | null;
  item?: string | null;
  relayed?: boolean;
}

export interface VoiceLiveDelegationOptions {
  request?: string | null;
  action?: VoiceLiveDelegationAction | null;
  utterance?: number | null;
}

export interface VoiceLiveHandlers {
  onDelegation(delegationId: string, context: readonly LiveTranscriptFragment[], options?: VoiceLiveDelegationOptions | null): void | Promise<void>;
  onError(message: string, fatal: boolean): void;
  onClosed(reason: string, usageSeconds?: number | null): void;
  onTranscript?(fragment: LiveTranscriptFragment): void;
  onUserHearing?(text: string): void;
  onTranscriptCut?(item: string, heard: string): void;
  onSpeakingChange?(speaking: boolean): void;
  onUserSpeaking?(speaking: boolean): void;
  onMicLevel?(level: number): void;
  onAssistantLevel?(level: number): void;
  onAuthFallback?(fallback: LiveAuthFallback): void;
}

export interface VoiceLiveTransport {
  readonly connected: boolean;
  readonly sessionId: string | null;
  readonly activeDelegationId: string | null;
  start(history: readonly VoiceLiveHistoryMessage[]): Promise<void>;
  think(delegationId: string | null, content: string): void;
  speak(delegationId: string | null, content: string): void;
  progress(delegationId: string | null, note: string | null): void;
  wrapUp(delegationId: string | null, fullAnswer: string, remainingItems: number): void;
  instruct(content: string): void;
  setMuted(muted: boolean): void;
  dropQueuedSpeech(): void;
  contextWindow(): LiveTranscriptFragment[];
  userWordsSettled(): boolean;
  close(): void;
}

export const VOICE_LIVE_COMMENTARY_LIMIT = 1_400;

export function voiceLiveGreetingInstruction(greeting: string): string {
  return `The call just connected. Greet the user now with one short line in your own words, like "${greeting}", then listen.`;
}

export function voiceLiveProgressInstruction(note: string | null): string {
  return `The user's task is still running; it is not finished. Latest status: ${note ?? "none yet"} Tell the user in one short first-person sentence what you are doing now, from that status only. Never say any part is done, added or ready, do not guess the result and do not call a tool.`;
}

export function voiceLiveWrapUpLine(remainingItems: number): string {
  const more = remainingItems > 0
    ? remainingItems === 1 ? "There is one more item" : `There are ${remainingItems} more items`
    : "There's more";
  return `${more}; the full answer is in the chat.`;
}

export function voiceLiveContextWindow(
  transcript: readonly LiveTranscriptFragment[],
  windowMs = 5 * 60_000,
  maxChars = 6_000
): LiveTranscriptFragment[] {
  const last = transcript.at(-1);
  if (!last) return [];
  const floor = last.endMs - windowMs;
  const kept: LiveTranscriptFragment[] = [];
  let chars = 0;
  for (let index = transcript.length - 1; index >= 0; index--) {
    const fragment = transcript[index]!;
    if (fragment.endMs < floor || chars + fragment.text.length > maxChars) break;
    chars += fragment.text.length;
    kept.unshift(fragment);
  }
  return kept;
}
