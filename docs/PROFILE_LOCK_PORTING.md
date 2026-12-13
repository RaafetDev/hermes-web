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

- A durable browser policy store with checked writes and fail-closed recovery.
- A Profile Lock setup/unlock UI.
- App-start initialization and locked-state restoration.
- Navigation stack enforcement.
- Connection/profile re-homing to the lock target.
- Enforcement at every profile switch, global config mutation and slash-command execution point.
- Full DataScope fencing for in-flight operations.
- Browser security review and end-to-end verification.

The Android source explicitly defines this as a device-local restriction, **not server authorization**. The web port must preserve that warning. Agent tools and server-side access require independent authorization controls.

## Persistence requirements for the next increment

Before exposing setup/unlock controls:

1. Implement an isolated persistent policy store.
2. Treat storage read errors and malformed enabled policies as locked/unreadable.
3. Require a successful durable write before showing lock-enabled or unlocked success.
4. Never persist the PIN itself.
5. Preserve failed-attempt and cooldown state across reloads.
6. Ensure a failed disable write cannot publish an unlocked state.
7. Add tests for corrupt records, unavailable storage, failed commits and reload recovery.

## Integration requirements

After persistence is verified, integrate enforcement in the application shell and mutation boundaries. UI hiding alone is insufficient. At minimum, cover profile switching, connection switching, global `config.set`, protected navigation, and slash-command dispatch, while preserving the Android-allowed screens and commands.

## Verification status

- Source behavior inspected at the pinned baseline.
- Pure policy and PIN primitives added with unit tests.
- Browser storage, UI, app enforcement and live Hermes integration: pending.
- No feature-level `IMPLEMENTED`, `TESTED` or `VERIFIED` claim is made by this record.
