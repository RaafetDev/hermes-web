export type GatewayNotificationPermission = NotificationPermission | "unsupported";

export interface GatewayNotificationCopy {
  title: string;
  body: string;
  tag: string;
}

/** Browser notifications are opt-in and only useful while the dashboard page is open but hidden. */
export function shouldDeliverGatewayNotification(
  enabled: boolean,
  pageHidden: boolean,
  permission: GatewayNotificationPermission
): boolean {
  return enabled && pageHidden && permission === "granted";
}

export function gatewayNotificationCopy(
  kind: "notification" | "server-request",
  eventType = ""
): GatewayNotificationCopy {
  if (kind === "server-request") {
    return {
      title: "Hermes needs attention",
      body: "A request is waiting in your dashboard.",
      tag: "hermes-server-request"
    };
  }
  const normalized = eventType.toLowerCase();
  if (normalized.includes("approval") || normalized.includes("pairing")) {
    return {
      title: "Hermes needs attention",
      body: "A dashboard action is waiting for you.",
      tag: "hermes-action-required"
    };
  }
  return {
    title: "Hermes update",
    body: "New dashboard activity is available.",
    tag: "hermes-dashboard-activity"
  };
}
