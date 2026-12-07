# System screen porting record

**Pinned source:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

## Implemented in the current web slice

- Host statistics and gateway status.
- Gateway start, stop and restart.
- Gateway migration preflight, blocker/notice display, confirmation, trigger and action-status polling.
- Portal login/provider/feature-routing information and a validated HTTP(S) subscription link.
- Curator status, configuration, pause/resume and run-now.
- Credential-pool listing, add and confirmed remove. Only the server-provided masked token preview is displayed; newly entered API keys use a password field and are cleared after a successful add.
- Six diagnostics/maintenance operations: doctor, security audit, prompt size, dump, config migration and Skills Hub update.
- Debug-share creation with the source redaction preference and returned URLs/failures/expiry.
- Checkpoint summary and confirmed prune action.
- Shell-hook list/create/delete, valid-event selector, timeout/matcher and explicit `approve` consent field.
- Backup creation and download, including the upstream 404 retry window.
- Restore multipart upload with the upstream `force=false` field and 100 MiB size ceiling.
- Update availability checks, confirmed Hermes update application and durable update receipt formatting.

## Source-backed REST routes

- `GET /api/system/stats`
- `GET /api/status`
- `GET /api/hermes/update/check?force={boolean}`
- `POST /api/hermes/update`
- `GET /api/hermes/update/receipt`
- `POST /api/gateway/start`, `POST /api/gateway/stop`, `POST /api/gateway/restart`
- `GET /api/gateway/migrate/plan`, `POST /api/gateway/migrate`
- `GET /api/portal`
- `GET /api/curator`, `PUT /api/curator/paused` with `{paused}`, `POST /api/curator/run`
- `GET /api/credentials/pool`, `POST /api/credentials/pool`, `DELETE /api/credentials/pool/{provider}/{index}`
- `GET /api/actions/{name}/status?lines=200`
- `POST /api/ops/doctor`, `POST /api/ops/security-audit`, `POST /api/ops/prompt-size`, `POST /api/ops/dump`, `POST /api/ops/config-migrate`
- `POST /api/skills/hub/update`
- `POST /api/ops/debug-share` with `{redact}`
- `GET /api/ops/checkpoints`, `POST /api/ops/checkpoints/prune`
- `GET /api/ops/hooks`, `POST /api/ops/hooks`, `DELETE /api/ops/hooks` with JSON `{event,command}`
- `POST /api/ops/backup` with `{}`, `GET /api/ops/backup/download?archive=...`
- `POST /api/ops/import-upload` multipart fields `force=false` and `file`

## Profile scope

The implementation uses the existing source-derived `profileScope.ts` allowlist rather than applying a blanket profile query.

- Profile-scoped: `/api/status`, `/api/gateway/*`, `/api/portal`, `/api/curator`, `/api/credentials/pool`, the supported `/api/ops/*` routes, and `/api/skills/hub/update`.
- Not profile-scoped: `/api/system/stats`, `/api/hermes/update/*`, and `/api/actions/{name}/status`.

## Upstream source anchors

- `ui/system/SystemScreen.kt`
- `ui/system/SystemViewModel.kt`
- `ui/system/components/HostSection.kt`
- `ui/system/components/GatewaySection.kt`
- `ui/system/components/PortalSection.kt`
- `ui/system/components/CuratorSection.kt`
- `ui/system/components/CredentialsSection.kt`
- `ui/system/components/CredentialEntryRow.kt`
- `ui/system/components/OperationsSection.kt`
- `ui/system/components/CheckpointsSection.kt`
- `ui/system/components/ShellHooksSection.kt`
- `ui/common/ActionProgressController.kt`
- `ui/system/UpdateReceiptFormatting.kt`
- Relevant DTOs: `SystemStatsResponse.kt`, `StatusResponse.kt`, `UpdateCheckResponse.kt`, `UpdateReceiptResponse.kt`, `PortalResponse.kt`, `CuratorResponse.kt`, `CredentialPoolResponse.kt`, `CredentialPoolAddRequest.kt`, `GatewayMigration.kt`, `ActionResponse.kt`, `ActionStatusResponse.kt`, `DoctorResponse.kt`, `DebugShareResponse.kt`, `CheckpointsResponse.kt`, `HookResponse.kt`
- `data/remote/HermesApiService.kt`
- `data/remote/ProfileScopeInterceptor.kt`

## Web targets

- `shared/src/types/system.ts`
- `client/src/services/system/systemService.ts`
- `client/src/features/system/SystemView.vue`
- `client/src/services/http/httpClient.ts`
- `client/src/services/http/profileScope.ts`

## Remaining work

- Browser upload progress, abort/cancel and parity with Android's streaming upload lifecycle.
- Full Android DataScope fencing, stale-result protection, cancellation and independent progressive section loading across every operation.
- Android-to-web visual parity, responsive behavior, RTL and accessibility verification with screenshots/manual tests.
- Live Hermes backend verification for every action and platform-specific failure mode.

## Verification boundary

Vitest covers exact REST paths, methods, bodies, profile query behavior, DTO normalization, fractional `min_idle_hours`, migration preflight, credential-pool contracts, action-status responses, update receipt formatting and unknown pressure preservation. GitHub Actions is responsible for typecheck, production build, Docker smoke test and the full suite. These tests do not prove compatibility with a live Hermes dashboard, visual parity or full System feature parity. The overall feature remains `IMPLEMENTATION_IN_PROGRESS`.
