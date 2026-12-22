# Browser platform parity gaps

## Android AppLock — blocked for exact parity

The Android AppLock is an operating-system-integrated privacy boundary, not just a PIN dialog. Its source uses:

- BiometricPrompt or Android device-credential confirmation for enable/disable/unlock.
- `WindowManager.LayoutParams.FLAG_SECURE` to block screenshots and screen recording.
- Activity lifecycle and screen-off events to cover or relock the app after configured timeouts.
- A cold-start locked gate that does not compose private content until authentication.
- A native-window visibility boundary that hides dialogs, popups, menus and other app-owned windows while locked.

A normal web page cannot reliably suppress OS screenshots/screen recording, control the Android task switcher, observe all device-lock events, or prevent browser-managed overlays from exposing content. WebAuthn/passkeys can provide user verification after a gesture, but they are not equivalent to Android device-credential policy or `FLAG_SECURE`.

The web app's existing profile lock is a separate, narrower feature. It must not be described as a full port of Android AppLock. Exact parity remains BLOCKED unless the product accepts a documented browser-specific security model instead of claiming the same guarantees.

## Notifications/background service — partial

See [NOTIFICATIONS_PORT_STATUS.md](./NOTIFICATIONS_PORT_STATUS.md). A browser tab can display foreground notifications with permission, but it cannot guarantee the persistent background WebSocket and OS-level foreground service that Android provides. Closed-tab delivery needs an authenticated push backend.
