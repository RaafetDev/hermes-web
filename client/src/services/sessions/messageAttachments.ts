export type ChatAttachmentKind = "image" | "audio" | "video" | "file";

export interface HydratedChatAttachment {
  path: string;
  name: string;
  mimeType: string;
  kind: ChatAttachmentKind;
  url: string;
  contentOffset: number | null;
}

export type ChatMessageSegment =
  | { kind: "text"; key: string; text: string }
  | { kind: "attachment"; key: string; attachment: HydratedChatAttachment };

export interface HydratedChatMessage {
  text: string;
  attachments: HydratedChatAttachment[];
  segments: ChatMessageSegment[];
}

export type MediaUrlBuilder = (path: string, mimeType: string) => string | null;

const MEDIA_BY_EXTENSION: Readonly<Record<string, { kind: ChatAttachmentKind; mimeType: string }>> = {
  "3gp": { kind: "video", mimeType: "video/3gpp" },
  aac: { kind: "audio", mimeType: "audio/aac" },
  avi: { kind: "video", mimeType: "video/x-msvideo" },
  bmp: { kind: "image", mimeType: "image/bmp" },
  csv: { kind: "file", mimeType: "text/csv" },
  flac: { kind: "audio", mimeType: "audio/flac" },
  gif: { kind: "image", mimeType: "image/gif" },
  jpeg: { kind: "image", mimeType: "image/jpeg" },
  jpg: { kind: "image", mimeType: "image/jpeg" },
  m4a: { kind: "audio", mimeType: "audio/mp4" },
  mkv: { kind: "video", mimeType: "video/x-matroska" },
  mov: { kind: "video", mimeType: "video/quicktime" },
  mp3: { kind: "audio", mimeType: "audio/mpeg" },
  mp4: { kind: "video", mimeType: "video/mp4" },
  ogg: { kind: "audio", mimeType: "audio/ogg" },
  opus: { kind: "audio", mimeType: "audio/ogg; codecs=opus" },
  pdf: { kind: "file", mimeType: "application/pdf" },
  png: { kind: "image", mimeType: "image/png" },
  svg: { kind: "image", mimeType: "image/svg+xml" },
  wav: { kind: "audio", mimeType: "audio/wav" },
  webm: { kind: "video", mimeType: "video/webm" },
  webp: { kind: "image", mimeType: "image/webp" }
};

const PERSISTED_IMAGE_SUFFIX =
  /(?:^|\r?\n\r?\n)((?:\[Image attached(?: at)?: [^\r\n]+\]\r?\n)+)((?:\[screenshot\](?:\r?\n|$))+)$/
const IMAGE_ATTACHED_LINE = /^\[Image attached(?: at)?: (.+)\]$/;

export interface PersistedImageSuffix {
  bodyWithoutSuffix: string;
  paths: string[];
}

/** Only accepts absolute or home-relative paths; browser-local relative paths are not gateway files. */
export function normalizeGatewayMediaPath(raw: string): string | null {
  const trimmed = raw.trim();
  const quote = trimmed[0];
  const path = quote && ["\"", "'", "`"].includes(quote) && trimmed.endsWith(quote)
    ? trimmed.slice(1, -1).trim()
    : trimmed;
  if (path === "~" || path.startsWith("~/")) return path;
  if (path.startsWith("/") || /^[A-Za-z]:[/\\]/.test(path)) return path;
  return null;
}

export function parsePersistedImageSuffix(content: string): PersistedImageSuffix | null {
  if (!content.includes("[Image attached") || !content.includes("[screenshot]")) return null;
  const match = PERSISTED_IMAGE_SUFFIX.exec(content);
  if (!match) return null;
  const hintLines = match[1]!.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
  const screenshotCount = match[2]!.split(/\r?\n/).filter(line => line.trim() === "[screenshot]").length;
  if (!hintLines.length || hintLines.length !== screenshotCount) return null;
  const paths = hintLines.map(line => IMAGE_ATTACHED_LINE.exec(line)?.[1]?.trim() ?? "");
  if (paths.some(path => !path)) return null;
  return { bodyWithoutSuffix: content.slice(0, match.index), paths };
}

export function extractUserImagePaths(content: string): string[] {
  const suffix = parsePersistedImageSuffix(content);
  const body = suffix?.bodyWithoutSuffix ?? content;
  const seen = new Set<string>();
  const paths: string[] = [];
  for (const rawLine of body.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (!line.startsWith("@image:")) continue;
    const path = normalizeGatewayMediaPath(line.slice("@image:".length));
    if (path && !seen.has(path)) { seen.add(path); paths.push(path); }
  }
  for (const rawPath of suffix?.paths ?? []) {
    const path = normalizeGatewayMediaPath(rawPath);
    if (path && !seen.has(path)) { seen.add(path); paths.push(path); }
  }
  return paths;
}

/** Producer-generated context wrappers and attachment reference markers from the Android transcript contract. */
const OUT_OF_BAND_START = /^\[OUT-OF-BAND USER MESSAGE[^\n\]]*\]\s*/i;
const OUT_OF_BAND_END = /\s*\[\/OUT-OF-BAND USER MESSAGE\]/i;
const ATTACHED_CONTEXT_MARKER = /(?:^|\n)--- Attached Context ---\s*\n/;
const CONTEXT_REFERENCE = /@(file|folder|url|image|tool|terminal):(?:"[^"\n]+"|'[^'\n]+'|\`[^\`\n]+\`|\S+)/;

export function stripGatewaySteerWrapper(content: string): string {
  const trimmed = content.trimStart();
  const start = OUT_OF_BAND_START.exec(trimmed);
  if (!start || start.index !== 0) return content;
  const afterStart = trimmed.slice(start[0].length);
  const end = OUT_OF_BAND_END.exec(afterStart);
  return (end ? afterStart.slice(0, end.index) : afterStart).trim();
}

export function stripGatewayAttachedContext(content: string): string {
  const marker = ATTACHED_CONTEXT_MARKER.exec(content);
  if (!marker) return content;
  const attachedContext = content.slice(marker.index + marker[0].length);
  if (!CONTEXT_REFERENCE.test(attachedContext)) return content;
  return content.slice(0, marker.index).trimEnd();
}

/** Mirrors Android stripAttachmentRefLines for user transcript display. */
export function hideUserImageRefs(content: string): string {
  const unwrapped = stripGatewayAttachedContext(stripGatewaySteerWrapper(content));
  const suffix = parsePersistedImageSuffix(unwrapped);
  const body = suffix?.bodyWithoutSuffix ?? unwrapped;
  return body.split(/\r?\n/).filter(rawLine => {
    const line = rawLine.trim();
    return !line.startsWith("@image:") && !line.startsWith("@file:") && line !== "[screenshot]";
  }).join("\n").trim();
}

export interface HostMediaItem {
  match: string;
  path: string;
  offset: number;
}

const HOST_MEDIA_PATTERN =
  /[`"']?MEDIA:\s*(?:"([^"]+)"|'([^']+)'|`([^`]+)`|((?:~|\/|[A-Za-z]:)[^\s`"')]*))[`"']?/gi;

export function stripHostMediaDirectives(content: string): string {
  if (!content.includes("MEDIA:")) return content;
  return content
    .replace(HOST_MEDIA_PATTERN, "")
    .replace(/[ \t]+/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

export function extractHostMedia(content: string): HostMediaItem[] {
  if (!content.includes("MEDIA:")) return [];
  const total = stripHostMediaDirectives(content).length;
  const kept = { value: "" };
  let cursor = 0;
  const items: HostMediaItem[] = [];
  for (const match of content.matchAll(HOST_MEDIA_PATTERN)) {
    const index = match.index ?? 0;
    kept.value += content.slice(cursor, index);
    cursor = index + match[0].length;
    const rawPath = match.slice(1).find(value => Boolean(value?.trim()));
    if (!rawPath) continue;
    const path = normalizeGatewayMediaPath(rawPath);
    if (!path) continue;
    items.push({
      match: match[0],
      path,
      offset: Math.min(stripHostMediaDirectives(kept.value).length, total)
    });
  }
  return items;
}

export function classifyChatAttachment(path: string, suppliedMime?: string | null): { kind: ChatAttachmentKind; mimeType: string } {
  const mime = suppliedMime?.split(";")[0]?.trim().toLowerCase() ?? "";
  if (mime && mime !== "application/octet-stream" && mime !== "*/*") {
    if (mime.startsWith("image/")) return { kind: "image", mimeType: suppliedMime! };
    if (mime.startsWith("audio/") || mime === "application/ogg" || mime === "application/x-flac") {
      return { kind: "audio", mimeType: suppliedMime! };
    }
    if (mime.startsWith("video/")) return { kind: "video", mimeType: suppliedMime! };
    return { kind: "file", mimeType: suppliedMime! };
  }
  const clean = path.split(/[?#]/, 1)[0] ?? path;
  const name = clean.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
  const extension = name.includes(".") ? name.split(".").at(-1)!.toLowerCase() : "";
  const mapped = MEDIA_BY_EXTENSION[extension];
  if (mapped) return mapped;
  return { kind: "file", mimeType: mime || "application/octet-stream" };
}

export function mediaNameFromPath(path: string): string {
  const clean = path.split(/[?#]/, 1)[0] ?? path;
  return clean.split(/[\\/]/).filter(Boolean).at(-1) ?? path;
}

function makeAttachment(
  path: string,
  mediaUrl: MediaUrlBuilder,
  suppliedMime?: string | null,
  contentOffset: number | null = null
): HydratedChatAttachment | null {
  const media = classifyChatAttachment(path, suppliedMime);
  const url = mediaUrl(path, media.mimeType);
  if (!url) return null;
  return {
    path,
    name: mediaNameFromPath(path),
    mimeType: media.mimeType,
    kind: media.kind,
    url,
    contentOffset
  };
}

function createSegments(text: string, attachments: readonly HydratedChatAttachment[]): ChatMessageSegment[] {
  if (!attachments.length) return text ? [{ kind: "text", key: "text-0", text }] : [];
  const ordered = [...attachments].sort((a, b) =>
    (a.contentOffset ?? text.length) - (b.contentOffset ?? text.length)
  );
  const segments: ChatMessageSegment[] = [];
  let cursor = 0;
  let textIndex = 0;
  for (let index = 0; index < ordered.length; index += 1) {
    const attachment = ordered[index]!;
    const offset = Math.max(cursor, Math.min(text.length, attachment.contentOffset ?? text.length));
    if (offset > cursor) {
      segments.push({ kind: "text", key: `text-${textIndex++}`, text: text.slice(cursor, offset) });
    }
    segments.push({ kind: "attachment", key: `attachment-${index}-${attachment.path}`, attachment });
    cursor = offset;
  }
  if (cursor < text.length) segments.push({ kind: "text", key: `text-${textIndex}`, text: text.slice(cursor) });
  return segments;
}

/** Hydrate the exact Android transcript attachment conventions without mutating the REST row. */
export function hydrateChatMessageAttachments(
  role: string | null | undefined,
  content: string,
  mediaUrl: MediaUrlBuilder
): HydratedChatMessage {
  const normalizedRole = role?.toLowerCase();
  let text = content;
  let attachments: HydratedChatAttachment[] = [];
  if (normalizedRole === "user") {
    const prepared = stripGatewayAttachedContext(stripGatewaySteerWrapper(content));
    const paths = extractUserImagePaths(prepared);
    attachments = paths.flatMap(path => {
      const item = makeAttachment(path, mediaUrl);
      return item ? [item] : [];
    });
    text = hideUserImageRefs(prepared);
  } else if (normalizedRole === "assistant" && content.includes("MEDIA:")) {
    const mediaItems = extractHostMedia(content);
    if (mediaItems.length) {
      text = stripHostMediaDirectives(content);
      attachments = mediaItems.flatMap(item => {
        const attachment = makeAttachment(item.path, mediaUrl, null, item.offset);
        return attachment ? [attachment] : [];
      });
    }
  }
  return { text, attachments, segments: createSegments(text, attachments) };
}
