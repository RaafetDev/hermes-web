# Platform differences: Android to web

This document records capabilities declared or used by the upstream Android application and the corresponding web-platform constraints. A web substitute is not considered equivalent unless its behavior is tested.

| Android capability | Upstream evidence | Web mapping | Parity |
|---|---|---|---|
| Native foreground services and persistent background connection | `AndroidManifest.xml`, `notification/BackgroundConnectionController.kt`, `notification/ForegroundServiceLifecycle.kt` | Active-page Gateway socket and optional browser Notification API while the page remains open; no persistent background socket or closed-tab push delivery is implemented | PARTIAL / BLOCKED pending separate push architecture |
| Actionable Android notifications | `notification/ChatNotificationService.kt`, notification receivers | Generic privacy-safe browser notifications; click focuses the dashboard. No equivalent approval/inline-reply action receivers or durable Android delivery ledger | PARTIAL |
| Native OAuth callback listener | `ui/authlogin/GatewayAuth.kt`, `data/remote/NativeLogin.kt` | Upstream native PKCE flow requires a one-shot loopback HTTP listener at `127.0.0.1:<ephemeral-port>`; ordinary browser JavaScript cannot bind this listener | BLOCKED for standard browser build |
| Voice interaction service | `assistant/AssistantService.kt`, `AssistantSessionService.kt`, manifest | Web Speech API and media capture during an active browser session | NOT EQUIVALENT |
| Android share intents | `share/ShareTargetActivity.kt`, manifest | PWA `/share-target` service-worker handler stages text/files in IndexedDB; browser support and install mode vary | PARTIAL |
| Launcher shortcuts | `shortcuts/*`, manifest shortcut metadata | PWA shortcuts on supported installed browsers | PARTIAL |
| Quick Settings tile | `tile/NewChatTileService.kt`, manifest | No standard browser equivalent | UNAVAILABLE |
| Biometric app lock | `applock/*`, manifest `USE_BIOMETRIC` | WebAuthn/platform authenticator may gate a web session, but is not equivalent to Android BiometricPrompt or secure-window behavior | NOT EQUIVALENT |
| Device-local agent display name | `data/local/AgentDisplayName.kt`, `ui/profiles/AgentNameDialog.kt`, `ui/profiles/ProfilesScreen.kt`, `ui/profiles/ProfilesViewModel.kt` | No equivalent connection/profile-scoped browser preference or chat-shell label is implemented yet | NOT IMPLEMENTED; source contract analyzed, web port pending |
| Profile PIN lock | `profilelock/ProfileLock.kt`, `ProfileLockStore.kt`, `ProfileLockUi.kt` | Browser-local PBKDF2 PIN policy in Web Storage, shell/profile/endpoint restrictions, slash-command allowlist and shared Gateway `config.set` guard | PARTIAL; browser-local only, not server authorization; full DataScope and browser E2E coverage remain pending |
| Encrypted preferences and SQLCipher Room database | `data/local/*`, app dependencies | IndexedDB/Storage APIs do not provide the same encryption boundary; use server-side secrets and carefully designed WebCrypto where appropriate | NOT EQUIVALENT |
| Custom CA trust and client certificates | `data/remote/ServerTrust.kt`, `ClientCertificates.kt`, manifest network security config | Browser trust is controlled by browser/OS; arbitrary per-app CA stores and client certificate selection are not generally exposed to JavaScript | BLOCKED / server bridge investigation |
| SSH tunnels | `data/tunnel/*` | Browsers cannot open raw SSH sockets; a separately secured server-side tunnel could be considered | NOT DIRECTLY AVAILABLE |
| Local-network access | `AndroidManifest.xml` local-network permission and `data/remote/LocalNetwork.kt` | Browser private-network restrictions, secure-context rules and permission prompts vary; no silent LAN discovery assumption | PARTIAL |
| Android Dynamic Color | `theme/Theme.kt` | Browser cannot extract Android wallpaper palette; keep explicit presets and system light/dark preference | UNAVAILABLE as exact parity |
| App self-update / APK installation | manifest `REQUEST_INSTALL_PACKAGES`, update packages | Web deployments update through the hosting environment; no APK install flow | NOT APPLICABLE |

## Security decisions

- Never move Android-stored passwords, tokens, client private keys or vault secrets into browser localStorage as a shortcut.
- Any Node-side bridge must authenticate the browser session, enforce CSRF/origin protections, validate destinations against SSRF, and redact credentials from logs.
- Do not silently replace certificate validation with insecure TLS or disable certificate checks.
- A server-side SSH tunnel or certificate bridge is a separate privileged service and must be opt-in, threat-modelled and documented.
- Browser notification, voice and PWA support must be feature-detected and must degrade honestly.

## Status semantics

- **PARTIAL:** a browser feature may cover part of the user-facing workflow, with platform-dependent behavior.
- **NOT EQUIVALENT:** a browser API exists but does not preserve the Android security/lifecycle contract.
- **UNAVAILABLE:** no standard browser capability offers the Android feature.
- **BLOCKED:** a secure implementation requires further architecture and threat-model work.

## Confirmed browser implementation details

The following describes the inspected web branch, not an aspirational target:

### Notifications and background connection

- `client/src/App.vue` consumes Gateway events from the active page connection and may request a browser notification only when the page is hidden, notifications are enabled, and browser permission is granted.
- `client/src/services/notifications/browserNotifications.ts` produces generic text and tags; it intentionally does not place prompt or message contents in operating-system notification text.
- Clicking a browser notification focuses the dashboard window. The current implementation does not expose Android-style approval/deny or inline-reply actions.
- `docs/NOTIFICATIONS_PORT_STATUS.md` records the Android delivery coordinator, foreground-service and background monitor source files, as well as the remaining web gaps.
- The web behavior is best-effort while the page remains open and its Gateway connection remains alive. A service worker does not keep a permanent WebSocket alive and is not an Android foreground service. There is no authenticated closed-tab push backend in the current implementation.

### Voice notes

- The pinned Android `ui/chat/VoiceNoteRecorder.kt` uses MPEG-4/AAC, 16 kHz mono, 32 kbit/s, a 500 ms minimum duration and a 120 s maximum duration; its amplitude value comes from Android `MediaRecorder.maxAmplitude`.
- The web composer uses browser media capture and browser-specific recording capabilities. `client/src/services/audio/audioService.ts` submits a base64 data URL to `api/audio/transcribe` and rejects payloads above 25 MiB.
- The web hold-to-talk interaction uses a 600 ms hold, release-to-transcribe, upward lock, leftward cancel and a 14-sample microphone-level meter. Gesture and meter helpers have deterministic unit tests.
- **Not equivalent yet:** supported MIME types, codec/container, amplitude scale, permission UI, haptics, pointer-event behavior and real-device recording reliability differ by browser and device. The current tests do not prove full browser/device or live transcription parity.

### PWA share target and offline shell

- `client/public/service-worker.js` handles `POST /share-target`, stages text and files in the origin-scoped share inbox, and redirects to the app. Its current bounds are 8 files, 10 MiB per file and 20 MiB total.
- The service worker caches the application shell and selected static assets and can return the cached root page after a failed navigation. API and proxy requests are excluded from the static cache path.
- This is not Android intent dispatch, and cached shell availability is not offline Gateway/API operation. Browser and installed-PWA support varies.

### Browser storage and LAN access

- Chat outbox receipts and attachment Blob snapshots use origin-scoped IndexedDB. The current web implementation does not encrypt this data; same-origin script execution can read it. It is not equivalent to Android encrypted preferences or SQLCipher-backed storage and must not be described as a secure vault.
- Android's manifest declares `INTERNET`, `ACCESS_NETWORK_STATE`, `ACCESS_LOCAL_NETWORK`, `POST_NOTIFICATIONS`, `RECORD_AUDIO`, and foreground-service permissions. Browser applications instead operate under browser origin, secure-context, permission, mixed-content, CORS and private-network rules. The Android permission model cannot be copied into browser JavaScript.

## Live voice mode: browser adaptation status

Live Voice Mode was introduced after the pinned baseline in upstream commit `856007f0288096382819d7afe370ec45daa8b3cc` (2026-12-15). The Android implementation includes microphone capture, foreground call service, lock-screen call controls, audio routing, four vendor transports, transcript/caption state and delegation back into Hermes chat. Browser media capture and WebRTC/WebSocket APIs can cover parts of the transport, but a browser cannot guarantee Android-style background microphone operation, lock-screen controls, audio focus routing or foreground-service lifetime. The feature is not yet ported in this web repository; see the upstream impact section in `UPSTREAM_SYNC.md`.

## Arabic and English localization

- The shell now exposes an explicit English/Arabic locale selector and persists the choice under `hermes-locale`.
- The locale catalog currently translates primary navigation, active-view titles, sidebar project/port-status copy, Overview appearance controls, saved Connections, Profile Lock setup/status copy, the five-step Profile Builder workflow, and the Profiles management screen and its dialogs. `ConnectionsView.test.ts`, `ProfileLockPanel.test.ts`, `ProfileBuilderView.test.ts`, and `ProfilesView.test.ts` cover representative Arabic flows. The document language is updated with the selected locale.
- Text direction remains a separate user preference (`hermes-direction`); choosing Arabic does not silently force RTL, and choosing English does not silently force LTR. This preserves the existing explicit direction control.
- Most other feature screens and workflows are still English-only. This is an incremental localization foundation, not a complete Arabic translation of Hermes Web.
- The locale catalog has unit tests for key coverage, translated labels and title fallback. `ConnectionsView.test.ts` checks the Arabic saved-connection form and its primary actions; `ProfileLockPanel.test.ts` checks English and Arabic lock setup labels and the device-local security warning. Browser-level locale persistence and full RTL visual regression remain outstanding.

## Verification boundary

The current unit and CI suites verify selected policy helpers, protocol contracts, build output and service logic. They do **not** prove reliable background delivery after the tab is closed, live interoperability with a real Hermes Dashboard/Gateway, equivalent microphone codecs or recording quality across devices, full Android touch/haptic/accessibility/navigation parity, share-target behavior across all supported browsers, or complete offline application behavior.

Keep affected features at PARTIAL (or the more specific status in `FEATURE_PARITY.md`) until the missing platform-specific tests are performed. Never upgrade a status based only on the presence of a screen or browser API call.
