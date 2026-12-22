# Chat port status

**Status:** partial vertical slice; the Chat feature is not complete or verified against a live Hermes Dashboard.

## Upstream evidence

Baseline: `Hy4ri/hermes-mobile@e08fedf5532fecc3ffda0dad072de21c646caefb`.

Relevant source files inspected:

- `app/src/main/java/com/m57/hermescontrol/ui/chat/ChatScreen.kt`
- `app/src/main/java/com/m57/hermescontrol/ui/chat/ChatViewModel.kt`
- `app/src/main/java/com/m57/hermescontrol/ui/chat/ChatWsEventReducer.kt`
- `app/src/main/java/com/m57/hermescontrol/ui/chat/ChatStreamingController.kt`
- `app/src/main/java/com/m57/hermescontrol/ui/chat/StreamingBuffer.kt`
- `app/src/main/java/com/m57/hermescontrol/ui/chat/StreamingState.kt`
- `app/src/main/java/com/m57/hermescontrol/ui/chat/ChatSendStore.kt`
- `app/src/main/java/com/m57/hermescontrol/data/ws/contract/SessionPrompt.kt`
- `app/src/main/java/com/m57/hermescontrol/data/ws/contract/ChatCommands.kt`
- `app/src/main/java/com/m57/hermescontrol/data/ws/HermesWsClient.kt`
- `app/src/main/java/com/m57/hermescontrol/data/ws/WsTransport.kt`
- `app/src/main/java/com/m57/hermescontrol/data/ws/ReplayTracker.kt`
- `app/src/main/java/com/m57/hermescontrol/data/ws/StreamSegmentGate.kt`

The upstream `ui/chat/` package contains 189 Kotlin source files. The 8,899-line `ChatViewModel.kt` and 1,801-line `ChatWsEventReducer.kt` show that full parity requires substantially more than prompt submission and basic token display.

## Implemented web slice

- `client/src/features/chat/chatService.ts` sends `prompt.submit` through the existing JSON-RPC socket.
- The gateway socket captures `session_authority` from `gateway.ready` and `declines_not_shown`, `canonical_clarify_batch`, and `client_activity` from `client.capabilities`.
- A cryptographically random `submission_id` is included only when the gateway advertises the session-authority route, matching the Android client behavior.
- Wire fields match `PromptSubmitParams`: `session_id`, `text`, optional `queued`, `attachments`, and `submission_id`.
- `queued=false` and blank submission IDs are omitted, matching the Android serializer path.
- `client/src/features/chat/ChatView.vue` loads existing sessions and REST transcripts.
- New chat creation sends `session.create` with `source: "desktop"`; the gateway transport mirrors upstream `RpcChannel` by retrying the same JSON-RPC ID with `source: "gui"` only for a structured 4001 source-field refusal, then caches that host choice.
- Selecting an existing session sends `session.resume` with `source: "desktop"` and `omit_messages: true`, then binds the returned runtime `session_id` and loads the transcript through REST.
- Text prompts can be sent after the gateway reaches `ready`.
- Modern JSON-RPC server requests for `clarify`, `approval`, `vault.unlock_prompt`, `vault.save_login` and `vault.code` are normalized into the same typed event path as legacy notifications; the original server request ID is retained for same-ID responses. `sudo` and `secret` prompts now support legacy notifications and modern same-ID server requests, masked input, explicit empty-value dismissal, expiry and request cancellation; values are cleared on submit, dismissal, expiry, cancellation and session changes.
- The active turn can be interrupted using `session.interrupt` with the runtime `session_id`; the UI waits for the terminal event rather than assuming the turn has already stopped.
- A prompt can be submitted with `queued: true` while the server reports an active turn, matching the upstream queue flag.
- Basic `message.start`, `message.delta`, `message.token`, `message.interim`, thinking/reasoning, tool start/progress/complete, transient `tool.output_risk` metadata (stable ID first, running before completed, legacy name fallback), and terminal message events are displayed.
- Slash routing now handles `/interrupt`, `/stop`, `/new`, `/resume`, `/history`, `/queue` and `/q`, and forwards generic commands through `slash.exec` with `command.dispatch` fallback. Android commands requiring dedicated handlers (`/fork`, `/model`, `/reasoning`, `/update`, `/btw`, `/undo`, `/compress`) are identified and explicitly not misrouted as generic commands.
- The existing `StreamSegmentGate` is used for stamped delta overlap, duplicate and gap handling.
- `ChatSendStore` has a browser port backed by origin-scoped IndexedDB, with a memory-only fallback where IndexedDB is unavailable.
- Prompt receipts are persisted before sending, moved to ACCEPTED/REJECTED/UNKNOWN based on the RPC result, and reconciled only by exact `user_row_id` or `display_metadata.submission_id` matches in REST history.
- On reload, SENDING receipts become UNKNOWN and ACCEPTED receipts require exact reconciliation; no prompt is automatically retried. UNKNOWN/REJECTED receipts remain visible in the chat recovery panel.
- The recovery panel can discard known non-sending receipts, acknowledge an UNKNOWN receipt as an explicit local user decision, and remove only the exact captured UNKNOWN receipt after acknowledgement. Removal never deletes server transcript data.
- An unacknowledged UNKNOWN receipt blocks new sends. Acknowledgement releases that local ordering block but does not prove delivery, delete the receipt, or trigger a retry; the receipt remains visible until exact REST reconciliation or explicit local removal.
- `client/src/features/chat/streamingBuffer.ts` ports the upstream 33 ms cumulative buffer behavior for token, thinking and reasoning streams, with dedicated deterministic unit tests.
- On a terminal event, the view refreshes the REST transcript rather than claiming local persistence is equivalent to Android Room.

## Shared model catalog

- Chat and Models screens receive the same profile-scoped `HermesModelService` instance from the app shell.
- The service requests `model.options` over the Gateway when ready, with `refresh` and `include_unconfigured=false`; unsupported methods, RPC failures and malformed RPC payloads fall back to the matching REST route.
- A 60-second in-memory cache deduplicates concurrent loads across both screens. Forced refresh supersedes an in-flight normal request while existing callers remain attached to the authoritative refresh result.
- App service reconstruction on profile/server/auth changes creates a separate cache instance, preventing catalog data from leaking across connection scopes.

## Model picker parity slice

- The session `/model` picker displays app-wide pinned models first, then collapsible provider groups, matching the structure of `ModelPickerDialog.kt`.
- Search matches provider names/slugs and model names; a provider-name match retains all models in that provider group.
- Pinned and regular rows show source-derived capability labels, including the `supports_reasoning` to `reasoning` fallback and the "reasoning always on" hint.
- Provider headers show only provider-wide cooldown/low-quota status. Model-scoped limits/windows are excluded; the source 20% low-quota and 10% critical thresholds are covered by deterministic tests.
- Daybreak is shown only for catalog models advertising `capabilities.daybreak`; the profile-wide `config.get`/`config.set` toggle is serialized, optimistic with confirmed-value rollback, and fenced across scope changes. 

## Known gaps — do not mark Chat VERIFIED

1. Draft-session model/profile settings and project/CWD staging are not implemented; the basic immediate session-create path and GUI-source fallback are implemented.
2. The full `ChatWsEventReducer` is still not ported. Tested source-aligned slices handle `todo.updated` and todo-tool payload hydration, subagent lifecycle aggregation, cumulative `session.usage` snapshots and aliases, `review.summary`, `background.complete`, `message.reaction`, validated `plugin.card`, sealed-reasoning deduplication across tool segments, clarify request/expiry/settlement parsing, server-request cancellation for approval and vault prompts using modern JSON-RPC or legacy prompt IDs, multi-question and multi-select prompt UI, canonical single/batch and legacy response protocols with locked-answer replay fences, terminal interruption sentinels, sanitized terminal reply failures, and durable/transient `status.update` notice classes. The browser displays todo plans, delegated work, usage summaries, review/plugin notices, live reactions, interrupted-turn system rows, safe failure diagnostics, and context-compaction status. A per-session IndexedDB projection store now persists/restores system notices and plugin/review cards, serializes concurrent writes, validates stored payloads and upserts replay-stable event IDs; it uses memory-only fallback where IndexedDB is unavailable. Confirmed session deletion clears its local projection; failure projections use Android-aligned session-scoped failure IDs and completion-scoped transient message IDs, reusing the same projection across repeated terminal failures; they remain transient. Remaining reducer work includes durable failure-projection reconciliation, orphan cleanup for sessions deleted outside this UI, exact transcript-position ordering for local-only notices, full reasoning/segment-ordering parity beyond the sealed-trace deduplication slice, clarify dictation and optimistic transcript-echo parity, plus remaining approval lifecycle edge cases, remaining model-capability/reasoning-wire invalidation side effects; session usage now preserves qualified provider/model labels, ignores blank model updates, and clears a stale context denominator when the active model changes without a new valid context limit, and follows Android's `allowModelUpdate` fence so usage counters can advance while a model switch is pending without accepting a late previous-model identity or context denominator, while a model-generation fence rejects late usage model/window updates from turns that began before the switch and clears the old denominator at switch initiation, complete tool-result/media rendering and persisted tool metadata, and the rest of the Android event cases. The web chat now handles `session.updated` by refreshing the session list, applies stored-key `session.title` updates with the Android 40-character title rule, invalidates only the exact bound runtime on `session.reclaimed`, fences late resume RPC responses, and surfaces gateway `error` notifications with sanitized diagnostics. Tool invocation rows now preserve arguments, update results by stable tool ID, show progress previews without overwriting arguments, clear previews on `tool.generating`, and hydrate todo plans from `todo` tool payloads as well as `todo.updated`.
3. `GatewayReplayTracker` is now wired into `HermesGatewaySocket`: sequenced live events advance per-session watermarks, duplicate/old frames are dropped, `gateway.ready.replay_epoch` updates the epoch, and a fresh-ticket reconnect requests `session.events.since`. Live frames arriving during replay are held until replay completes, then drained in sequence order with duplicates removed. Truncated buffers, epoch changes returned by replay, and replay failures emit `transcript.resync_required`; the active chat flushes stream buffers and refreshes its authoritative REST transcript. History deletion now removes the deleted stored session's runtime replay watermark through a registered stored/runtime alias, preventing `session.events.since` from querying a deleted session after reconnect. The owning app now reconnects automatically with a fresh server-minted ticket for every password-authenticated handshake, Android-aligned jittered exponential backoff (1–30 seconds), a short retry lane for ticket-endpoint 5xx responses, terminal 401/403 and auth-close handling, online/visibility recovery, and a 15-second gateway.ready handshake deadline. Automatic reconnect remains disabled after explicit disconnect, server change, unmount or terminal authentication expiry.
4. The browser persists send receipts, reconciles exact row/submission IDs, and exposes source-aligned acknowledgement, exact-snapshot removal, and known-receipt discard actions. Manual retry now supports text and IndexedDB-backed attachment receipts; UNKNOWN/ACCEPTED retries require explicit duplicate-risk confirmation. Original attachment Blob snapshots are retained with their send receipts, restored and re-uploaded through the same inline/staged RPC routes, and removed after exact transcript reconciliation or local receipt discard. Missing or mismatched bytes block dispatch; UNKNOWN receipts are never retried automatically. Busy-turn CORRECT redirect, GUIDE steer, QUEUE local FIFO, and INTERRUPT-then-replace are implemented with turn-epoch fences, an accepted-turn-start barrier, durable local reservations, and transcript-refresh-before-drain ordering. Gateway-paused replies hold the FIFO through continuation, use the source 120-second pause cap, and can be stopped while queued receipts are parked. Exact Android outgoing-request correlation for redirect/steer receipts and durable-alias reconciliation remain incomplete. An unacknowledged UNKNOWN receipt blocks ordinary sends; acknowledgement is not delivery proof.
5. The composer accepts multiple browser files, persists original `File`/`Blob` bytes in a separate origin-scoped IndexedDB store before any attachment RPC, uses inline `image.attach_bytes` / `file.attach` below the 10 MiB Android frame threshold, stages larger images through `/api/chat/image-upload` and larger files through `/api/files/upload-stream`, cleans temporary managed-file directories, and sends session-authority image refs in `prompt.submit.attachments`. Pending receipts can restore and explicitly retry their original files after reload; the retry path reuses the inline/staged upload rules, preserves the original prompt text and per-image `sendOriginal` choice, and retains original bytes until exact transcript reconciliation. Missing or mismatched bytes block dispatch, and UNKNOWN/ACCEPTED retries require explicit duplicate-risk confirmation. Local JPEG/PNG/HEIC/HEIF photos use the source-aligned image preparer: small JPEG/PNG files are unchanged, eligible photos are resized to a 2048 px long edge, JPEG is encoded at quality 85, PNG alpha is retained, APNG/GIF/WebP/AVIF and unsupported/corrupt formats remain byte-for-byte original, and the original is retained when optimization is not smaller. The per-image Send original option is persisted across retries. If durable browser storage is unavailable, attachment sending is blocked rather than creating an unrecoverable receipt. REST transcript hydration resolves user `@image:` references and persisted image suffixes plus assistant `MEDIA:` directives into authenticated image/audio/video/file attachments, with in-flow placement and source-matched MIME/path handling. Browser voice-note capture and speech dictation are ported with browser-specific permission, codec and service limitations.
6. The UI is a basic responsive web surface, not a complete port of the 189-file Compose chat UI, its component hierarchy, interactions, or accessibility behavior.
7. Dedicated handlers for `/fork`, `/branch`, `/model`, `/reasoning`, `/update`, `/btw`, `/undo`, `/compress` and `/compact` are present in the current web chat slice. Remaining work is regression coverage for edge cases, full Android visual/interaction parity, and live Dashboard verification; do not route these commands through generic slash dispatch.
8. No live Hermes Dashboard integration test has been performed. CI validates static types/build/tests only; it does not prove gateway interoperability.

## Next engineering steps

1. Verify the new source-aligned `ChatStreamingController` transition layer against a live Gateway; unit tests now cover reasoning/token flush ordering, thinking-buffer clearing, reset and begin-message lifecycle.
2. Port `ChatWsEventReducer` in bounded event groups, using the upstream reducer tests as behavioral fixtures.
3. Verify deleted-session replay cleanup and reconnect/replay against a live Hermes Gateway with real short-lived tickets; History-delete watermark cleanup is now wired, but live Gateway verification remains outstanding.
4. Complete exact outgoing-request correlation and durable-alias reconciliation for redirect/steer and interrupt receipts; keep UNKNOWN receipts non-retryable.
5. Port draft-session model/profile settings and project/CWD staging around the existing session-create path.
6. Complete Android-equivalent hold-to-talk gesture/level meter, remaining attachment lifecycle parity, and real-browser/live Dashboard integration verification.
7. Expand source-derived regression tests for dedicated slash handlers and verify their wire behavior against a compatible Dashboard.
8. Add component/integration tests and verify against a real compatible Hermes Dashboard before advancing feature status.


## Outbox storage and privacy

The browser outbox stores pending prompt text and attachment metadata in origin-scoped IndexedDB; original attachment Blob bytes are stored separately in origin-scoped IndexedDB and keyed by the local send receipt. Its scope key is a SHA-256 fingerprint of the normalized dashboard URL plus a stable authentication identity (token fingerprint or provider/username); raw passwords, access tokens and WebSocket tickets are never stored. IndexedDB is not encrypted by this application; same-origin script execution (including an XSS vulnerability) can read it. The UI exposes the outbox as a local receipt/recovery surface, not as a secure vault. Legacy attachment URIs that are not `file:` are quarantined as REJECTED and are never replayed.


## Recent browser voice-input work

The web composer now provides a browser-native voice-note hold gesture: a 600 ms hold starts recording, release requests transcription, sliding upward locks the recording, and sliding left cancels it. A live 14-sample microphone level meter is shown while recording. A short press remains the separate dictation path. The gesture thresholds and microphone-level normalization have deterministic unit tests.

This is a browser interaction port, not proof of full Android parity: browser pointer behavior, haptic feedback, animation timing and live Gateway transcription behavior still require end-to-end device/browser validation.
