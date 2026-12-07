# Local models porting record

**Pinned source:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

## Implemented

- Managed llama.cpp runtime status: installed/running state, backend, tag, active model and update availability.
- Host hardware: GPU name, VRAM/UMA, usable VRAM, GPU utilization and RAM capacity.
- Staged GGUF model list with loaded/loading and active/default state.
- Active and recent background jobs with status, phase/detail, byte progress, speed, ETA and error.
- Pause/resume actions using the source request body.
- Three-second polling only while the Local models view is mounted/visible.
- No overlapping refresh requests; stale results are fenced when the view is disposed or the service changes.
- HTTP 404 from the status endpoint is treated as an older gateway that does not support the feature.

## REST contracts

| Method | Path | Request |
|---|---|---|
| GET | `/api/local-models/status` | — |
| GET | `/api/local-models/hardware` | — |
| GET | `/api/local-models/jobs` | — |
| POST | `/api/local-models/download/pause` | `{ "jobId": "..." }` |
| POST | `/api/local-models/download/resume` | `{ "jobId": "..." }` |

These endpoints are not in the Android profile-scope allowlist. The web service intentionally does not append a profile query.

## Upstream sources

- `ui/localmodels/LocalModelsScreen.kt`
- `ui/localmodels/LocalModelsViewModel.kt`
- `data/model/LocalModels.kt`
- Local-model endpoints in `data/remote/HermesApiService.kt`

## Web sources

- `shared/src/types/localModels.ts`
- `client/src/services/localmodels/localModelsService.ts`
- `client/src/features/localmodels/LocalModelsView.vue`
- `client/src/App.vue`

## Remaining differences

- Android lifecycle polling is adapted to Vue mount/unmount; switching the active profile remounts the view even though these endpoints are gateway-global.
- Toasts are represented as inline error/status messages.
- No screenshot-based Android visual comparison has been completed.
- The separate Model catalog/assignment screen remains pending: provider catalog, profile model assignments, pinned models, auxiliary task overrides, MOA configuration, capability enrichment and expensive-model confirmation are not implemented by this local-models slice.

## Verification boundary

Vitest covers exact paths, methods, JSON bodies, blank job-ID validation and active-job classification. CI is responsible for typecheck, production build and the full suite. No live local runtime or GPU hardware was available for end-to-end verification.
