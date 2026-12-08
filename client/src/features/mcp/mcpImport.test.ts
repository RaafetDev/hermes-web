import { describe, expect, it } from "vitest";
import { formatMcpImportSummary, parseMcpImportJson } from "./mcpImport";

describe("MCP JSON import", () => {
  it("parses Claude Desktop and Cursor wrapped server maps", () => {
    expect(parseMcpImportJson(JSON.stringify({ mcpServers: {
      filesystem: { command: "npx", args: ["-y", "@mcp/server-filesystem"], env: { ROOT: "/data" } },
      remote: { url: "https://mcp.example/sse", headers: { Authorization: "Bearer token" } }
    } }))).toEqual([
      { name: "filesystem", command: "npx", args: ["-y", "@mcp/server-filesystem"], env: { ROOT: "/data" }, auth: "none" },
      { name: "remote", url: "https://mcp.example/sse", auth: "header", bearerToken: "token" }
    ]);
  });
  it("parses single server objects and infers names from command/url", () => {
    expect(parseMcpImportJson(JSON.stringify({ command: "npx", args: ["-y", "@mcp/server-github"] }))[0]?.name).toBe("@mcp/server-github");
    expect(parseMcpImportJson(JSON.stringify({ url: "https://api.example.com/mcp" }))[0]?.name).toBe("example");
  });
  it("accepts snake-case wrapper, preserves OAuth auth and rejects invalid input", () => {
    expect(parseMcpImportJson(JSON.stringify({ mcp_servers: { remote: { url: "https://x.test", auth: "oauth" } } }))[0]?.auth).toBe("oauth");
    expect(parseMcpImportJson("not json")).toEqual([]);
    expect(parseMcpImportJson("[]")).toEqual([]);
    expect(parseMcpImportJson("{}")).toEqual([]);
  });
  it("formats partial and failed batch results", () => {
    expect(formatMcpImportSummary(2, [])).toBe("Successfully imported 2 server(s)");
    expect(formatMcpImportSummary(1, ["bad: denied"])).toBe("Imported 1 server(s), 1 failed: bad: denied");
    expect(formatMcpImportSummary(0, ["bad: denied"])).toBe("Failed to import: bad: denied");
  });
});
