import type { MessagingEnvVarField, MessagingPlatformUpdateResponse } from "@hermes-web/shared/types";

const SLACK_MEMBER_ID_RE = /^[UW][A-Z0-9]{2,}$/;
const SLACK_TOKEN_PREFIXES: Record<string, string> = {
  SLACK_BOT_TOKEN: "xoxb-",
  SLACK_APP_TOKEN: "xapp-"
};
export function validateMessagingEnvField(field: MessagingEnvVarField, value: string): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  const expectedPrefix = SLACK_TOKEN_PREFIXES[field.key];
  if (expectedPrefix && !trimmed.startsWith(expectedPrefix)) return `${field.prompt || field.key} must start with ${expectedPrefix}`;
  if (field.key === "SLACK_ALLOWED_USERS") {
    const invalid = trimmed.split(",").map(item => item.trim()).filter(Boolean).find(item => item !== "*" && !SLACK_MEMBER_ID_RE.test(item));
    if (invalid) return `${invalid} does not look like a Slack member ID. Use IDs like U01ABC2DEF3.`;
  }
  return null;
}
export function messagingAppliedLive(result: MessagingPlatformUpdateResponse): boolean {
  return result.live?.applied ?? result.hot_served ?? false;
}
export function messagingNeedsCredentials(result: MessagingPlatformUpdateResponse): boolean {
  return result.live?.state === "not_configured";
}
export function messagingOptimisticState(enabled: boolean, configured: boolean, result: MessagingPlatformUpdateResponse): string {
  if (!enabled) return "disabled";
  if (!configured || messagingNeedsCredentials(result)) return "not_configured";
  return messagingAppliedLive(result) ? "connecting" : "pending_restart";
}
export function messagingRestartPending(pending: Set<string>, id: string, result: MessagingPlatformUpdateResponse): Set<string> {
  const next = new Set(pending);
  if (messagingAppliedLive(result)) next.delete(id); else next.add(id);
  return next;
}
export function messagingRestartReason(result: MessagingPlatformUpdateResponse, fallback: string): string {
  const detail = result.live?.applied === false ? result.live.detail : null;
  return detail ? `${fallback} (${detail})` : fallback;
}
