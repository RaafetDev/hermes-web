# Model catalog porting record

**Pinned source:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

## Implemented

- Provider catalog loaded through the profile-scoped `model.options` WebSocket RPC when connected, with the exact HTTP fallback when RPC is unavailable or returns an invalid payload.
- REST catalog cache with a 60-second TTL, successful-result caching and in-flight request deduplication.
- Model-info lookup and canonical capability enrichment.
- Provider search, provider warning/authentication state, usage windows and limit reset information.
- Model capability indicators: vision, tools, reasoning, fast, Daybreak eligibility, model family, context window and maximum output.
- Active profile default model selection through the existing profile service.
- Main model assignment through `POST /api/model/set`, including the server's expensive-model confirmation handshake.
- Six auxiliary task overrides and reset-to-auto behavior.
- Pinned models with the Android 15-item maximum; pins are stored in localStorage using a dashboard URL + profile namespace.
- MOA configuration fetch/save using the source API schema. The web editor is a JSON editor rather than the Android structured dialog.

## REST and RPC contracts

| Transport | Method | Path / RPC | Notes |
|---|---|---|---|
| WebSocket JSON-RPC | RPC | `model.options` | `{refresh, include_unconfigured:false}`; gateway profile decorator injects the active profile |
| HTTP fallback | GET | `/api/model/options?refresh={boolean}&include_unconfigured=false` | HTTP profile allowlist adds active profile |
| HTTP | GET | `/api/model/info?profile={name}` | Explicit profile query |
| HTTP | GET | `/api/model/auxiliary` | Profile-scoped |
| HTTP | GET | `/api/model/moa` | Profile-scoped |
| HTTP | POST | `/api/model/set` | Main or auxiliary assignment; expensive confirmation uses `confirm_expensive_model:true` |
| HTTP | PUT | `/api/model/moa` | Save full MOA config |
| HTTP | PUT | `/api/profiles/{name}/model` | Update profile's default provider/model |

Auxiliary task keys match Android: `vision`, `session_search`, `summarizer`, `code_exec`, `computer_use`, `web_search`. Reset uses `scope:"auxiliary"`, `task:"__reset__"`, and empty provider/model values.

## Upstream source anchors

- `ui/model/ModelScreen.kt`
- `ui/model/ModelViewModel.kt`
- `ui/model/components/ModelPickerDialog.kt`
- `ui/model/components/MoaConfigDialog.kt`
- `ui/model/components/ModelCapabilitySummary.kt`
- `ui/model/components/ProviderUsageChip.kt`
- `data/ws/ModelOptionsRepository.kt`
- `data/ws/ModelCatalogStore.kt`
- `data/ws/contract/ModelOptionsParams.kt`
- `data/model/ModelOption.kt`
- `data/model/ModelInfoResponse.kt`
- `data/model/ModelAssignment.kt`
- `data/model/PinnedModel.kt`
- `data/remote/HermesApiService.kt`

## Web sources

- `shared/src/types/models.ts`
- `client/src/services/models/modelsService.ts`
- `client/src/features/models/ModelsView.vue`
- `client/src/services/gateway/gatewaySocket.ts`
- `client/src/services/gateway/methods.ts`
- `client/src/services/profiles/profileService.ts`
- `client/src/App.vue`

## Remaining differences

- Android `ModelCatalogStore` is shared across Chat and Model screens and partitioned by complete `DataScope`. The web port currently keeps a 60-second cache on the model service instance; it is recreated on authentication/profile changes but is not yet a shared cross-screen store.
- Android's MOA structured editor is represented as a JSON editor in the web UI; the request/response schema is preserved.
- Pinned models use browser localStorage rather than Android encrypted preferences. The key is namespaced by dashboard URL and active profile.
- No screenshot-based visual comparison or live backend validation has been completed.
- The Local models page is tracked separately in `docs/LOCAL_MODELS_PORTING.md`.

## Verification boundary

Vitest covers WebSocket RPC selection, REST fallback, cache reuse, profile-scoped routes, request bodies, capability enrichment and MOA normalization. CI is responsible for typecheck, production build and the full suite. No live provider catalog or model assignment was exercised.
