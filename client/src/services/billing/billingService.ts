import { mobileGatewayMethods } from "@hermes-web/shared/gateway/methods";
import {
  normalizeSubscriptionState,
  normalizeUsageBars,
  type SubscriptionChangeResponse,
  type SubscriptionPreviewResponse,
  type SubscriptionResumeResponse,
  type SubscriptionStateResponse,
  type SubscriptionUpgradeResponse,
  type UsageBarsResponse
} from "@hermes-web/shared/types";
import type { HermesGatewaySocket } from "../gateway/gatewaySocket";

type BillingSocket = Pick<HermesGatewaySocket, "sendRpc">;

export class HermesBillingService {
  constructor(private readonly getSocket: () => BillingSocket | null) {}

  private call<T>(method: typeof mobileGatewayMethods[keyof typeof mobileGatewayMethods], params: Record<string, unknown> = {}): Promise<T> {
    const socket = this.getSocket();
    if (!socket) return Promise.reject(new Error("Gateway socket is not connected"));
    return socket.sendRpc<T>(method, params);
  }

  async getSubscriptionState(): Promise<SubscriptionStateResponse | null> {
    return normalizeSubscriptionState(await this.call<unknown>(mobileGatewayMethods.SUBSCRIPTION_STATE));
  }

  async getUsageBars(): Promise<UsageBarsResponse | null> {
    return normalizeUsageBars(await this.call<unknown>(mobileGatewayMethods.USAGE_BARS));
  }

  previewSubscription(subscriptionTypeId: string): Promise<SubscriptionPreviewResponse> {
    return this.call<SubscriptionPreviewResponse>(mobileGatewayMethods.SUBSCRIPTION_PREVIEW, { subscription_type_id: subscriptionTypeId });
  }

  changeSubscription(subscriptionTypeId?: string | null, cancel?: boolean | null): Promise<SubscriptionChangeResponse> {
    const params: Record<string, unknown> = {};
    if (subscriptionTypeId != null) params.subscription_type_id = subscriptionTypeId;
    if (cancel != null) params.cancel = cancel;
    return this.call<SubscriptionChangeResponse>(mobileGatewayMethods.SUBSCRIPTION_CHANGE, params);
  }

  resumeSubscription(): Promise<SubscriptionResumeResponse> {
    return this.call<SubscriptionResumeResponse>(mobileGatewayMethods.SUBSCRIPTION_RESUME);
  }

  upgradeSubscription(subscriptionTypeId: string): Promise<SubscriptionUpgradeResponse> {
    return this.call<SubscriptionUpgradeResponse>(mobileGatewayMethods.SUBSCRIPTION_UPGRADE, { subscription_type_id: subscriptionTypeId });
  }
}
