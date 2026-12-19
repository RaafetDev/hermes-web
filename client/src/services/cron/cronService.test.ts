import { describe, expect, it, vi } from "vitest";
import { ServerEndpoint } from "../network/serverEndpoint";
import { HermesCronService } from "./cronService";
import { cronJobDisplayState, cronJobIsRunInFlight, cronJobLastRunStatus, cronJobNextRunTime, cronJobScheduleText } from "@hermes-web/shared/types";

const endpoint = ServerEndpoint.parse("https://dashboard.test/proxy/");
const json = (value: unknown) => new Response(JSON.stringify(value), { status: 200, headers: { "content-type": "application/json" } });

describe("HermesCronService", () => {
  it("uses the exact list endpoint and optional profile query", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json([]));
    const service = new HermesCronService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.getCronJobs("work profile");
    const url = new URL(String(fetcher.mock.calls[0]![0]));
    expect(url.pathname).toBe("/proxy/api/cron/jobs");
    expect(url.searchParams.get("profile")).toBe("work profile");
  });

  it("hydrates only the matching endpoint/profile cache and invalidates after mutations", async () => {
    const jobs = [{ id: "cache-job", name: "Cached job" }];
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(json(jobs))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesCronService({
      endpoint, authentication: { mode: "cookie" }, profile: "cache-work", fetcher
    });
    await expect(service.getCronJobs()).resolves.toEqual(jobs);
    expect(service.getCachedCronJobs()).toEqual(jobs);

    const otherProfile = new HermesCronService({
      endpoint, authentication: { mode: "cookie" }, profile: "cache-personal", fetcher
    });
    expect(otherProfile.getCachedCronJobs()).toBeNull();

    await service.pauseCronJob("cache-job");
    expect(service.getCachedCronJobs()).toBeNull();
  });

  it("maps pause, resume, trigger, cancel and delete to the upstream HTTP methods and paths", async () => {
    const fetcher = vi.fn<typeof fetch>()
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }))
      .mockResolvedValueOnce(json({ cancelled: false, detail: "No run in flight" }))
      .mockResolvedValueOnce(new Response(null, { status: 204 }));
    const service = new HermesCronService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.pauseCronJob("job/with slash");
    await service.resumeCronJob("job/with slash");
    await service.triggerCronJob("job/with slash");
    await expect(service.cancelCronJob("job/with slash")).resolves.toMatchObject({ cancelled: false });
    await service.deleteCronJob("job/with slash");
    const calls = fetcher.mock.calls.map(([url, init]) => ({ url: new URL(String(url)), method: init?.method ?? "GET" }));
    expect(calls.map(({ url, method }) => [url.pathname, method])).toEqual([
      ["/proxy/api/cron/jobs/job%2Fwith%20slash/pause", "POST"],
      ["/proxy/api/cron/jobs/job%2Fwith%20slash/resume", "POST"],
      ["/proxy/api/cron/jobs/job%2Fwith%20slash/trigger", "POST"],
      ["/proxy/api/cron/jobs/job%2Fwith%20slash/cancel", "POST"],
      ["/proxy/api/cron/jobs/job%2Fwith%20slash", "DELETE"]
    ]);
  });

  it("sends the exact nested updates envelope for PUT", async () => {
    const fetcher = vi.fn<typeof fetch>().mockResolvedValue(json({ id: "job-1", name: "Job" }));
    const service = new HermesCronService({ endpoint, authentication: { mode: "cookie" }, fetcher });
    await service.updateCronJob("job-1", { updates: { enabled: false, schedule: "0 9 * * *" } });
    expect(fetcher.mock.calls[0]![1]?.method).toBe("PUT");
    expect(JSON.parse(String(fetcher.mock.calls[0]![1]?.body))).toEqual({ updates: { enabled: false, schedule: "0 9 * * *" } });
  });

  it("does not fabricate cron state labels for unknown server values", () => {
    expect(cronJobDisplayState("scheduled")).toBe("active");
    expect(cronJobDisplayState("completed")).toBe("completed");
    expect(cronJobDisplayState("error")).toBe("error");
    expect(cronJobDisplayState("future-state-from-server")).toBe("paused");
  });

  it("mirrors the upstream live-execution and status fallback helpers", () => {
    expect(cronJobIsRunInFlight({ id: "1", name: "A", live_execution: { status: "queued" } })).toBe(true);
    expect(cronJobIsRunInFlight({ id: "2", name: "B", latest_execution: { status: "RUNNING" } })).toBe(true);
    expect(cronJobIsRunInFlight({ id: "3", name: "C" })).toBe(false);
    expect(cronJobLastRunStatus({ id: "4", name: "D", last_status: "success" })).toBe("success");
    expect(cronJobNextRunTime({ id: "5", name: "E", next_run_at: "tomorrow" })).toBe("tomorrow");
    expect(cronJobScheduleText({ id: "6", name: "F", schedule: { display: "0 9 * * *" } })).toBe("0 9 * * *");
    expect(cronJobScheduleText({ id: "7", name: "G", schedule: 12345 })).toBe("12345");
  });
});
