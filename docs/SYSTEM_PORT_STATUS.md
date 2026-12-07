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

Implemented UI covers host metadata and resource metrics, gateway status/platforms and lifecycle actions, portal authentication/provider/features/subscription link, and curator status/pause/resume/run. Independent endpoint failures do not hide successful sections.

## Not yet ported

The full Android System screen also includes update check/apply and receipt, gateway migration, credential pool management, operations/doctor/security audit/config migration/backup/restore, checkpoints, shell hooks, action log/progress, debug sharing, and associated destructive confirmations and streaming upload/download flows. These remain pending and are not represented by fake controls.

## Verification

The service contract tests cover the four read endpoints, curator pause body/method, and gateway/curator action methods. Full feature parity remains `IMPLEMENTATION_IN_PROGRESS` pending integration, browser-level interaction coverage, and visual/RTL comparison with Android.
