# System screen porting record

**Pinned source:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

## Implemented slice

The current web slice covers the upstream Host and Gateway sections plus Portal and the Curator pause/resume workflow. The first three are read-only; curator pause/resume is a source-backed mutation:

- `GET /api/system/stats`
- `GET /api/status`
- `GET /api/hermes/update/check?force={boolean}`\n- `GET /api/credentials/pool`, `POST /api/credentials/pool`, and `DELETE /api/credentials/pool/{provider}/{index}`\n- `GET /api/portal`\n- `GET /api/curator`\n- `PUT /api/curator/paused` with `{paused}`\n- `POST /api/gateway/start`, `POST /api/gateway/stop`, and `POST /api/gateway/restart`\n- `GET /api/gateway/migrate/plan` and `POST /api/gateway/migrate`\n- `POST /api/curator/run` and `GET /api/actions/{name}/status?lines=200`

The web implementation preserves nullable DTO fields and unknown gateway/pressure strings. In particular, a pressure value of `unknown` is displayed as unknown rather than being interpreted as healthy. The source DTOs and endpoint declarations are in:

- `app/src/main/java/com/m57/hermescontrol/data/model/SystemStatsResponse.kt`
- `app/src/main/java/com/m57/hermescontrol/data/model/StatusResponse.kt`
- `app/src/main/java/com/m57/hermescontrol/data/model/UpdateCheckResponse.kt`\n- `app/src/main/java/com/m57/hermescontrol/data/model/PortalResponse.kt`\n- `app/src/main/java/com/m57/hermescontrol/data/model/CuratorResponse.kt`
- `app/src/main/java/com/m57/hermescontrol/data/remote/HermesApiService.kt`

Web targets:

- `shared/src/types/system.ts`
- `client/src/services/system/systemService.ts`
- `client/src/features/system/SystemView.vue`\n\nGateway lifecycle and migration routes are profile-scoped by the upstream allowlist. Migration preflight/start and shared action polling are present; durable update-receipt handling remains pending. Credential pool DTOs and routes preserve masked previews and do not expose raw secrets in the web UI. Portal and curator mappings are source-backed by `ui/system/components/PortalSection.kt`, `CuratorSection.kt`, and `SystemViewModel.kt`. `/api/status`, `/api/portal`, and `/api/curator` receive the active profile through the existing exact REST allowlist; `/api/system/stats` and update checks do not.

## Not yet ported

The Android System screen is substantially larger than the first web slice. The following behaviors remain in scope and must be source-reviewed before implementation:

- Live gateway migration action-progress polling and completion recovery
- Portal subscription state and links

- Credential pool list/add/remove
- Operations: doctor, security audit, prompt-size, dump, config migration and Skills Hub update
- Backup trigger, asynchronous archive download retry, import upload and progress/cancellation
- Debug-share generation and redaction preference
- Checkpoint listing and prune confirmation
- Shell-hook list/create/delete and approval semantics
- Action log polling and update/migration completion handling
- Durable update receipt display
- Full Android progressive loading, DataScope fencing, cancellation and stale-result protection

Relevant Android owners include `SystemScreen.kt`, `SystemViewModel.kt`, the `ui/system/components/*Section.kt` files, the imported data models and the exact Retrofit declarations in `HermesApiService.kt`. The Android implementation must remain the behavioral authority; do not infer endpoint payloads from UI labels.

## Verification boundary

The new Vitest cases verify the three read endpoint paths, the explicit `force` query, nullable host normalization, invalid load-average sample filtering, gateway platform wire values and unknown pressure preservation. They do not verify a live Hermes dashboard, visual parity, RTL screenshots or the remaining administrative workflows. The feature remains `IMPLEMENTATION_IN_PROGRESS`.
