export const VOICE_HOLD_ARM_MS = 600;
export const VOICE_HOLD_LOCK_DISTANCE_PX = 72;
export const VOICE_HOLD_CANCEL_DISTANCE_PX = 110;

export type VoiceHoldMove = "none" | "lock" | "cancel";

export function classifyVoiceHoldMove(deltaX: number, deltaY: number, locked = false): VoiceHoldMove {
  if (locked) return "none";
  if (deltaY <= -VOICE_HOLD_LOCK_DISTANCE_PX) return "lock";
  if (deltaX <= -VOICE_HOLD_CANCEL_DISTANCE_PX) return "cancel";
  return "none";
}

export function voiceHoldCancelProgress(deltaX: number): number {
  return Math.max(0, Math.min(1, 1 + deltaX / VOICE_HOLD_CANCEL_DISTANCE_PX));
}
