export type LenientNullableBoolean = boolean | number | string | null;

/** Mirrors the upstream LenientNullableBooleanSerializer (SQLite 0/1 included). */
export function parseLenientNullableBoolean(value: unknown): boolean | null {
  if (typeof value === "boolean") return value;
  if (typeof value === "number" && Number.isFinite(value)) return value !== 0;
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
