# Upstream synchronization

## Baseline

| Field | Value |
|---|---|
| Repository | https://github.com/Hy4ri/hermes-mobile |
| Branch | `main` |
| Commit | `e08fedf5532fecc3ffda0dad072de21c646caefb` |
| Commit date | 2026-12-07T10:51:32Z |
| Commit message | `chore: bump androidx.compose:compose-bom from 2026.11.01 to 2026.12.00 in the androidx-core group across 1 directory (#1992)` |
| Tree SHA | `cedd7aa8cfff63ca024faf2df378d5d9f25d728a` |
| Repository license | Apache-2.0 |

The commit was read from the upstream `main` branch API. The recursive Git tree at that commit contained 1,773 entries: 1,540 blobs and 233 tree entries. The application Kotlin source subtree contained 756 source files.

## Reviewed update from the previous baseline

The previous baseline (`d6ebc909c5fd7f76fe6224970bf4ac0415594e36`) was compared with this commit: **6 commits ahead, 0 behind**, with four changed paths and no added or deleted paths. The changed paths are `.github/workflows/android.yml`, `app/src/test/java/com/m57/hermescontrol/MainActivityLifecycleTest.kt`, `app/src/test/java/com/m57/hermescontrol/notification/KanbanBackgroundAlertMonitorTest.kt`, and `gradle/libs.versions.toml`. The reviewed changes contain CI/test adjustments and the Compose BOM version update; no production Kotlin implementation, REST contract, gateway RPC contract, or theme-source file changed in this range. The release version remains `4.5.1`. The recursive tree still contains 1,540 blobs and 233 tree entries. The baseline was advanced only after this impact review; no web feature status was upgraded by this synchronization.

## Update policy

1. Fetch the current upstream `main` commit and recursive tree.
2. Compare it with the pinned baseline above.
3. Record added, removed, renamed, and modified source paths.
4. Revisit affected source mappings, API contracts, themes, and parity rows.
5. Update the baseline only after the impact is understood.
6. Never silently treat a moving `main` branch as the baseline for an implementation or verification claim.

## Reproducible upstream references

Use immutable URLs in implementation notes:

`https://github.com/Hy4ri/hermes-mobile/blob/e08fedf5532fecc3ffda0dad072de21c646caefb/<path>`

The baseline commit is an analysis snapshot, not a promise that upstream has stopped changing.


## Tracking scripts

The repository includes a pinned machine-readable baseline at `scripts/upstream-config.json` and three scripts:

```bash
npm run upstream:check
npm run upstream:diff
npm run upstream:report
```

- `upstream:check` queries the upstream `main` commit and compares it with the pinned baseline. Add `-- --strict` to return exit code 2 when upstream has advanced.
- `upstream:diff` uses the GitHub compare API and lists added/modified/removed/renamed paths, change counts and likely web modules.
- `upstream:report` writes a Markdown impact report under `reports/` with the changed files, mapped target areas and required human review steps.

Set `GITHUB_TOKEN` to increase the unauthenticated GitHub API rate limit. The scripts do not automatically modify the baseline or apply upstream changes.

The file-to-web mapping is a triage hint derived from paths. It does not claim semantic equivalence; changed source files must be inspected with their imports, callers, models, protocol contracts and tests before the baseline is advanced.


## Current upstream check — 2026-12-16

The latest upstream `main` was checked at `856007f0288096382819d7afe370ec45daa8b3cc` (2026-12-15 22:56:05 UTC), message: `feat(voice): add Live Voice Mode across all four gateway engines (#2085)`.

Comparison against the pinned baseline `e08fedf5532fecc3ffda0dad072de21c646caefb` reports **68 commits ahead, 0 behind, and 300 changed paths**: 142 added, 158 modified, and 0 removed. 271 changed paths are under `app/src/main/`. The baseline is deliberately **not advanced** by this check; the web port still uses the pinned behavioral source until each changed feature contract has been reviewed and reconciled.

### High-impact changes requiring web-port review

- **Live Voice Mode (new feature):** `VoiceLiveModels.kt`, `VoiceLiveRepository.kt`, `VoiceLiveGrantCache.kt`, `VoiceLiveTransport.kt`, `GptLiveWebRtcTransport.kt`, `GeminiLiveTransport.kt`, `RealtimeSocketTransport.kt`, `ChatVoiceLiveDelegate.kt`, `VoiceLiveCallService.kt`, and the new live voice UI/audio components. Four engines are supported: GPT-Live, Grok-Live, Gemini-Live and ElevenLabs-Live. This is not included in the pinned Dec 7 baseline and is not yet implemented in the web port.
- **Gateway and event lifecycle:** `HermesWsClient.kt`, `WsTransport.kt`, `WsMethods.kt`, `EventParser.kt`, and `ReplayTracker.kt` changed. Reconcile protocol changes before updating the web gateway implementation.
- **Chat and navigation:** `ChatViewModel.kt`, `Navigation.kt`, `NavigationController.kt`, and chat component tests changed; the upstream added new call UI and navigation affordances.
- **Profiles and lock:** `Profile.kt`, `ProfileSwitchCoordinator.kt`, `ProfilesConfigureParams.kt`, and `ProfileLock.kt` changed; profile scope and avatar asset handling require review.
- **Models and themes:** `ModelOption.kt`, `ModelOptionsRepository.kt`, `Theme.kt`, and theme registry/preset sources changed.
- **Build and contract governance:** `AGENTS.md`, `DESIGN.md`, `HermesApiService.kt`, the OpenRPC drift-report tooling and gateway contract sync workflow changed.

Compare URL: https://github.com/Hy4ri/hermes-mobile/compare/e08fedf5532fecc3ffda0dad072de21c646caefb...856007f0288096382819d7afe370ec45daa8b3cc

This is an API/tree-level impact review, not a claim that all 300 paths have been semantically inspected. The full list is available from the compare URL and the repository's `upstream:diff` script. Do not advance the baseline until the affected Android dependencies, DTOs, API routes, gateway methods and tests have been reviewed.
