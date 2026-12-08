import { describe, expect, it } from "vitest";
import {
  decodeMcpRuntimeStatus, estimateMcpToolTokens, formatMcpTokenOverhead, resolveMcpHealth
} from "./mcpRuntime";

describe("MCP runtime status decoder", () => {
  it("decodes authoritative rows and defaults omitted needs_auth to false", () => {
    const rows = decodeMcpRuntimeStatus({ servers: [
      { name: "docs", transport: "http", tools: 3, connected: false, status: "failed", needs_auth: true },
      { name: "files", transport: "stdio", status: "configured" }
    ] });
    expect(rows?.get("docs")).toMatchObject({ name: "docs", tools: 3, needsAuth: true, status: "failed" });
    expect(rows?.get("files")).toMatchObject({ connected: false, disabled: false, tools: 0, needsAuth: false });
  });
  it("skips malformed rows and returns null when there is no servers array", () => {
    expect([...decodeMcpRuntimeStatus({ servers: [null, {}, { name: "" }, { name: "ok" }] })!.keys()]).toEqual(["ok"]);
    expect(decodeMcpRuntimeStatus({ checked_at: 1 })).toBeNull();
    expect(decodeMcpRuntimeStatus(null)).toBeNull();
  });
  it("uses the last duplicate name like the Android map decoder", () => {
    const rows = decodeMcpRuntimeStatus({ servers: [{ name: "same", status: "failed" }, { name: "same", status: "connected" }] });
    expect(rows?.get("same")?.status).toBe("connected");
  });
});

describe("MCP health resolution", () => {
  const row = (status: string, overrides: Record<string, unknown> = {}) => ({
    name: "docs", transport: "http", tools: 0, connected: false, disabled: false,
    status, source: "config", plugin: null, needsAuth: false, ...overrides
  });
  it("prioritizes testing, needs-auth, and connected runtime evidence", () => {
    expect(resolveMcpHealth(true, null, row("connected"))).toBe("TESTING");
    expect(resolveMcpHealth(false, null, row("failed", { needsAuth: true }))).toBe("AUTH_REQUIRED");
    expect(resolveMcpHealth(false, null, row("connected", { connected: true }))).toBe("HEALTHY");
  });
  it("keeps runtime connecting, disabled, failed, configured and lazy distinct", () => {
    expect(resolveMcpHealth(false, null, row("connecting"))).toBe("CONNECTING");
    expect(resolveMcpHealth(false, null, row("disabled", { disabled: true }))).toBe("DISCONNECTED");
    expect(resolveMcpHealth(false, null, row("failed"))).toBe("ERROR");
    expect(resolveMcpHealth(false, null, row("configured"))).toBe("NOT_CONNECTED");
    expect(resolveMcpHealth(false, null, row("lazy"))).toBe("NOT_CONNECTED");
  });
  it("retains legacy probe and server error fallback when no runtime row exists", () => {
    expect(resolveMcpHealth(false, { ok: false, error: "OAuth token expired" }, null)).toBe("AUTH_REQUIRED");
    expect(resolveMcpHealth(false, { ok: true }, null)).toBe("HEALTHY");
    expect(resolveMcpHealth(false, null, null, "failed")).toBe("ERROR");
  });
});

describe("MCP schema token estimate", () => {
  it("sums ceil(schema_chars / 4) only for positive schema lengths", () => {
    expect(estimateMcpToolTokens([{ schema_chars: 1 }, { schema_chars: 5 }, { schema_chars: 0 }, {}])).toBe(3);
    expect(estimateMcpToolTokens([{}, { schema_chars: 0 }])).toBeNull();
  });
  it("formats singular, plural and thousand-scale overhead", () => {
    expect(formatMcpTokenOverhead(1, null)).toBe("1 tool");
    expect(formatMcpTokenOverhead(3, 24)).toBe("3 tools • ~24 tokens");
    expect(formatMcpTokenOverhead(12, 1234)).toBe("12 tools • ~1.2k tokens");
  });
});
