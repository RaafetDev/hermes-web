import { describe, expect, it } from "vitest";
import { parseMcpJson } from "./mcpJsonParser";

describe("parseMcpJson", () => {
  it("parses wrapped Claude/Cursor server maps and keeps env/auth fields", () => {
    expect(parseMcpJson(JSON.stringify({ mcpServers: {
      files: { command: "npx", args: ["-y", "@mcp/files"], env: { ROOT: "/data" } },
      remote: { url: "https://mcp.example/sse", headers: { Authorization: "Bearer abc" } }
    } }))).toEqual([
      { name: "files", command: "npx", args: ["-y", "@mcp/files"], env: { ROOT: "/data" }, auth: "none" },
      { name: "remote", url: "https://mcp.example/sse", auth: "header", bearerToken: "abc" }
    ]);
  });

  it("parses a single server and infers a sanitized name", () => {
    expect(parseMcpJson(JSON.stringify({ command: "/usr/bin/mcp-server-git.js", args: ["--repo"] })))
      .toEqual([{ name: "git", command: "/usr/bin/mcp-server-git.js", args: ["--repo"] }]);
  });

  it("rejects invalid or empty input", () => {
    expect(parseMcpJson("not json")).toEqual([]);
    expect(parseMcpJson("{}")).toEqual([]);
  });
});
