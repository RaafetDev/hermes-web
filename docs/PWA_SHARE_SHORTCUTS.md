# PWA share target and launcher shortcuts

## Android source baseline

Pinned source: `Hy4ri/hermes-mobile@e08fedf5532fecc3ffda0dad072de21c646caefb`.

- `AndroidManifest.xml`: exported `ACTION_SEND` and `ACTION_SEND_MULTIPLE` share target.
- `share/ShareTargetActivity.kt`: forwards incoming share intents to the existing activity.
- `MainActivity.consumeShareIntent`: stages untrusted content in the share inbox; it never sends automatically.
- `res/xml/shortcuts.xml`: New chat and History static launcher shortcuts.
- `shortcuts/LauncherShortcuts.kt`: additionally publishes dynamic recent-session shortcuts scoped to the authenticated account.

## Web port

- `client/public/manifest.webmanifest` declares an installable standalone app, New chat and History shortcuts, and a multipart POST Web Share Target for text, URLs and files.
- `client/public/service-worker.js` caches the app shell and static assets only. It never caches `/api/*` responses or authenticated Hermes data.
- `client/public/service-worker.js` intercepts only same-origin POSTs to `/share-target`, stages the multipart payload in IndexedDB, and redirects to a clean app URL. Other POST requests and all `/api/*` requests are left untouched.
- `client/src/features/share/sharePayload.ts` parses text-share and inbox handoff markers, then removes launch parameters from the visible URL/history.
- `client/src/features/share/sharedInboxStore.ts` restores the one-shot inbox record and retains files until the composer removes them or transfers them into a send receipt. Staged share data expires after seven days, using a seven-day retention policy aligned with Android's stale pasted-image cache window; expiry cleanup runs at app startup and never deletes in-memory composer attachments.
- `client/src/features/share/shareFilePolicy.ts` enforces the Android inbox limits: 8 files, 10 MiB per file and 20 MiB total; unsafe path components and control characters are removed from filenames.
- `App.vue` stages the payload and opens Chat after authentication and Gateway readiness.
- `ChatView.vue` places the content into the composer as an unsent draft. A tab-scoped `sessionStorage` entry restores the shared text after chat navigation or reload and is cleared when the shared text is removed from the composer or the composer is cleared after submission. If browser storage is unavailable, the draft remains only in the mounted component. User review and explicit send are always required.

## Known browser differences

- File and multi-file shares are staged through the browser Share Target and handed to the existing Chat attachment composer. Files rejected by count/size bounds are listed by sanitized filename; accepted files are never auto-sent.
- PWA shortcuts are static. Android's dynamically published recent-session shortcuts are not ported.
- Installation and share-target availability depend on a supporting browser and a secure HTTPS origin (localhost is suitable for development).
- Offline support is app-shell/static-asset caching only; the Hermes API, Gateway, and authenticated data require a live connection.

## Verification

Unit tests cover text payload composition, empty payloads, safe shortcut allowlisting, URL cleanup, POST handoff markers, Android-compatible file count/size bounds and filename sanitization, plus shared-draft storage round-tripping and cleanup, and seven-day shared-inbox expiry boundaries. The IndexedDB inbox write queue is independently tested for invocation-order commits, immediate snapshots and recovery after a failed write. Browser/device share-sheet verification remains required. Still required: installation/share-sheet verification on supported Android browsers, end-to-end chat draft review, and file-share parity.
