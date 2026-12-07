# System screen porting record

**Pinned source:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

## Implemented in the current web slice

- Host statistics and gateway status.
- Gateway start, stop and restart.
- Gateway migration preflight, blocker/notice display, confirmation, trigger and action-status polling.
- Portal login/provider/feature-routing information and a validated HTTP(S) subscription link.
- Curator status, configuration, pause/resume and run-now.
- Credential-pool listing, add and confirmed remove. Only the server-provided masked token preview is displayed; newly entered API keys use a password field and are cleared after a successful add.
- Update availability checks (non-forced initial check and forced manual check).

### Source-backed REST routes

- `GET /api/system/stats`
- `GET /api/status`
- `GET /api/hermes/update/check?force={boolean}`
- `POST /api/gateway/start`, `POST /api/gateway/stop`, `POST /api/gateway/restart`
- `GET /api/gateway/migrate/plan`, `POST /api/gateway/migrate`
- `GET /api/portal`
- `GET /api/curator`, `PUT /api/curator/paused` with `{paused}`, `POST /api/curator/run`
- `GET /api/credentials/pool`, `POST /api/credentials/pool`, `DELETE /api/credentials/pool/{provider}/{index}`
- `GET /api/actions/{name}/status?lines=200`
- `POST /api/hermes/update` and `GET /api/hermes/update/receipt`\n- `GET /api/ops/checkpoints`, `POST /api/ops/checkpoints/prune`\n- `GET /api/ops/hooks`, `POST /api/ops/hooks`, `DELETE /api/ops/hooks` with JSON `{event,command}`\n- `POST /api/ops/backup` with `{}` and `GET /api/ops/backup/download?archive=...`\n- `POST /api/ops/import-upload` multipart fields `force=false` and `file`\n- `POST /api/ops/debug-share` with `{redact}`\n- `POST /api/ops/doctor`, `/api/ops/security-audit`, `/api/ops/prompt-size`, `/api/ops/dump`, `/api/ops/config-migrate`, and `/api/skills/hub/update`

### Profile scope

The implementation uses the existing source-derived `profileScope.ts` allowlist rather than applying a blanket profile query:

- Profile-scoped: `/api/status`, `/api/gateway/*`, `/api/portal`, `/api/curator`, `/api/credentials/pool`.
- Not profile-scoped: `/api/system/stats`, `/api/hermes/update/check`, `/api/actions/{name}/status`.

### Upstream source anchors

- `ui/system/SystemScreen.kt`
- `ui/system/SystemViewModel.kt`
- `ui/system/components/HostSection.kt`
- `ui/system/components/GatewaySection.kt`
- `ui/system/components/PortalSection.kt`
- `ui/system/components/CuratorSection.kt`
- `ui/system/components/CredentialsSection.kt`\n- `ui/system/components/OperationsSection.kt`\n- `data/model/DoctorResponse.kt`\n- `data/model/ActionResponse.kt`\n- `data/model/CheckpointsResponse.kt`\n- `data/model/HookResponse.kt`\n- `data/model/DebugShareResponse.kt`
- `ui/system/components/CredentialEntryRow.kt`
- `ui/common/ActionProgressController.kt`
- `data/model/SystemStatsResponse.kt`
- `data/model/StatusResponse.kt`
- `data/model/UpdateCheckResponse.kt`
- `data/model/UpdateReceiptResponse.kt`
- `ui/system/UpdateReceiptFormatting.kt`
- `data/model/PortalResponse.kt`
- `data/model/CuratorResponse.kt`
- `data/model/CredentialPoolResponse.kt`
- `data/model/CredentialPoolAddRequest.kt`
- `data/model/GatewayMigration.kt`
- `data/model/ActionStatusResponse.kt`
- `data/remote/HermesApiService.kt`

### Web targets

- `shared/src/types/system.ts`
- `client/src/services/system/systemService.ts`
- `client/src/features/system/SystemView.vue`
- `client/src/services/http/profileScope.ts`

## Remaining work

- Port the remaining operations: doctor, security audit, prompt-size, dump, config migration and Skills Hub update.
- Browser restore upload is implemented with the source multipart fields and 100 MiB ceiling; upload progress, abort/cancel and Android DataScope fencing remain pending.
- Debug-share generation, consent/redaction preferences and result handling.
- Checkpoint listing, prune confirmation and results.
- Shell-hook list/create/delete, valid-event handling and approval semantics.
- Complete Android DataScope fencing, stale-result handling, cancellation and progressive section loading across every operation.
- Verify Android-to-web visual parity, responsive behavior, RTL and accessibility with screenshots/manual tests.

## Verification boundary

Vitest covers the exact REST paths, methods, bodies, profile query behavior, DTO normalization, fractional `min_idle_hours`, migration preflight, credential-pool contracts, action-status responses and unknown pressure preservation. GitHub Actions is responsible for typecheck, production build, Docker smoke test and the full suite. These tests do not prove compatibility with a live Hermes dashboard, visual parity or full System feature parity. The overall feature remains `IMPLEMENTATION_IN_PROGRESS`.
