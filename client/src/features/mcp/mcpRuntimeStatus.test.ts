import { describe, expect, it } from "vitest";
import { decodeMcpRuntimeStatus, mcpHealthLabel, resolveMcpHealthStatus } from "./mcpRuntimeStatus";

describe("decodeMcpRuntimeStatus", () => {
  it("decodes runtime rows including needs_auth without requiring error text", () => {
    const rows = decodeMcpRuntimeStatus({
      servers: [{
        name: " docs ", transport: "http", tools: 3, connected: false, disabled: false,
        status: "failed", source: "config", plugin: null, needs_auth: true
      }],
      checked_at: 1710000000
    });
    expect(rows?.get("docs")).toEqual({
      name: "docs", transport: "http", tools: 3, connected: false, disabled: false,
      status: "failed", source: "config", plugin: null, needsAuth: true
    });
  });

  it("defaults omitted fields and skips malformed rows", () => {
    const rows = decodeMcpRuntimeStatus({
      servers: [null, { transport: "stdio" }, { name: " " }, {
        name: "files", connected: "true", tools: "4", needs_auth: false
      }]
    });
    expect(rows?.size).toBe(1);
    expect(rows?.get("files")).toEqual({
      name: "files", transport: null, tools: 0, connected: false, disabled: false,
      status: null, source: null, plugin: null, needsAuth: false
    });
  });

  it("keeps empty snapshots distinct from malformed responses and last duplicate row wins", () => {
    expect(decodeMcpRuntimeStatus({ checked_at: 1 })).toBeNull();
    expect(decodeMcpRuntimeStatus({ servers: [] })?.size).toBe(0);
    const rows = decodeMcpRuntimeStatus({ servers: [{ name: "same", status: "failed" }, { name: "same", status: "connected", connected: true }] });
    expect(rows?.get("same")?.status).toBe("connected");
  });
});

describe("resolveMcpHealthStatus", () => {
  const runtime = (status: string, extra: Record<string, unknown> = {}) => ({
    name: "server", transport: null, tools: 0, connected: false, disabled: false,
    status, source: null, plugin: null, needsAuth: false, ...extra
  });

  it("prioritizes testing and authoritative runtime status over stale REST/test state", () => {
    expect(resolveMcpHealthStatus(true, { ok: false, tools: [] }, runtime("connected", { connected: true }), null, null)).toBe("testing");
    expect(resolveMcpHealthStatus(false, { ok: false, error: "failed", tools: [] }, runtime("connected", { connected: true }), null, null)).toBe("healthy");
  });

  it("maps auth, connection, disabled, failure and lazy states exactly", () => {
    expect(resolveMcpHealthStatus(false, null, runtime("failed", { needsAuth: true }), null, null)).toBe("auth_required");
    expect(resolveMcpHealthStatus(false, null, runtime("connecting"), null, null)).toBe("connecting");
    expect(resolveMcpHealthStatus(false, null, runtime("disabled"), null, null)).toBe("disconnected");
    expect(resolveMcpHealthStatus(false, null, runtime("failed"), null, null)).toBe("error");
    expect(resolveMcpHealthStatus(false, null, runtime("lazy"), null, null)).toBe("not_connected");
  });

  it("uses legacy test/error/status inference only when no runtime row exists", () => {
    expect(resolveMcpHealthStatus(false, { ok: true, tools: [] }, null, null, null)).toBe("healthy");
    expect(resolveMcpHealthStatus(false, { ok: false, error: "OAuth token expired", tools: [] }, null, null, null)).toBe("auth_required");
    expect(resolveMcpHealthStatus(false, null, null, null, "invalid token")).toBe("auth_required");
    expect(resolveMcpHealthStatus(false, null, null, "running", null)).toBe("healthy");
    expect(resolveMcpHealthStatus(false, null, null, "failed", null)).toBe("error");
    expect(resolveMcpHealthStatus(false, null, null, null, null)).toBe("unknown");
  });

  it("provides source-matched labels", () => {
    expect(mcpHealthLabel("not_connected")).toBe("Not connected");
    expect(mcpHealthLabel("unknown", "configured")).toBe("configured");
  });
});
