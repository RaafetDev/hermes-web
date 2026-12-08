import { describe, expect, it, vi } from "vitest";
import {
  classifyChatAttachment,
  extractHostMedia,
  extractUserImagePaths,
  hideUserImageRefs,
  hydrateChatMessageAttachments,
  normalizeGatewayMediaPath,
  parsePersistedImageSuffix,
  stripHostMediaDirectives
} from "./messageAttachments";

describe("source-derived transcript attachment hydration", () => {
  const mediaUrl = vi.fn((path: string, mime: string) => `https://gateway.test/api/files/download?path=${encodeURIComponent(path)}&mime=${encodeURIComponent(mime)}`);

  it("extracts only whole-line absolute @image references and deduplicates paths", () => {
    const content = [
      "Please inspect these.",
      "@image:/workspace/a.png",
      "A prose mention @image:/not-an-attachment.png stays prose.",
      "@image:/workspace/a.png",
      "@image:~/Pictures/b.webp"
    ].join("\n");

    expect(extractUserImagePaths(content)).toEqual([
      "/workspace/a.png",
      "~/Pictures/b.webp"
    ]);
    expect(hideUserImageRefs(content)).toBe([
      "Please inspect these.",
      "A prose mention @image:/not-an-attachment.png stays prose.",
    ].join("\n"));
  });

  it("hydrates the strict persisted image suffix only when hint and screenshot counts agree", () => {
    const content = "Caption\n\n[Image attached at: /opt/data/a.jpg]\n[Image attached: /opt/data/b.png]\n[screenshot]\n[screenshot]";
    expect(parsePersistedImageSuffix(content)).toEqual({
      bodyWithoutSuffix: "Caption",
      paths: ["/opt/data/a.jpg", "/opt/data/b.png"]
    });
    expect(extractUserImagePaths(content)).toEqual(["/opt/data/a.jpg", "/opt/data/b.png"]);
    expect(hideUserImageRefs(content)).toBe("Caption");
    const malformed = "Caption\n\n[Image attached at: /opt/data/a.jpg]\n[screenshot]\n[screenshot]";
    expect(parsePersistedImageSuffix(malformed)).toBeNull();
    expect(hideUserImageRefs(malformed)).toBe("Caption\n\n[Image attached at: /opt/data/a.jpg]");
  });

  it("removes producer-owned context wrappers and injected reference lines from user display text", () => {
    const content = [
      "Original caption",
      "--- Attached Context ---",
      "@file:/workspace/context.txt",
      "@image:/workspace/photo.png",
      "[screenshot]"
    ].join("\n");
    const hydrated = hydrateChatMessageAttachments("user", content, () => null);
    expect(hydrated.text).toBe("Original caption");
    expect(hydrated.attachments).toEqual([]);
  });

  it("parses quoted and unquoted MEDIA paths of mixed media types and preserves offsets", () => {
    const content = "Chart: MEDIA:/workspace/chart.png and clip MEDIA:\"/workspace/audio clip.mp3\"";
    const items = extractHostMedia(content);
    expect(items.map(item => item.path)).toEqual([
      "/workspace/chart.png",
      "/workspace/audio clip.mp3"
    ]);
    expect(items[0]?.offset).toBe("Chart: ".length);
    expect(stripHostMediaDirectives(content)).toBe("Chart: and clip");
  });

  it("ignores relative MEDIA paths and normalizes absolute and home-relative paths", () => {
    expect(normalizeGatewayMediaPath("relative/file.pdf")).toBeNull();
    expect(normalizeGatewayMediaPath("`~/Downloads/file.pdf`")).toBe("~/Downloads/file.pdf");
    expect(normalizeGatewayMediaPath("C:\\Users\\me\\file.pdf")).toBe("C:\\Users\\me\\file.pdf");
    expect(extractHostMedia("MEDIA:relative/file.pdf")).toEqual([]);
  });

  it("classifies MIME first and falls back to the upstream extension table", () => {
    expect(classifyChatAttachment("/tmp/audio.mp4", "audio/mp4")).toEqual({
      kind: "audio",
      mimeType: "audio/mp4"
    });
    expect(classifyChatAttachment("/tmp/video.mp4")).toEqual({
      kind: "video",
      mimeType: "video/mp4"
    });
    expect(classifyChatAttachment("/tmp/report.pdf")).toEqual({
      kind: "file",
      mimeType: "application/pdf"
    });
    expect(classifyChatAttachment("/tmp/photo.jpg", "application/pdf")).toEqual({
      kind: "file",
      mimeType: "application/pdf"
    });
  });

  it("hydrates user images and assistant host media into in-flow render segments", () => {
    mediaUrl.mockClear();
    const user = hydrateChatMessageAttachments(
      "user",
      "Look here\n@image:/workspace/photo.png",
      mediaUrl
    );
    expect(user.text).toBe("Look here");
    expect(user.attachments).toHaveLength(1);
    expect(user.segments.map(segment => segment.kind)).toEqual(["text", "attachment"]);

    const assistant = hydrateChatMessageAttachments(
      "assistant",
      "Here is the chart: MEDIA:/workspace/chart.png done.",
      mediaUrl
    );
    expect(assistant.text).toBe("Here is the chart: done.");
    expect(assistant.segments.map(segment => segment.kind)).toEqual(["text", "attachment", "text"]);
    expect(assistant.segments[1]).toMatchObject({
      kind: "attachment",
      attachment: { name: "chart.png", kind: "image", contentOffset: "Here is the chart: ".length }
    });
    expect(mediaUrl).toHaveBeenCalledWith("/workspace/photo.png", "image/png");
    expect(mediaUrl).toHaveBeenCalledWith("/workspace/chart.png", "image/png");
  });

  it("does not alter messages when no resolvable gateway media URL exists", () => {
    const hydrated = hydrateChatMessageAttachments(
      "assistant",
      "See MEDIA:/workspace/secret.pdf",
      () => null
    );
    expect(hydrated.text).toBe("See");
    expect(hydrated.attachments).toEqual([]);
    expect(hydrated.segments).toEqual([{ kind: "text", key: "text-0", text: "See" }]);
  });
});
