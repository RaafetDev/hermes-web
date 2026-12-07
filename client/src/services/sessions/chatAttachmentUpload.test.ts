import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesSessionService, sanitizeChatAttachmentName } from "./sessionService";

describe("chat attachment transport", () => {
  it("keeps only a safe final path segment", () => {
    expect(sanitizeChatAttachmentName("C:\\private\\report.pdf")).toBe("report.pdf");
    expect(sanitizeChatAttachmentName("../secret.txt")).toBe("secret.txt");
    expect(sanitizeChatAttachmentName("bad\u0000name.txt")).toBe("bad_name.txt");
    expect(sanitizeChatAttachmentName("..")).toBe("attachment");
  });

  it("uploads images through the documented image-upload route", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ ok: true, path: "/home/images/pic.png", mime_type: "image/png" }), {
        status: 200, headers: { "Content-Type": "application/json" }
      })
    );
    const service = new HermesSessionService({
      endpoint: ServerEndpoint.parseForBuild("https://dashboard.example/"),
      authentication: { mode: "token", accessToken: "test-token" },
      fetcher
    });
    const result = await service.stageChatAttachment(new File(["pixels"], "pic.png", { type: "image/png" }), "work");
    expect(result).toEqual({ path: "/home/images/pic.png", cleanupPath: null, mimeType: "image/png" });
    expect(String(fetcher.mock.calls[0]?.[0])).toContain("api/chat/image-upload?profile=work");
    const body = JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body)) as { filename: string; data_url: string };
    expect(body.filename).toBe("pic.png");
    expect(body.data_url).toMatch(/^data:image\/png;base64,/);
  });

  it("stages non-image files with the upstream multipart field names", async () => {
    const fetcher = vi.fn(async (input: RequestInfo | URL, _init?: RequestInit) => {
      const url = String(input);
      if (url.includes("api/files/upload-stream")) {
        return new Response(JSON.stringify({ path: "/workspace/.hermes-mobile-uploads/u/report.pdf" }), {
          status: 200, headers: { "Content-Type": "application/json" }
        });
      }
      return new Response(JSON.stringify({ path: "/workspace", locked_root: "/workspace" }), {
        status: 200, headers: { "Content-Type": "application/json" }
      });
    });
    const service = new HermesSessionService({
      endpoint: ServerEndpoint.parseForBuild("https://dashboard.example/"),
      authentication: { mode: "token", accessToken: "test-token" },
      fetcher
    });
    const result = await service.stageChatAttachment(new File(["report"], "report.pdf", { type: "application/pdf" }));
    expect(result.path).toBe("/workspace/.hermes-mobile-uploads/u/report.pdf");
    expect(result.cleanupPath).toMatch(/^\/workspace\/\.hermes-mobile-uploads\//);
    const upload = fetcher.mock.calls.find(([url]) => String(url).includes("upload-stream"));
    expect(upload).toBeDefined();
    const form = upload?.[1]?.body as FormData;
    expect(form.get("path")).toBe(`${result.cleanupPath}/report.pdf`);
    expect(form.get("overwrite")).toBe("false");
    expect(form.get("file")).toBeInstanceOf(File);
  });

  it("deletes temporary staging directories using the managed-files DELETE contract", async () => {
    const fetcher = vi.fn(async (_input: RequestInfo | URL, _init?: RequestInit) =>
      new Response(JSON.stringify({ ok: true }), {
        status: 200, headers: { "Content-Type": "application/json" }
      })
    );
    const service = new HermesSessionService({
      endpoint: ServerEndpoint.parseForBuild("https://dashboard.example/"),
      authentication: { mode: "token", accessToken: "test-token" },
      fetcher
    });
    await service.deleteStagedChatAttachment("/workspace/.hermes-mobile-uploads/u");
    expect(fetcher.mock.calls[0]?.[1]?.method).toBe("DELETE");
    expect(JSON.parse(String(fetcher.mock.calls[0]?.[1]?.body))).toEqual({
      path: "/workspace/.hermes-mobile-uploads/u", recursive: true
    });
  });
});
