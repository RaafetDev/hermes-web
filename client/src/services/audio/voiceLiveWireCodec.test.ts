import { describe, expect, it } from "vitest";
import {
  chunkVoiceLiveUtf8,
  decodeVoiceLiveServerEvent,
  encodeVoiceLiveClientEvent,
  parseVoiceLiveProtocol,
  voiceLiveChunkForCommentary
} from "./voiceLiveWireCodec";

describe("VoiceLiveWireCodec", () => {
  it("defaults unknown protocols to the live dialect", () => {
    expect(parseVoiceLiveProtocol("frameless_bidi")).toBe("frameless_bidi");
    expect(parseVoiceLiveProtocol("unknown")).toBe("live");
    expect(parseVoiceLiveProtocol(null)).toBe("live");
  });

  it("chunks UTF-8 without splitting a multi-byte character", () => {
    const chunks = chunkVoiceLiveUtf8("a".repeat(499) + "😀" + "b", 500);
    expect(chunks).toEqual(["a".repeat(499), "😀b"]);
    expect(chunks.every(chunk => new TextEncoder().encode(chunk).byteLength <= 500)).toBe(true);
  });

  it("splits frameless commentary into context append events and preserves delegation IDs", () => {
    const events = encodeVoiceLiveClientEvent("frameless_bidi", {
      type: "session.commentary.append", event_id: "say_1", delegation_id: "del_1", content: "hello"
    });
    expect(events).toEqual([{
      event_id: "say_1", type: "delegation.context.append", delegation_item_id: "del_1",
      channel: "speakable", content: [{ type: "input_text", text: "hello" }]
    }]);
  });

  it("renames mute/unmute events only in frameless mode", () => {
    expect(encodeVoiceLiveClientEvent("frameless_bidi", { type: "session.input_audio.mute", event_id: "mute_1" }))
      .toEqual([{ type: "input_audio.pause", event_id: "mute_1" }]);
    expect(encodeVoiceLiveClientEvent("live", { type: "session.input_audio.mute" }))
      .toEqual([{ type: "session.input_audio.mute" }]);
  });

  it("decodes frameless delegation and transcript events", () => {
    expect(decodeVoiceLiveServerEvent({ type: "delegation.created", item: { type: "delegation", target: "client", id: "d1" } }))
      .toEqual({ type: "session.delegation.created", delegation: { id: "d1", type: "delegation", target: "client" } });
    expect(decodeVoiceLiveServerEvent({ type: "input_transcript.added", item: { text: "hello" }, start_ms: 1, end_ms: 2 }))
      .toEqual({ type: "session.input_transcript.delta", delta: "hello", start_ms: 1, end_ms: 2 });
    expect(decodeVoiceLiveServerEvent({ type: "delegation.created", item: { type: "message", target: "server", id: "x" } }))
      .toEqual({ type: "delegation.ignored" });
  });

  it("chunks spoken commentary at sentence boundaries", () => {
    expect(voiceLiveChunkForCommentary("First sentence. Second sentence.", 16))
      .toEqual(["First sentence.", "Second sentence."]);
    expect(voiceLiveChunkForCommentary("  ")).toEqual([]);
  });
});
