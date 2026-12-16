# Notifications and background connection port status

**Upstream baseline:** Hermes Mobile 4.5.1, commit `e08fedf5532fecc3ffda0dad072de21c646caefb`.

## Android behavior reviewed

The notification subsystem is not a single toast feature. The reviewed source includes:

- `NotificationDeliveryCoordinator.kt`: durable, scope/enrollment-aware delivery ledger with pending/claimed/posted/suppressed/ambiguous transitions and duplicate suppression.
- `BackgroundConnectionPolicy.kt` and `BackgroundConnectionController.kt`: user-opted background WebSocket lease, pending-reply demand, network/reconnect state and truthful foreground-service notification state.
- `ChatNotificationService.kt`: persistent Android foreground service, background reply completion handling and event collection.
- `ApprovalActionHandler.kt` / receivers: approve/deny actions from notification shade with request/scope/generation validation.
- `DetachedReplyAlerts.kt` and stores: persisted pending replies, recovery and expiry.
- `CronBackgroundAlertMonitor.kt`, `KanbanBackgroundAlertMonitor.kt`, and other gateway monitors: opted-in cron, Kanban and server-request alerts, deduped across reconnects and data scopes.

## Current web behavior

`client/src/App.vue` receives Gateway notification frames and increments foreground event counters, retaining the last event type. It does not post operating-system notifications or persist notification deliveries.

## Platform boundary

A browser tab can receive Gateway events while it is running, but browsers do not guarantee a long-lived WebSocket after the tab is closed. A service worker is not a substitute for Android's persistent foreground service and cannot keep a permanent WebSocket alive. Reliable closed-tab delivery requires a server-side push subscription/delivery API, which is not part of the current Hermes Gateway contract.

## Remaining work

- Optional browser Notification API permission and foreground/hidden-tab notifications.
- Actionable approval notifications with the same stale-request and active-scope protections as Android.
- Durable deduplication and recovery for replies, cron and Kanban events.
- A separately designed authenticated push backend if closed-tab notifications are required.

The feature is therefore PARTIAL. It must not be advertised as background-connected or 24/7 notification delivery.
