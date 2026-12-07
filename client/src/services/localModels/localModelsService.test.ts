import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesLocalModelsService } from "./localModelsService";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown, status = 200) => new Response(JSON.stringify(value), {
  status, headers: { "content-type": "application/json" }
});

describe("HermesLocalModelsService", () => {
  it("uses the exact status, hardware and jobs routes", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json({ enabled: true, models: [] }))
      .mockResolvedValueOnce(json({ gpuName: "GPU" }))
      .mockResolvedValueOnce(json({ jobs: [] }));
    const service = new HermesLocalModelsService({ endpoint, authentication: { mode: "cookie" }, fetcher });

    await expect(service.getStatus()).resolves.toMatchObject({ enabled: true });
    await expect(service.getHardware()).resolves.toMatchObject({ gpuName: "GPU" });
    await expect(service.getJobs()).resolves.toEqual({ jobs: [] });
    expect(fetcher.mock.calls.map(call => new URL(String(call[0])).pathname)).toEqual([
      "/proxy/api/local-models/status",
      "/proxy/api/local-models/hardware",
      "/proxy/api/local-models/jobs"
    ]);
  });

  it("sends the source-defined jobId body to pause and resume routes", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ ok: true }));
    const service = new HermesLocalModelsService({ endpoint, authentication: { mode: "token", accessToken: "test" }, fetcher });
    await service.pauseDownload("job-1");
    await service.resumeDownload("job-2");
    expect(fetcher.mock.calls.map(call => ({
      path: new URL(String(call[0])).pathname,
      method: call[1]?.method,
      body: JSON.parse(String(call[1]?.body))
    }))).toEqual([
      { path: "/proxy/api/local-models/download/pause", method: "POST", body: { jobId: "job-1" } },
      { path: "/proxy/api/local-models/download/resume", method: "POST", body: { jobId: "job-2" } }
    ]);
  });

  it("preserves a server 404 so the view can report the feature as unavailable", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ error: "not found" }, 404));
    const service = new HermesLocalModelsService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await expect(service.getStatus()).rejects.toMatchObject({ status: 404 });
  });
});
