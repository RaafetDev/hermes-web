export type LiveWireProtocol = "live" | "frameless_bidi";
export type LiveVoiceJsonObject = Record<string, unknown>;

export const FRAMELESS_APPEND_MAX_BYTES = 500;

const FRAMELESS_APPEND_CHANNEL: Readonly<Record<string, string>> = {
  "session.commentary.append": "speakable",
  "session.instructions.append": "commentary",
  "session.thinking.append": "commentary"
};
const FRAMELESS_RENAMED: Readonly<Record<string, string>> = {
  "session.input_audio.mute": "input_audio.pause",
  "session.input_audio.unmute": "input_audio.resume"
};
const encoder = new TextEncoder();

export function parseVoiceLiveProtocol(value: unknown): LiveWireProtocol {
  return value === "frameless_bidi" ? "frameless_bidi" : "live";
}

/** Split text into UTF-8-safe chunks, each no larger than the protocol's byte limit. */
export function chunkVoiceLiveUtf8(text: string, limitBytes = FRAMELESS_APPEND_MAX_BYTES): string[] {
  if (!Number.isInteger(limitBytes) || limitBytes <= 0) throw new RangeError("limitBytes must be positive");
  if (!text) return [];
  const chunks: string[] = [];
  let current = "";
  let currentBytes = 0;
  for (const codePoint of text) {
    const size = encoder.encode(codePoint).byteLength;
    if (currentBytes + size > limitBytes && current) {
      chunks.push(current);
      current = "";
      currentBytes = 0;
    }
    current += codePoint;
    currentBytes += size;
  }
  if (current) chunks.push(current);
  return chunks;
}

/** Encode a client event into the negotiated GPT-Live data-channel dialect. */
export function encodeVoiceLiveClientEvent(
  protocol: LiveWireProtocol,
  event: LiveVoiceJsonObject
): LiveVoiceJsonObject[] {
  if (protocol === "live") return [event];
  const type = typeof event.type === "string" ? event.type : "";
  const channel = FRAMELESS_APPEND_CHANNEL[type];
  if (channel) {
    const delegation = typeof event.delegation_id === "string" && event.delegation_id ? event.delegation_id : null;
    const content = typeof event.content === "string" ? event.content : "";
    const eventId = typeof event.event_id === "string" ? event.event_id : null;
    return chunkVoiceLiveUtf8(content).map((piece, index) => ({
      ...(eventId ? { event_id: index === 0 ? eventId : `${eventId}_${index}` } : {}),
      type: delegation ? "delegation.context.append" : "session.context.append",
      ...(delegation ? { delegation_item_id: delegation } : {}),
      channel,
      content: [{ type: "input_text", text: piece }]
    }));
  }
  const renamed = FRAMELESS_RENAMED[type];
  if (!renamed) return [event];
  return [{ ...event, type: renamed }];
}

/** Decode server events from the frameless subscription dialect into the Live API shape. */
export function decodeVoiceLiveServerEvent(event: LiveVoiceJsonObject): LiveVoiceJsonObject {
  if (event.type === "delegation.created") {
    const item = isRecord(event.item) ? event.item : null;
    if (item?.type !== "delegation" || item.target !== "client" || typeof item.id !== "string" || !item.id) {
      return { type: "delegation.ignored" };
    }
    return { type: "session.delegation.created", delegation: { id: item.id, type: "delegation", target: "client" } };
  }
  if (event.type === "input_transcript.added" || event.type === "output_transcript.added") {
    const item = isRecord(event.item) ? event.item : null;
    return {
      type: event.type === "input_transcript.added" ? "session.input_transcript.delta" : "session.output_transcript.delta",
      delta: typeof item?.text === "string" ? item.text : "",
      ...(event.start_ms !== undefined ? { start_ms: event.start_ms } : {}),
      ...(event.end_ms !== undefined ? { end_ms: event.end_ms } : {})
    };
  }
  return event;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export function voiceLiveChunkForCommentary(text: string, limit = 1_400): string[] {
  const clean = text.replace(/\s+/g, " ").trim();
  if (!clean) return [];
  if (clean.length <= limit) return [clean];
  const sentences = clean.split(/(?<=[.!?])\s+/);
  const chunks: string[] = [];
  let current = "";
  for (const sentence of sentences) {
    if (sentence.length > limit) {
      if (current) { chunks.push(current); current = ""; }
      for (let offset = 0; offset < sentence.length; offset += limit) chunks.push(sentence.slice(offset, offset + limit));
      continue;
    }
    const candidate = current ? `${current} ${sentence}` : sentence;
    if (candidate.length > limit) { chunks.push(current); current = sentence; }
    else current = candidate;
  }
  if (current) chunks.push(current);
  return chunks;
}
