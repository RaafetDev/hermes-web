import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type {
  MessagingPlatformsResponse, MessagingPlatformUpdate, MessagingPlatformUpdateResponse,
  MessagingPlatformTestResult, MessagingCatalogInstallResponse,
  TelegramOnboardingStartRequest, TelegramOnboardingStartResponse,
  TelegramOnboardingStatusResponse, TelegramOnboardingApplyRequest, TelegramOnboardingApplyResponse
} from "@hermes-web/shared/types";

export interface MessagingServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}
function pathId(id: string): string {
  if (!id.trim()) throw new TypeError("Messaging platform ID is required");
  return encodeURIComponent(id);
}
/** Dashboard messaging routes from HermesApiService.kt at the pinned Android baseline. */
export class HermesMessagingService {
  private readonly client: HermesHttpClient;
  constructor(private readonly options: MessagingServiceOptions) { this.client = new HermesHttpClient(options); }

  getPlatforms(): Promise<MessagingPlatformsResponse> {
    const query = new URLSearchParams();
    if (this.options.profile) query.set("profile", this.options.profile);
    const suffix = query.toString();
    return this.client.request(`api/messaging/platforms${suffix ? `?${suffix}` : ""}`);
  }
  configurePlatform(id: string, update: MessagingPlatformUpdate): Promise<MessagingPlatformUpdateResponse> {
    return this.client.request(`api/messaging/platforms/${pathId(id)}`, {
      method: "PUT", headers: { "Content-Type": "application/json" }, body: JSON.stringify(update)
    });
  }
  testPlatform(id: string): Promise<MessagingPlatformTestResult> {
    return this.client.request(`api/messaging/platforms/${pathId(id)}/test`, { method: "POST" });
  }
  installCatalogPlatform(name: string): Promise<MessagingCatalogInstallResponse> {
    return this.client.request(`api/messaging/catalog/${pathId(name)}/install`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: "{}"
    });
  }
  startTelegramOnboarding(botName = "Hermes Agent"): Promise<TelegramOnboardingStartResponse> {
    const body: TelegramOnboardingStartRequest = { bot_name: botName };
    return this.client.request("api/messaging/telegram/onboarding/start", {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  }
  getTelegramOnboardingStatus(pairingId: string): Promise<TelegramOnboardingStatusResponse> {
    return this.client.request(`api/messaging/telegram/onboarding/${pathId(pairingId)}`);
  }
  applyTelegramOnboarding(pairingId: string, allowedUserIds: string[]): Promise<TelegramOnboardingApplyResponse> {
    const body: TelegramOnboardingApplyRequest = {
      allowed_user_ids: [...new Set(allowedUserIds)],
      profile: this.options.profile ?? null
    };
    return this.client.request(`api/messaging/telegram/onboarding/${pathId(pairingId)}/apply`, {
      method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body)
    });
  }
  cancelTelegramOnboarding(pairingId: string): Promise<void> {
    return this.client.request(`api/messaging/telegram/onboarding/${pathId(pairingId)}`, { method: "DELETE" });
  }
  restartGateway(): Promise<void> {
    return this.client.request("api/gateway/restart", { method: "POST" });
  }
  disconnectPlatform(id: string, envKeys: string[]): Promise<MessagingPlatformUpdateResponse> {
    return this.configurePlatform(id, {
      enabled: false, clear_env: [...new Set(envKeys)], ...(this.options.profile ? { profile: this.options.profile } : {})
    });
  }
}
