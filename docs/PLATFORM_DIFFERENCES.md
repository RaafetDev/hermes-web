# Platform differences: Android to web

This document records capabilities declared or used by the upstream Android application and the corresponding web-platform constraints. A web substitute is not considered equivalent unless its behavior is tested.

| Android capability | Upstream evidence | Web mapping | Parity |
|---|---|---|---|
| Native foreground services and persistent background connection | `AndroidManifest.xml`, `notification/BackgroundConnectionController.kt`, `notification/ForegroundServiceLifecycle.kt` | Active-tab socket plus optional Web Push/service worker and a server-side push sender | PARTIAL / BLOCKED pending design |
| Actionable Android notifications | `notification/ChatNotificationService.kt`, notification receivers | Browser notifications and notification actions where supported; support varies by browser/OS | PARTIAL |
| Native OAuth callback listener | `ui/authlogin/GatewayAuth.kt`, `data/remote/NativeLogin.kt` | Upstream native PKCE flow requires a one-shot loopback HTTP listener at `127.0.0.1:<ephemeral-port>`; ordinary browser JavaScript cannot bind this listener | BLOCKED for standard browser build |
| Voice interaction service | `assistant/AssistantService.kt`, `AssistantSessionService.kt`, manifest | Web Speech API and media capture during an active browser session | NOT EQUIVALENT |
| Android share intents | `share/ShareTargetActivity.kt`, manifest | Web Share API and file input/drop upload | PARTIAL |
| Launcher shortcuts | `shortcuts/*`, manifest shortcut metadata | PWA shortcuts on supported installed browsers | PARTIAL |
| Quick Settings tile | `tile/NewChatTileService.kt`, manifest | No standard browser equivalent | UNAVAILABLE |
| Biometric app lock | `applock/*`, manifest `USE_BIOMETRIC` | WebAuthn/platform authenticator may gate a web session, but is not equivalent to Android BiometricPrompt or secure-window behavior | NOT EQUIVALENT |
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

## Live voice mode: browser adaptation status

Live Voice Mode was introduced after the pinned baseline in upstream commit `856007f0288096382819d7afe370ec45daa8b3cc` (2026-12-15). The Android implementation includes microphone capture, foreground call service, lock-screen call controls, audio routing, four vendor transports, transcript/caption state and delegation back into Hermes chat. Browser media capture and WebRTC/WebSocket APIs can cover parts of the transport, but a browser cannot guarantee Android-style background microphone operation, lock-screen controls, audio focus routing or foreground-service lifetime. The feature is not yet ported in this web repository; see the upstream impact section in `UPSTREAM_SYNC.md`.
