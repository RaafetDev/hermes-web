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

`client/src/App.vue` currently provides:

- Foreground Gateway event counters and the last observed event type.
- An explicit opt-in control that requests browser Notification API permission from a user gesture and persists the enabled preference locally.
- Notifications only while the page is hidden, the feature is enabled, and browser permission is granted.
- Generic privacy-safe notification text; message contents and prompt text are not copied into OS notifications.
- A click action that focuses the dashboard window.

The delivery policy and notification-copy behavior are covered by `browserNotifications.test.ts`. Unsupported browsers and denied permission do not attempt delivery. Browser/OS delivery failures are caught without disrupting Gateway event handling.

## Platform boundary

These notifications are best-effort while the dashboard page remains open and its Gateway connection is alive. Browsers do not guarantee a long-lived WebSocket after the tab is closed. A service worker is not a substitute for Android's persistent foreground service and cannot keep a permanent WebSocket alive. Reliable closed-tab delivery requires a server-side push subscription/delivery API, which is not part of the current Hermes Gateway contract.

## Remaining work

- Actionable approval notifications with the same stale-request and active-scope protections as Android.
- Durable deduplication and recovery for replies, cron and Kanban events across reconnects and profile changes.
- Android-style persistent background connection/service behavior, which is not available to a normal web page.
- A separately designed authenticated push backend if closed-tab notifications are required.

The feature is therefore PARTIAL. It must not be advertised as background-connected or 24/7 notification delivery.
