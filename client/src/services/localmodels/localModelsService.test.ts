import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesLocalModelsService } from "./localModelsService";
import { normalizeLocalModelJob } from "@hermes-web/shared/types";

const endpoint = ServerEndpoint.parse("https://dashboard.test/base/");
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });

describe("HermesLocalModelsService", () => {
  it("uses exact gateway-global local-model routes and request bodies", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ runtimeInstalled: true, serverRunning: true, models: [{ id: "qwen.gguf", sizeBytes: 1024 }] }))
      .mockResolvedValueOnce(json({ gpuName: "RTX", vramTotalBytes: 4096 }))
      .mockResolvedValueOnce(json({ jobs: [{ jobId: "job-1", status: "paused", canResume: true }] }))
      .mockResolvedValueOnce(json({ ok: true, paused: true }))
      .mockResolvedValueOnce(json({ ok: true, resumed: true }));
    const service = new HermesLocalModelsService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.getStatus();
    await service.getHardware();
    await service.getJobs();
    await service.pauseDownload("job-1");
    await service.resumeDownload("job-1");
    expect(fetcher.mock.calls.map(([input, init]) => {
      const url = new URL(String(input));
      return [url.pathname, url.search, init?.method ?? "GET", init?.body ? JSON.parse(String(init.body)) : null];
    })).toEqual([
      ["/base/api/local-models/status", "", "GET", null],
      ["/base/api/local-models/hardware", "", "GET", null],
      ["/base/api/local-models/jobs", "", "GET", null],
      ["/base/api/local-models/download/pause", "", "POST", { jobId: "job-1" }],
      ["/base/api/local-models/download/resume", "", "POST", { jobId: "job-1" }]
    ]);
  });

  it("rejects blank job IDs before sending a mutation", async () => {
    const fetcher = vi.fn<typeof fetch>();
    const service = new HermesLocalModelsService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.pauseDownload(" ")).rejects.toThrow("job ID is required");
    await expect(service.resumeDownload("")).rejects.toThrow("job ID is required");
    expect(fetcher).not.toHaveBeenCalled();
  });
});

describe("local model DTO normalization", () => {
  it("classifies running and paused jobs as active", () => {
    expect(normalizeLocalModelJob({ jobId: "a", status: "running" }).isActive).toBe(true);
    expect(normalizeLocalModelJob({ jobId: "b", status: "paused" }).isActive).toBe(true);
    expect(normalizeLocalModelJob({ jobId: "c", status: "done" }).isActive).toBe(false);
  });
});
