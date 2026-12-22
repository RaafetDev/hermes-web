import { describe, expect, it } from "vitest";
import { gatewayNotificationCopy, shouldDeliverGatewayNotification } from "./browserNotifications";

describe("browser notification policy", () => {
  it("delivers only when enabled, the page is hidden and permission is granted", () => {
    expect(shouldDeliverGatewayNotification(true, true, "granted")).toBe(true);
    expect(shouldDeliverGatewayNotification(false, true, "granted")).toBe(false);
    expect(shouldDeliverGatewayNotification(true, false, "granted")).toBe(false);
    expect(shouldDeliverGatewayNotification(true, true, "denied")).toBe(false);
    expect(shouldDeliverGatewayNotification(true, true, "unsupported")).toBe(false);
  });

  it("uses generic notification copy without exposing message content", () => {
    expect(gatewayNotificationCopy("server-request")).toEqual({
      title: "Hermes needs attention",
      body: "A request is waiting in your dashboard.",
      tag: "hermes-server-request"
    });
    expect(gatewayNotificationCopy("notification", "pairing.changed").body).toBe("A dashboard action is waiting for you.");
    expect(gatewayNotificationCopy("notification", "chat.message").body).toBe("New dashboard activity is available.");
  });
});
