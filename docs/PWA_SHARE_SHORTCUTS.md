# PWA share target and launcher shortcuts

## Android source baseline

Pinned source: `Hy4ri/hermes-mobile@e08fedf5532fecc3ffda0dad072de21c646caefb`.

- `AndroidManifest.xml`: exported `ACTION_SEND` and `ACTION_SEND_MULTIPLE` share target.
- `share/ShareTargetActivity.kt`: forwards incoming share intents to the existing activity.
- `MainActivity.consumeShareIntent`: stages untrusted content in the share inbox; it never sends automatically.
- `res/xml/shortcuts.xml`: New chat and History static launcher shortcuts.
- `shortcuts/LauncherShortcuts.kt`: additionally publishes dynamic recent-session shortcuts scoped to the authenticated account.

## Web port

- `client/public/manifest.webmanifest` declares an installable standalone app, New chat and History shortcuts, and a GET Web Share Target.
- `client/public/service-worker.js` caches the app shell and static assets only. It never caches `/api/*` responses or authenticated Hermes data.
- `client/src/features/share/sharePayload.ts` parses shared title, text and URL as plain text, then removes share parameters from the visible URL/history.
- `App.vue` stages the payload and opens Chat after authentication and Gateway readiness.
- `ChatView.vue` places the content into the composer as an unsent draft. User review and explicit send are required.

## Known browser differences

- The current Web Share Target handles text and URLs only. Android file and multi-file attachments are not yet staged.
- PWA shortcuts are static. Android's dynamically published recent-session shortcuts are not ported.
- Installation and share-target availability depend on a supporting browser and a secure HTTPS origin (localhost is suitable for development).
- Offline support is app-shell/static-asset caching only; the Hermes API, Gateway, and authenticated data require a live connection.

## Verification

Unit tests cover payload composition, empty payloads, safe shortcut allowlisting and URL cleanup. Still required: installation/share-sheet verification on supported Android browsers, end-to-end chat draft review, and file-share parity.
