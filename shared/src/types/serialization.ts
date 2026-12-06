export type LenientNullableBoolean = boolean | number | string | null;

/** Mirrors the upstream LenientNullableBooleanSerializer (SQLite 0/1 included). */
export function parseLenientNullableBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isInteger(value)) return value !== 0;
  if (typeof value === "string") {
    switch (value.trim().toLowerCase()) {
      case "true":
      case "1": return true;
      case "false":
      case "0":
      case "null":
      case "": return value.trim().toLowerCase() === "false" || value.trim() === "0" ? false : null;
      default: return null;
    }
  }
  return null;
}

/** Mirrors SessionMessage JsonElement.transcriptText(): text blocks only for arrays. */
export function transcriptText(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  if (Array.isArray(value)) {
    return value.flatMap((part) => {
      if (typeof part !== "object" || part === null || Array.isArray(part)) return [];
      const block = part as Record<string, unknown>;
      if (block.type !== undefined && block.type !== "text") return [];
      return typeof block.text === "string" ? [block.text] : [];
    }).join("\n");
  }
  return JSON.stringify(value);
}

export function timestampEpochMs(value: unknown): number | null {
  if (typeof value !== "number" || !Number.isFinite(value)) return null;
  return value < 10_000_000_000 ? Math.trunc(value * 1000) : Math.trunc(value);
}

export function parseMessageReactions(displayMetadata: unknown): Array<{ emoji: string; author: string }> {
  if (typeof displayMetadata !== "object" || displayMetadata === null || Array.isArray(displayMetadata)) return [];
  const reactions = (displayMetadata as Record<string, unknown>).reactions;
  if (!Array.isArray(reactions)) return [];
  return reactions.flatMap((item) => {
    if (typeof item !== "object" || item === null || Array.isArray(item)) return [];
    const value = item as Record<string, unknown>;
    if (typeof value.emoji !== "string" || !value.emoji.trim()) return [];
    return [{ emoji: value.emoji, author: typeof value.author === "string" ? value.author : "" }];
  });
}

export interface SessionMessageLike {
  content?: unknown;
  display_content?: unknown;
  reasoning?: unknown;
  reasoning_text?: unknown;
  display_reasoning?: unknown;
  display_commentary?: unknown;
  display_metadata?: unknown;
  timestamp?: unknown;
  token_count?: unknown;
}

function primitiveContent(value: unknown): string | null {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  return null;
}

export function sessionMessageContentText(message: SessionMessageLike): string {
  return transcriptText(message.content);
}

export function sessionMessageDisplayContentText(message: SessionMessageLike): string {
  return message.display_content === null || message.display_content === undefined
    ? sessionMessageContentText(message)
    : transcriptText(message.display_content);
}

export function sessionMessageReasoningText(message: SessionMessageLike): string {
  const value = message.reasoning ?? message.reasoning_text;
  if (value === null || value === undefined) return "";
  return primitiveContent(value) ?? JSON.stringify(value);
}

export function sessionMessageDisplayReasoningText(message: SessionMessageLike): string {
  return typeof message.display_reasoning === "string"
    ? message.display_reasoning
    : sessionMessageReasoningText(message);
}

export function sessionMessageDisplayCommentary(message: SessionMessageLike): string[] {
  if (!Array.isArray(message.display_commentary)) return [];
  return message.display_commentary.flatMap((value) => {
    if (typeof value !== "string") return [];
    const content = value.trim();
    return content ? [content] : [];
  });
}

export function sessionMessageVisibleText(message: SessionMessageLike): string {
  const reply = sessionMessageDisplayContentText(message);
  const commentary = sessionMessageDisplayCommentary(message).join("\n\n");
  if (!commentary) return reply;
  if (!reply.trim()) return commentary;
  const normalize = (value: string) => value.replace(/\s+/g, " ").trim();
  if (normalize(commentary) === normalize(reply)) return reply;
  return `${commentary}\n\n${reply}`;
}

export function sessionMessageTimestampMs(message: SessionMessageLike): number | null {
  return timestampEpochMs(message.timestamp);
}

export function sessionMessageTokenCount(message: SessionMessageLike): number | null {
  const value = message.token_count;
  if (typeof value === "number" && Number.isInteger(value)) return value;
  if (typeof value === "string" && /^-?\d+$/.test(value.trim())) return Number(value.trim());
  return null;
}

export function sessionMessageSubmissionId(message: SessionMessageLike): string | null {
  if (typeof message.display_metadata !== "object" || message.display_metadata === null || Array.isArray(message.display_metadata)) return null;
  const value = (message.display_metadata as Record<string, unknown>).submission_id;
  if (typeof value !== "string") return null;
  return value.trim() || null;
}
