# Saved dashboard connections port status

**Upstream baseline:** Hermes Mobile 4.5.1, commit `e08fedf5532fecc3ffda0dad072de21c646caefb`.

## Source evidence

- `ui/connect/ConnectScreen.kt` and `ConnectViewModel.kt`: endpoint entry, validation, auth probe and connection attempt.
- `ui/settings/components/ConnectionSection.kt`: saved endpoint list, current-profile indication, add/edit/delete and switching.
- `data/config/ConnectionProfile.kt`: stable profile ID, name and base URL with legacy host/port migration.
- `data/config/ServerStore.kt` and `ServerStoreState.kt`: persisted connection profile selection and settings.

## Web implementation

- `shared/src/types/connections.ts`: saved connection metadata contract.
- `client/src/services/connections/connectionProfiles.ts`: URL validation/normalization, malformed-record filtering, local persistence, upsert and removal.
- `client/src/services/connections/connectionProfiles.test.ts`: URL safety, invalid persisted records, storage, upsert and removal tests.
- `client/src/features/connections/ConnectionsView.vue`: add/edit/delete/select interface with active endpoint indicator and lock-aware controls.
- `client/src/App.vue`: restore selected endpoint on reload, switch endpoint, tear down the old Gateway/services and re-probe auth.

## Browser security adaptation

The Android client can keep per-profile credentials in platform-protected storage. This web port intentionally stores only profile ID, name and normalized endpoint URL in browser localStorage. It does not persist gateway tokens, passwords or WebSocket tickets. Switching to a different endpoint tears down the prior Gateway connection and requires authentication again. This is a deliberate security boundary, not a claim of exact credential-storage parity.

## Remaining parity

Custom per-connection headers, secure per-profile credential storage, Android's local-network permission prompt, and full Android connection health/status/error presentation remain pending. The saved endpoint manager is implemented, but browser UI/E2E and live multi-server switching verification are still required before this row can be marked complete.
