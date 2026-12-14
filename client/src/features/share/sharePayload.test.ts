import { describe, expect, it } from "vitest";
import { parseWebLaunchIntent } from "./sharePayload";

describe("Web Share Target launch payload", () => {
  it("combines shared title, text and URL as plain draft text", () => {
    const result = parseWebLaunchIntent(new URL("https://hermes.example/share-target?title=Read%20this&text=Please%20review&url=https%3A%2F%2Fexample.com"));
    expect(result.sharedDraft).toBe("Read this\n\nPlease review\n\nhttps://example.com");
    expect(result.cleanUrl).toBe("https://hermes.example/");
  });

  it("recognizes the service-worker file-share handoff and strips its marker", () => {
    const result = parseWebLaunchIntent(new URL("https://hermes.example/?shared=1&other=keep"));
    expect(result.shareInboxPending).toBe(true);
    expect(result.shareInboxError).toBe(false);
    expect(result.cleanUrl).toBe("https://hermes.example/?other=keep");
  });

  it("recognizes a failed file-share handoff without treating it as content", () => {
    const result = parseWebLaunchIntent(new URL("https://hermes.example/?share-error=1"));
    expect(result.shareInboxPending).toBe(false);
    expect(result.shareInboxError).toBe(true);
    expect(result.sharedDraft).toBeNull();
    expect(result.cleanUrl).toBe("https://hermes.example/");
  });

  it("accepts only the supported static launcher shortcuts", () => {
    expect(parseWebLaunchIntent(new URL("https://hermes.example/?shortcut=history")).shortcut).toBe("history");
    expect(parseWebLaunchIntent(new URL("https://hermes.example/?shortcut=new-chat")).shortcut).toBe("new-chat");
    expect(parseWebLaunchIntent(new URL("https://hermes.example/?shortcut=private-session")).shortcut).toBeNull();
  });

  it("ignores empty share payloads and removes untrusted launch parameters", () => {
    const result = parseWebLaunchIntent(new URL("https://hermes.example/share-target?title=%20&text=%20&url=%20&other=keep"));
    expect(result.sharedDraft).toBeNull();
    expect(result.cleanUrl).toBe("https://hermes.example/?other=keep");
  });
});
