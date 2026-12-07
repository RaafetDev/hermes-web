# Skills and Skills Hub porting record

**Pinned source:** `Hy4ri/hermes-mobile@d6ebc909c5fd7f76fe6224970bf4ac0415594e36`

## Implemented

- Installed skill list, search, enabled/disabled filters, category/source filters, five-minute stale-while-revalidate cache, optimistic enable/disable with rollback.
- Skill details and lock against agent edits. The agent cannot modify/delete a locked skill; user edits remain allowed.
- Full skill-content fetch/editor, save and unsaved-change discard confirmation.
- Hub source status, featured entries, search, source counts and timed-out source reporting.
- Full preview, security scan verdict/policy/trust/severity/findings, Hub install/uninstall and update-all.

## REST contracts

All endpoints are under the Android profile-scoped `/api/skills` prefix. The web client appends the active profile query. The lock request also carries the explicit profile in its JSON body.

| Method | Path | Request |
|---|---|---|
| GET | `/api/skills` | — |
| GET | `/api/skills/hub/search?q=...` | query |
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

`ui/skills/SkillsScreen.kt`, `SkillsViewModel.kt`, `SkillListFilter.kt`, `SkillScanPresentation.kt`, `components/InstalledSkillsView.kt`, `SkillCard.kt`, `SkillDetailDialog.kt`, `SkillEditorDialog.kt`, `HubBrowseView.kt`, `HubSkillCard.kt`, `SkillScanViews.kt`, skill DTOs, `HermesApiService.kt`, and `SwrCache.kt`.

## Web sources

`shared/src/types/skills.ts`, `client/src/services/skills/skillsService.ts`, `client/src/features/skills/SkillsView.vue`, `client/src/services/http/profileScope.ts`, and `client/src/App.vue`.

## Remaining differences

- Android cache uses full `DataScope`; web cache is owned by the authenticated profile service and recreated when server/auth/profile changes.
- Coroutine cancellation is represented by generation guards; in-flight HTTP requests are not physically aborted.
- Compose dialogs/cards are adapted to responsive Vue components. No screenshot-based parity or accessibility audit has been completed.
- No live Skills Hub or gateway mutation was exercised.

## Verification boundary

Vitest covers DTO normalization, Skills/Hub paths, methods, query parameters, request bodies, profile scoping, cache behavior and blank identifier validation. CI is responsible for TypeScript, production build and full-suite verification.
