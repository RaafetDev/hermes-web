import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import {
  normalizePairingResponse,
  type PairingApproveRequest,
  type PairingResponse,
  type PairingRevokeRequest
} from "@hermes-web/shared/types";

export interface PairingServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

const responseCache = new WeakMap<HermesPairingService, PairingResponse>();

export function getCachedPairing(service: HermesPairingService): PairingResponse | null {
  return responseCache.get(service) ?? null;
}

export function setCachedPairing(service: HermesPairingService, response: PairingResponse): void {
  responseCache.set(service, response);
}

export class HermesPairingService {
  private readonly client: HermesHttpClient;

  constructor(
    private readonly options: PairingServiceOptions
  ) {
    this.client = new HermesHttpClient(options);
  }

  getPairing(): Promise<PairingResponse> {
    return this.client.request<unknown>("api/pairing").then(normalizePairingResponse);
  }

  approvePairing(platform: string, requestId: string): Promise<void> {
    const body: PairingApproveRequest = {
      platform,
      request_id: requestId,
      profile: this.options.profile ?? null
    };
    return this.client.request("api/pairing/approve", { method: "POST", body: JSON.stringify(body) });
  }

  revokePairing(platform: string, userId: string): Promise<void> {
    const body: PairingRevokeRequest = {
      platform,
      user_id: userId,
      profile: this.options.profile ?? null
    };
    return this.client.request("api/pairing/revoke", { method: "POST", body: JSON.stringify(body) });
  }

  clearPendingPairing(): Promise<void> {
    return this.client.request("api/pairing/clear-pending", { method: "POST" });
  }
}
