# Profile lock porting record

## Source baseline

Pinned Android source: `Hy4ri/hermes-mobile@e08fedf5532fecc3ffda0dad072de21c646caefb`.

- `app/src/main/java/com/m57/hermescontrol/profilelock/ProfileLock.kt`
- `app/src/main/java/com/m57/hermescontrol/profilelock/ProfileLockStore.kt`
- `app/src/main/java/com/m57/hermescontrol/profilelock/ProfileLockUi.kt`
- `app/src/main/java/com/m57/hermescontrol/data/ws/WsMethods.kt`

## Current web work

The first isolated porting increment is in:

- `client/src/services/profiles/profileLockPolicy.ts`
- `client/src/services/profiles/profileLockPolicy.test.ts`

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

## Important scope and security boundary

**This is not yet an end-user feature and must not be described as an active lock.**

The current increment contains policy and cryptographic primitives only. It does not yet provide:

- A Profile Lock setup/unlock UI.
- App-start initialization and locked-state restoration.
- Navigation stack enforcement.
- Connection/profile re-homing to the lock target.
- Enforcement at every profile switch, global config mutation and slash-command execution point.
- Full DataScope fencing for in-flight operations.
- Browser security review and end-to-end verification.

The Android source explicitly defines this as a device-local restriction, **not server authorization**. The web port must preserve that warning. Agent tools and server-side access require independent authorization controls.

## Persistence increment completed

The isolated browser adapter is now in `client/src/services/profiles/profileLockStore.ts`:

- No record means the lock is disabled; malformed records and storage read failures fail closed.
- Enabled records require a valid target, 32-byte hash, 16-byte salt and bounded attempt state.
- Writes are read back and validated before success is returned.
- Failed writes attempt to restore the previous record; callers must keep the previous in-memory lock state unless save returns true.
- PINs are never stored; failed-attempt and cooldown fields are persisted with the policy.
- Tests cover reload recovery, corrupt data, unavailable storage, failed writes and read-back mismatch.

This adapter uses browser localStorage, which is readable by same-origin JavaScript. It is a device-local deterrent, not a secure vault or server-side authorization boundary. A same-origin script compromise can bypass it; agent tools and server-side access need independent authorization controls.

## Integration requirements

After persistence is verified, integrate enforcement in the application shell and mutation boundaries. UI hiding alone is insufficient. At minimum, cover profile switching, connection switching, global `config.set`, protected navigation, and slash-command dispatch, while preserving the Android-allowed screens and commands.

## Verification status

- Source behavior inspected at the pinned baseline.
- Pure policy and PIN primitives added with unit tests.
- Browser storage, UI, app enforcement and live Hermes integration: pending.
- No feature-level `IMPLEMENTED`, `TESTED` or `VERIFIED` claim is made by this record.
