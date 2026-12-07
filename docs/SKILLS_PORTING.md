# Skills and Skills Hub porting record

**Pinned source:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

## Implemented

### Installed skills

- Installed skill list with search, enabled/disabled/all filters, category filter and source filter.
- Stale-while-revalidate behavior using a five-minute cache scoped to the authenticated profile service.
- Optimistic enable/disable with rollback on request failure.
- Skill detail view with category, source, description and lock status.
- Lock against agent edits, preserving the original meaning: the agent cannot modify/delete the skill; user edits remain allowed.
- Full skill-content fetch and editor with monospace content, save and unsaved-change discard confirmation.
- Hub-sourced skill uninstall and post-mutation refresh.

### Skills Hub

- Source status chips, rate-limited/unavailable state, index availability and featured entries.
- Search by query with source counts and timed-out source reporting.
- Hub detail view with metadata, full Markdown preview and source-provided tags/trust level.
- Explicit security scan with verdict, policy, trust level, finding counts, severity tally, policy reason and individual findings.
- Install using the Hub skill's `name` as the request's `identifier`, matching Android's card-to-ViewModel flow.
- Refresh/update all skills from the Hub.

## REST contracts

All endpoints are covered by the Android profile-scope prefix `/api/skills`. The web HTTP client appends the active profile query parameter. The lock request also includes the explicit profile in its JSON body, as the Android ViewModel does.

| Method | Path | Request |
|---|---|---|
| GET | `/api/skills` | — |
| GET | `/api/skills/hub/search?q=...` | Query; optional source/limit are omitted |
| GET | `/api/skills/hub/sources` | — |
| GET | `/api/skills/hub/preview?identifier=...` | — |
| GET | `/api/skills/hub/scan?identifier=...` | — |
| POST | `/api/skills/hub/install` | `{ "identifier": "<hub skill name>" }` |
| POST | `/api/skills/hub/uninstall` | `{ "name": "<installed skill name>" }` |
| PUT | `/api/skills/toggle` | `{ "name": "...", "enabled": true }` |
| PUT | `/api/skills/lock` | `{ "name": "...", "locked": true, "profile": "..." }` |
| GET | `/api/skills/content?name=...` | — |
| PUT | `/api/skills/content` | `{ "name": "...", "content": "..." }` |
| POST | `/api/skills/hub/update` | `{}` |

## Upstream sources

- `ui/skills/SkillsScreen.kt`
- `ui/skills/SkillsViewModel.kt`
- `ui/skills/SkillListFilter.kt`
- `ui/skills/SkillScanPresentation.kt`
- `ui/skills/components/InstalledSkillsView.kt`
- `ui/skills/components/SkillCard.kt`
- `ui/skills/components/SkillDetailDialog.kt`
- `ui/skills/components/SkillEditorDialog.kt`
- `ui/skills/components/HubBrowseView.kt`
- `ui/skills/components/HubSkillCard.kt`
- `ui/skills/components/SkillScanViews.kt`
- Skill DTOs and methods in `data/model/` and `data/remote/HermesApiService.kt`
- `data/local/SwrCache.kt`

## Web sources

- `shared/src/types/skills.ts`
- `client/src/services/skills/skillsService.ts`
- `client/src/features/skills/SkillsView.vue`
- `client/src/services/http/profileScope.ts`
- `client/src/App.vue`

## Remaining differences

- The Android cache is partitioned by complete `DataScope`; the web cache is owned by the authenticated profile service instance and is recreated when the server/auth/profile changes.
- Coroutine cancellation and request jobs are represented by generation guards; in-flight fetches are not physically aborted.
- Android Compose dialogs/cards are adapted to responsive Vue dialogs/cards; no screenshot-based parity or accessibility audit has been completed.
- Live Skills Hub search, installation, scanning and skill mutation were not exercised against a connected Hermes gateway.

## Verification boundary

Vitest covers DTO normalization, all Skills/Hub paths, methods, query parameters, request bodies, profile scoping, cache behavior and blank identifier validation. CI is responsible for TypeScript, production build and the full suite.
