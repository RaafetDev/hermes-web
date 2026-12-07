import { describe, expect, it, vi } from "vitest";
import { mobileGatewayMethods } from "@hermes-web/shared/gateway/methods";
import { HermesBillingService } from "./billingService";

describe("HermesBillingService", () => {
  it("uses the exact upstream billing JSON-RPC methods and parameter names", async () => {
    const sendRpc = vi.fn()
      .mockResolvedValueOnce({ logged_in: true, current: { tier_name: "Plus" }, tiers: [] })
      .mockResolvedValueOnce({ available: true, plan_bar: { fill_fraction: 0.25 } })
      .mockResolvedValueOnce({ ok: true, price: "$20" })
      .mockResolvedValueOnce({ ok: true, status: "cancelled" })
      .mockResolvedValueOnce({ ok: true })
      .mockResolvedValueOnce({ ok: true, status: "upgraded" });
    const service = new HermesBillingService(() => ({ sendRpc } as never));

    await service.getSubscriptionState();
    await service.getUsageBars();
    await service.previewSubscription("plus-monthly");
    await service.changeSubscription(null, true);
    await service.resumeSubscription();
    await service.upgradeSubscription("pro-monthly");

    expect(sendRpc.mock.calls).toEqual([
      [mobileGatewayMethods.SUBSCRIPTION_STATE, {}],
      [mobileGatewayMethods.USAGE_BARS, {}],
      [mobileGatewayMethods.SUBSCRIPTION_PREVIEW, { subscription_type_id: "plus-monthly" }],
      [mobileGatewayMethods.SUBSCRIPTION_CHANGE, { cancel: true }],
      [mobileGatewayMethods.SUBSCRIPTION_RESUME, {}],
      [mobileGatewayMethods.SUBSCRIPTION_UPGRADE, { subscription_type_id: "pro-monthly" }]
    ]);
  });

  it("normalizes the Kotlin wire defaults and preserves opaque tier IDs", async () => {
    const sendRpc = vi.fn().mockResolvedValueOnce({
      ok: true,
      logged_in: true,
      current: { tier_id: "opaque-free-id", tier_name: "Free", cycle_ends_at: "not-a-date" },
      tiers: [{ tier_id: "opaque-free-id", name: "Free", dollars_per_month_display: "$0", tier_order: 1.0 }]
    });
    const service = new HermesBillingService(() => ({ sendRpc } as never));
    const state = await service.getSubscriptionState();
    expect(state?.tiers[0]?.tier_id).toBe("opaque-free-id");
    expect(state?.tiers[0]?.tier_order).toBe(1);
  });
});
