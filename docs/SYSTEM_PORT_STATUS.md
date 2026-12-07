# System feature port status

**Upstream baseline:** Hermes Mobile commit `e08fedf5532fecc3ffda0dad072de21c646caefb`.

## Implemented in this slice

Source inspection anchors:
- `ui/system/SystemScreen.kt`
- `ui/system/SystemViewModel.kt`
- `ui/system/components/HostSection.kt`
- `ui/system/components/PortalSection.kt`
- `ui/system/components/CuratorSection.kt`
- `ui/system/components/GatewaySection.kt`
- `data/model/SystemStatsResponse.kt`
- `data/model/StatusResponse.kt`
- `data/model/PortalResponse.kt`
- `data/model/CuratorResponse.kt`
- `data/remote/HermesApiService.kt`

The web slice uses the exact REST contracts declared by the Android Retrofit service:
- `GET api/system/stats`
- `GET api/status`
- `GET api/portal`
- `GET api/curator`
- `POST api/gateway/start`
- `POST api/gateway/stop`
- `POST api/gateway/restart`
- `PUT api/curator/paused` with JSON `{"paused": boolean}`
- `POST api/curator/run`
- `GET api/hermes/update/check?force=false|true`
- `POST api/hermes/update`
- `GET api/hermes/update/receipt`
- `GET api/gateway/migrate/plan`
- `POST api/gateway/migrate`

Implemented UI covers host metadata and resource metrics, gateway status/platforms and lifecycle actions, portal authentication/provider/features/subscription link, curator status/pause/resume/run, credential pool add/list/remove, checkpoint summary/prune with action-status polling, shell hook list/create/delete, Hermes update check/apply with durable receipt and tracked action log, and gateway migration preflight/confirmed start with tracked action log. Independent endpoint failures do not hide successful sections.

## Not yet ported

The full Android System screen still includes update check/apply and receipt, gateway migration, operations/doctor/security audit/prompt-size/dump/config migration, backup/restore streaming, debug sharing, and their action progress/result presentation. These remain pending and are not represented by fake controls.

## Verification

The service contract tests cover host/status/portal/curator reads, gateway lifecycle, curator pause/run/action status, credential pool, checkpoints, shell-hook routes/bodies, update check/apply/receipt, migration plan/start, diagnostic/maintenance operations, backup streaming/multipart restore, and debug-share redaction. Full feature parity remains `IMPLEMENTATION_IN_PROGRESS` pending integration, browser-level interaction coverage, and visual/RTL comparison with Android.
