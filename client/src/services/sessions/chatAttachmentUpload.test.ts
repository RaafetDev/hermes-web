import { describe, expect, it } from "vitest";
import { sanitizeChatAttachmentName } from "./sessionService";

describe("chat attachment filename sanitization", () => {
  it("keeps only the final path segment", () => {
    expect(sanitizeChatAttachmentName("C:\\private\\report.pdf")).toBe("report.pdf");
    expect(sanitizeChatAttachmentName("../secret.txt")).toBe("secret.txt");
  });

  it("replaces control characters and rejects empty or dot names", () => {
    expect(sanitizeChatAttachmentName("bad\u0000name.txt")).toBe("bad_name.txt");
    expect(sanitizeChatAttachmentName("")).toBe("attachment");
    expect(sanitizeChatAttachmentName("..")).toBe("attachment");
  });
});
