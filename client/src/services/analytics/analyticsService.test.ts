import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesAnalyticsService } from "./analyticsService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), {
  status: 200, headers: { "content-type": "application/json" }
});

describe("HermesAnalyticsService", () => {
  it("requests usage and model analytics for the selected window and profile", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ daily: [], by_model: [], by_task: [], totals: {}, period_days: 7, skills: {}, tools: [] }))
      .mockResolvedValueOnce(json({ models: [], totals: {}, period_days: 7 }));
    const service = new HermesAnalyticsService({
      endpoint, authentication: { mode: "cookie" }, profile: "work", fetcher
    });
    await service.getUsage(7);
    await service.getModels(7);
    expect(new URL(String(fetcher.mock.calls[0]![0])).pathname).toBe("/proxy/api/analytics/usage");
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("days")).toBe("7");
    expect(new URL(String(fetcher.mock.calls[0]![0])).searchParams.get("profile")).toBe("work");
    expect(new URL(String(fetcher.mock.calls[1]![0])).pathname).toBe("/proxy/api/analytics/models");
    expect(new URL(String(fetcher.mock.calls[1]![0])).searchParams.get("profile")).toBe("work");
  });
});
