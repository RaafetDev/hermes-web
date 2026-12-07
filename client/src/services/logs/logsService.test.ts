import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { logResponseLines, normalizeLogResponse } from "@hermes-web/shared/types";
import { HermesLogsService, type LogsFilters } from "./logsService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesLogsService", () => {
  it("mirrors server filters and injects the active profile", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ lines: ["INFO line"] }));
    const service = new HermesLogsService({ endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher });
    const filters: LogsFilters = { file: "errors", lines: 50, level: "ERROR", component: "gateway" };
    await expect(service.getLogs(filters)).resolves.toEqual(["INFO line"]);
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/logs");
    expect(url.searchParams.get("file")).toBe("errors");
    expect(url.searchParams.get("lines")).toBe("50");
    expect(url.searchParams.get("level")).toBe("ERROR");
    expect(url.searchParams.get("component")).toBe("gateway");
    expect(url.searchParams.get("profile")).toBe("work");
  });

  it("falls back to the legacy logs field and defaults missing collections", () => {
    expect(logResponseLines(normalizeLogResponse({ logs: ["legacy"] }))).toEqual(["legacy"]);
    expect(logResponseLines(normalizeLogResponse({}))).toEqual([]);
  });
});
