import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import { CronJobsCache } from "./cronJobsCache";
import type {
  CronBlueprintListResponse,
  CronCancelResult,
  CronJob,
  CreateCronJobRequest,
  DeliveryTargetsResponse,
  InstantiateBlueprintRequest,
  UpdateCronJobRequest
} from "@hermes-web/shared/types";

export interface CronServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

function pathId(id: string): string {
  if (!id.trim()) throw new TypeError("Cron job ID is required");
  return encodeURIComponent(id);
}

function withProfile(path: string, profile?: string | null): string {
  if (profile == null) return path;
  const query = new URLSearchParams({ profile });
  return `${path}?${query.toString()}`;
}

const cronJobsCache = new CronJobsCache<CronJob[]>({ maxCapacity: 50, ttlMs: 5 * 60 * 1000 });

/** REST contract ported from HermesApiService.kt at the pinned Android baseline. */
export class HermesCronService {
  private readonly client: HermesHttpClient;
  private readonly cacheScope: string;
  private readonly profile: string | null;

  constructor(options: CronServiceOptions) {
    this.client = new HermesHttpClient(options);
    this.profile = options.profile ?? null;
    this.cacheScope = options.endpoint.baseUrl.toString();
  }

  private cacheKey(profile?: string | null): string {
    const scopedProfile = profile === undefined ? this.profile : profile;
    return `${this.cacheScope}::${scopedProfile ?? "<unscoped>"}`;
  }

  getCachedCronJobs(profile?: string | null): CronJob[] | null {
    const cached = cronJobsCache.get(this.cacheKey(profile));
    return cached ? [...cached] : null;
  }

  getCronJobs(profile?: string | null): Promise<CronJob[]> {
    return this.client.request<CronJob[]>(withProfile("api/cron/jobs", profile)).then(jobs => {
      cronJobsCache.put(this.cacheKey(profile), [...jobs]);
      return jobs;
    });
  }

  private invalidateJobsCache(): void {
    cronJobsCache.remove(this.cacheKey());
  }

  getCronJob(id: string): Promise<CronJob> {
    return this.client.request(`api/cron/jobs/${pathId(id)}`);
  }

  pauseCronJob(id: string): Promise<void> {
    return this.client.request(`api/cron/jobs/${pathId(id)}/pause`, { method: "POST" }).then(result => { this.invalidateJobsCache(); return result; });
  }

  resumeCronJob(id: string): Promise<void> {
    return this.client.request(`api/cron/jobs/${pathId(id)}/resume`, { method: "POST" }).then(result => { this.invalidateJobsCache(); return result; });
  }

  triggerCronJob(id: string): Promise<void> {
    return this.client.request(`api/cron/jobs/${pathId(id)}/trigger`, { method: "POST" }).then(result => { this.invalidateJobsCache(); return result; });
  }

  cancelCronJob(id: string): Promise<CronCancelResult> {
    return this.client.request<CronCancelResult>(`api/cron/jobs/${pathId(id)}/cancel`, { method: "POST" }).then(result => { this.invalidateJobsCache(); return result; });
  }

  deleteCronJob(id: string): Promise<void> {
    return this.client.request(`api/cron/jobs/${pathId(id)}`, { method: "DELETE" }).then(result => { this.invalidateJobsCache(); return result; });
  }

  getCronBlueprints(): Promise<CronBlueprintListResponse> {
    return this.client.request("api/cron/blueprints");
  }

  getCronDeliveryTargets(): Promise<DeliveryTargetsResponse> {
    return this.client.request("api/cron/delivery-targets");
  }

  createCronJob(body: CreateCronJobRequest): Promise<CronJob> {
    return this.client.request<CronJob>("api/cron/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(result => { this.invalidateJobsCache(); return result; });
  }

  updateCronJob(id: string, body: UpdateCronJobRequest): Promise<CronJob> {
    return this.client.request<CronJob>(`api/cron/jobs/${pathId(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(result => { this.invalidateJobsCache(); return result; });
  }

  instantiateBlueprint(body: InstantiateBlueprintRequest): Promise<CronJob> {
    return this.client.request<CronJob>("api/cron/blueprints/instantiate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    }).then(result => { this.invalidateJobsCache(); return result; });
  }
}
