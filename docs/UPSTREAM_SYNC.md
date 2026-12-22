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


## Current upstream check — 2026-12-19

The latest upstream `main` was checked at `333ce0b937b6a111293aa3316cacccb6a8d46e4e` (2026-12-19 19:45:20 UTC), message: `refactor(navigation): fold Pairing into Channels and Local models into Models (#2104)`.

Comparison against the pinned baseline `e08fedf5532fecc3ffda0dad072de21c646caefb` reports **83 commits ahead, 0 behind, and at least 300 changed paths**. GitHub's compare response reached its 300-file response cap, so the complete changed-path count is greater than or equal to 300; do not treat 300 as the exact total. The upstream release history in this range includes Hermes Mobile 5.2.0 and substantial feature, protocol, and navigation changes. The baseline remains pinned and is deliberately **not advanced** by this check.

### High-impact changes requiring web-port review

- **Live Voice Mode:** Four engines (GPT-Live, Grok-Live, Gemini-Live and ElevenLabs-Live), broker status/session/release routes, single-use grants, WebRTC and vendor WebSocket transports, audio routing, transcripts and call lifecycle. The web repo has profile-scoped broker service and grant-cache code/tests, but the active-tab media transport and full call UI remain incomplete.
- **Gateway protocol and reconnect:** folded `client.hello` reconnect handshake, expanded RPC method contracts, authority wire extras, canonical approval settlement, media attachment, `groups.list_all`, prompt history, session control and related replay changes. These require contract-by-contract review; do not update the vendored OpenRPC snapshot by guessing.
- **Chat and voice input/output:** prompt suggestions, subagent streaming, live session controls, on-device TTS mode and auto-read, composer voice-input changes, and chat lifecycle changes.
- **Inbox and automation:** new unified Inbox/Agents monitor replacing the separate Cron Inbox tab, plus new inbox/agent RPC and REST models.
- **Pets and companion features:** pet preferences, creation/hatching, Petdex/gallery, live sync, roaming, in-chat companion, bot avatars and pet notification flows.
- **Notifications:** official UnifiedPush connector, encrypted connector push preview/delivery and notification enrollment/cleanup.
- **Profiles and hosted groups:** agent switcher moved into the drawer, profile avatar assets, hosted-room member editing and removal of the legacy local group-chat stack.
- **Navigation consolidation:** Capabilities hub unifies Skills, Toolsets, Plugins and Connectors; Logs, Keys and Config move into System; Billing moves into Analytics; Pairing folds into Channels; Local models fold into Models.
- **Models, themes and settings:** include-unconfigured model catalog, expanded provider usage, custom accent/background themes, launcher icons, TTS settings and theme behavior changes.
- **System and updater:** active-work drain status and safe pre-commit cancellation, expanded Hermes Agent update contracts, and further system-operation changes.
- **Repository governance:** updated `AGENTS.md`, `DESIGN.md`, `SECURITY.md`, gateway contract drift-report automation and CI contract synchronization.

Compare URL: https://github.com/Hy4ri/hermes-mobile/compare/e08fedf5532fecc3ffda0dad072de21c646caefb...333ce0b937b6a111293aa3316cacccb6a8d46e4e

This is an API/tree-level impact review and triage summary, not a claim that all changed paths have been semantically inspected. Review each affected source implementation, its callers/imports, DTOs, REST and gateway contracts, navigation, tests and platform differences before changing the pinned baseline or upgrading any parity status.
