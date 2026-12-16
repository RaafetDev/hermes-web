# Profile lock porting record

## Source baseline

Pinned Android source: `Hy4ri/hermes-mobile@e08fedf5532fecc3ffda0dad072de21c646caefb`.

- `app/src/main/java/com/m57/hermescontrol/profilelock/ProfileLock.kt`
- `app/src/main/java/com/m57/hermescontrol/profilelock/ProfileLockStore.kt`
- `app/src/main/java/com/m57/hermescontrol/profilelock/ProfileLockUi.kt`
- `app/src/main/java/com/m57/hermescontrol/data/ws/WsMethods.kt`

## Current web work

The policy core, persistent adapter and app-shell integration are in:

- `client/src/services/profiles/profileLockPolicy.ts`
- `client/src/services/profiles/profileLockPolicy.test.ts`
- `client/src/services/profiles/profileLockStore.ts`
- `client/src/services/profiles/profileLockStore.test.ts`
- `client/src/services/profiles/profileLockRuntime.ts`
- `client/src/services/profiles/profileLockRuntime.test.ts`
- `client/src/features/profiles/ProfileLockPanel.vue`
- `client/src/App.vue`
- `client/src/features/chat/ChatView.vue`
- `client/src/services/gateway/gatewaySocket.ts`

It ports the source policy constants and pure decision rules:

- PIN length: 4–8 ASCII digits.
- PBKDF2-HMAC-SHA-256 with 120,000 iterations, a random 16-byte salt and a 256-bit result.
- Constant-time byte comparison for the derived PIN hash.
- Five failed attempts trigger a 30-second cooldown.
- Unreadable enabled policy fails closed.
- Connection-profile and server-profile target checks.
- Allowed-while-locked navigation destinations.
- The `config.set` global-scope RPC restriction.
- The Android slash-command allowlist and global-flag restriction.

The implementation uses browser Web Crypto and does not store a plaintext PIN.

## Current integration and remaining scope

The browser app now exposes a setup/unlock panel on Overview, restores the saved policy and exact dashboard endpoint at module initialization, returns to the locked profile before opening the Gateway, blocks protected navigation, dashboard endpoint changes and profile switching, applies the source slash-command allowlist, and rejects global `config.set` at the Gateway transport boundary. Session-scoped config writes remain permitted. Because this web client has one dashboard connection rather than Android's local connection-profile selector, the browser port stores the endpoint as a web-specific connection target extension.

Remaining work before this feature can be called verified:

- Fence every in-flight profile-scoped request and mutation with a DataScope/generation boundary.
- Add browser-level E2E tests for reload restoration, route restrictions, unlock/cooldown UI and profile re-homing.
- Verify lock behavior against a live Hermes Gateway and the pinned Android test cases.
- Review browser threat model and storage recovery behavior.

The Android source explicitly defines this as a device-local restriction, **not server authorization**. Browser localStorage is readable by same-origin JavaScript, so this feature cannot protect against same-origin script compromise. Agent tools and server-side access require independent authorization controls.

## Persistence increment completed

The isolated browser adapter is now in `client/src/services/profiles/profileLockStore.ts`:

- No record means the lock is disabled; malformed records and storage read failures fail closed.
- Enabled records require a valid target, 32-byte hash, 16-byte salt and bounded attempt state.
- Writes are read back and validated before success is returned.
- Failed writes attempt to restore the previous record; callers must keep the previous in-memory lock state unless save returns true.
- PINs are never stored; failed-attempt and cooldown fields are persisted with the policy.
- Tests cover reload recovery, corrupt data, unavailable storage, failed writes and read-back mismatch.

This adapter uses browser localStorage, which is readable by same-origin JavaScript. It is a device-local deterrent, not a secure vault or server-side authorization boundary. A same-origin script compromise can bypass it; agent tools and server-side access need independent authorization controls.

## Verification status

- Source behavior inspected at the pinned baseline.
- Policy/PIN primitives and persistent store have unit tests.
- Setup/unlock UI, app-shell navigation guard, profile-switch guard, slash-command guard and Gateway-level global config guard are implemented.
- Same-origin tabs refresh lock state from storage events; an in-flight profile switch queues re-application of the current locked profile after the switch settles.
- Runtime tests cover persisted-state refresh/removal and ensure failed writes do not publish an in-memory state transition; Gateway tests cover global-versus-session config writes.
- Full DataScope fencing, browser E2E coverage and live Hermes verification remain pending.
- Do not mark this feature `VERIFIED` until those remaining checks pass.
