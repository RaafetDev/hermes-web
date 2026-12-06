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
