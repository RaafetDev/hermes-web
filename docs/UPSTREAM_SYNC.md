# Upstream synchronization

## Baseline

| Field | Value |
|---|---|
| Repository | https://github.com/Hy4ri/hermes-mobile |
| Branch | `main` |
| Commit | `d6ebc909c5fd7f76fe6224970bf4ac0415594e36` |
| Commit date | 2026-12-06T15:56:16Z |
| Commit message | `chore(release): bump version to 4.5.1 (#1986)` |
| Tree SHA | `414d4f12c4efc069858958128bb7a37b2324ef03` |
| Repository license | Apache-2.0 |

The commit was read from the upstream `main` branch API. The recursive Git tree at that commit contained 1,773 entries: 1,540 blobs and 233 tree entries. The application Kotlin source subtree contained 756 source files.

## Update policy

1. Fetch the current upstream `main` commit and recursive tree.
2. Compare it with the pinned baseline above.
3. Record added, removed, renamed, and modified source paths.
4. Revisit affected source mappings, API contracts, themes, and parity rows.
5. Update the baseline only after the impact is understood.
6. Never silently treat a moving `main` branch as the baseline for an implementation or verification claim.

## Reproducible upstream references

Use immutable URLs in implementation notes:

`https://github.com/Hy4ri/hermes-mobile/blob/d6ebc909c5fd7f76fe6224970bf4ac0415594e36/<path>`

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
