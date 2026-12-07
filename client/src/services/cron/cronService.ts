import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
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

/** REST contract ported from HermesApiService.kt at the pinned Android baseline. */
export class HermesCronService {
  private readonly client: HermesHttpClient;

  constructor(options: CronServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  getCronJobs(profile?: string | null): Promise<CronJob[]> {
    return this.client.request(withProfile("api/cron/jobs", profile));
  }

  getCronJob(id: string): Promise<CronJob> {
    return this.client.request(`api/cron/jobs/${pathId(id)}`);
  }

  pauseCronJob(id: string): Promise<void> {
    return this.client.request(`api/cron/jobs/${pathId(id)}/pause`, { method: "POST" });
  }

  resumeCronJob(id: string): Promise<void> {
    return this.client.request(`api/cron/jobs/${pathId(id)}/resume`, { method: "POST" });
  }

  triggerCronJob(id: string): Promise<void> {
    return this.client.request(`api/cron/jobs/${pathId(id)}/trigger`, { method: "POST" });
  }

  cancelCronJob(id: string): Promise<CronCancelResult> {
    return this.client.request(`api/cron/jobs/${pathId(id)}/cancel`, { method: "POST" });
  }

  deleteCronJob(id: string): Promise<void> {
    return this.client.request(`api/cron/jobs/${pathId(id)}`, { method: "DELETE" });
  }

  getCronBlueprints(): Promise<CronBlueprintListResponse> {
    return this.client.request("api/cron/blueprints");
  }

  getCronDeliveryTargets(): Promise<DeliveryTargetsResponse> {
    return this.client.request("api/cron/delivery-targets");
  }

  createCronJob(body: CreateCronJobRequest): Promise<CronJob> {
    return this.client.request("api/cron/jobs", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  updateCronJob(id: string, body: UpdateCronJobRequest): Promise<CronJob> {
    return this.client.request(`api/cron/jobs/${pathId(id)}`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  instantiateBlueprint(body: InstantiateBlueprintRequest): Promise<CronJob> {
    return this.client.request("api/cron/blueprints/instantiate", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }
}
