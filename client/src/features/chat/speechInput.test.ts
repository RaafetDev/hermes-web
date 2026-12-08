import { describe, expect, it } from "vitest";
import { appendSpeechDraft } from "./speechInput";

describe("speech draft insertion", () => {
  it("adds recognized text to an empty draft", () => {
    expect(appendSpeechDraft("", "  hello there  ")).toBe("hello there");
  });

  it("preserves an existing draft and separates dictated text with a newline", () => {
    expect(appendSpeechDraft("Existing prompt  ", " dictated words ")).toBe("Existing prompt\ndictated words");
  });

  it("does not change the draft when recognition returns no text", () => {
    expect(appendSpeechDraft("Existing prompt", "  ")).toBe("Existing prompt");
  });
});
