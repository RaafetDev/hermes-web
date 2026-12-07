import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  CreateWebhookRequest,
  DeleteWebhookResponse,
  MessagingPlatformUpdate,
  MessagingPlatformUpdateResponse,
  WebhookSubscription,
  WebhooksResponse
} from "@hermes-web/shared/types";

export interface WebhookServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

function pathName(name: string): string {
  if (!name.trim()) throw new TypeError("Webhook subscription name is required");
  return encodeURIComponent(name);
}

/** REST contract ported from HermesApiService.kt and WebhooksViewModel.kt. */
export class HermesWebhookService {
  private readonly client: HermesHttpClient;

  constructor(options: WebhookServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  getWebhooks(): Promise<WebhooksResponse> {
    return this.client.request("api/webhooks");
  }

  /** The Android screen uses configurePlatform("webhook"), not the legacy enable endpoint. */
  configureWebhookPlatform(enabled: boolean, profile: string): Promise<MessagingPlatformUpdateResponse> {
    const body: MessagingPlatformUpdate = { enabled, profile };
    return this.client.request("api/messaging/platforms/webhook", {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  createWebhook(body: CreateWebhookRequest): Promise<WebhookSubscription> {
    return this.client.request("api/webhooks", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body)
    });
  }

  deleteWebhook(name: string): Promise<DeleteWebhookResponse> {
    return this.client.request(`api/webhooks/${pathName(name)}`, { method: "DELETE" });
  }

  setWebhookEnabled(name: string, enabled: boolean): Promise<void> {
    return this.client.request(`api/webhooks/${pathName(name)}/enabled`, {
      method: "PUT",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ enabled })
    });
  }
}
