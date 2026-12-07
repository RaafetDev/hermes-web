# Gateway RPC method reference

**Contract:** [OpenRPC 1.3.2 at upstream commit e08fedf5532fecc3ffda0dad072de21c646caefb](https://github.com/Hy4ri/hermes-mobile/blob/e08fedf5532fecc3ffda0dad072de21c646caefb/app/src/test/resources/gateway-contract/openrpc.json)

The exact upstream contract is vendored at `shared/src/schemas/gateway.openrpc.json` and identifies **265 JSON-RPC methods** and **926 component schemas**. `npm run contract:check` validates the vendored contract and the 102 mobile method constants. The mobile client's `WsMethods.kt` contains 102 named method constants; it intentionally uses only a subset of the full gateway contract.

| JSON-RPC method | Contract summary |
|---|---|
| `agents.list` | Registry-wide background process summary for ``/agents``. |
| `approval.pending` | Replay the approvals still waiting on this session (reconnect / polling). |
| `approval.received` | Tell the backend the card is on screen, so its timeout clock starts. |
| `approval.respond` | Deliver the user's decision on a dangerous command (falls back to durable identity on a stale sid). |
| `billing.auto_reload` | Enable/disable auto top-up with its threshold and reload amount (billing:manage). |
| `billing.charge` | Start a one-off top-up charge (billing:manage, idempotent). |
| `billing.charge_status` | Poll one charge by id. |
| `billing.keep_going_on_credits` | Window plans: turn 'Keep going on credits' on/off (billing:manage). |
| `billing.state` | Read-only billing view (no scope); the Nous free tier is answered locally without a portal call. |
| `billing.step_up` | Run the billing:manage device flow; the URL/code arrive via billing.step_up.verification. |
| `bot_delivery.list` | Read-only: this bot's unsettled message_agent deliveries to local teammates, newest first. |
| `bot_relay.deliver` | Forward an identified DM to the target profile's authority and return its delivery receipt. |
| `bot_relay.outbox.drain` | Atomically claim every pending cross-connection envelope queued on this gateway. |
| `bot_relay.reply` | Write a relayed reply and/or typed error for an envelope so the sender-side waiter resolves. |
| `bot_relay.roster.sync` | Replace this gateway's view of agents on other connections; answers the accepted row count. |
| `browser.manage` | Inspect, attach to, or drop the CDP browser the tools use; ``messages`` narrate a connect. |
| `clarify.lock` | Lock one answer of a batch clarify request (editable until every question is locked). |
| `cli.exec` | Run ``hermes <argv>`` non-interactively and capture its output; ``blocked`` explains a refusal. |
| `client.activity` | Whether the user is at this client, sent only when ``client.capabilities`` answered ``client_activity: true``; each report replaces the connection's last one, is kept in memory per connection and session, and grants nothing. |
| `client.capabilities` | What the calling client handles, sent once per connection (after gateway.ready); returns the server→client request methods this backend may send. |
| `clipboard.paste` | Save the host clipboard image into the session and queue it for the next turn. |
| `command.dispatch` | Run a quick/plugin/bundle/skill/built-in slash command and answer a structured directive. |
| `command.resolve` | Canonical registry command for a name or alias. |
| `commands.catalog` | Categorized slash metadata (registry, quick, plugin, skill) for completion menus. |
| `complete.path` | Path / @-reference completions for the composer (files, folders, profiles, plugin providers). |
| `complete.slash` | Ranked slash-command / skill completions for a ``/`` token. |
| `config.get` | Read one normalised config value (or the whole effective config) the way the UIs render it. |
| `config.set` | Change one config key (persisted or session-scoped) and read back the normalised value. |
| `config.show` | Masked, display-ready config summary (model / agent / environment rows). |
| `connection.respond` | Per-target outcomes from the card, and an optional Continue. |
| `connectors.accounts` | The scoped member's hosted connector accounts, optionally filtered by connector slug. |
| `connectors.accounts.remove` | Remove one hosted connector account owned by the scoped member. |
| `connectors.accounts.rename` | Name or rename one hosted connector account owned by the scoped member. |
| `connectors.catalog` | The hosted connector catalog available to the scoped member. |
| `connectors.connect` | Start or re-initiate authorization for named connectors on a session or account operation. |
| `connectors.list` | Connector catalog + connection state for one session or profile account owner. |
| `connectors.operation.status` | The current snapshot of one open session or account operation. |
| `connectors.operation.wake` | The browser leg came back (hermes://connections/done): read the accounts now, not at the next tick. |
| `connectors.policy.get` | Policy layers for the scoped member, from organization to member scope. |
| `connectors.policy.set` | Apply one scoped member connector or tool-list policy change. |
| `connectors.tools` | The scoped profile's cached or current tool list for one connector. |
| `cron.manage` | List/add/remove/pause/resume cron jobs in the (optionally profile-scoped) cron store. |
| `delegation.pause` | Block/unblock NEW spawns globally (active children keep running); returns the new state. |
| `delegation.status` | Running subagent tree plus the spawn pause flag and limits. |
| `diagnostics.share_nous` | Upload a force-redacted debug bundle to Nous-internal diagnostics storage. |
| `display.install` | Run the distro package install on the gateway host; progress streams as display.install.log/.done. |
| `display.lease.acquire` | Take over: the human named by a viewer id this connection minted controls the screen. |
| `display.lease.release` | Hand back. Without a viewer id the release is refused while a human holds unless force. |
| `display.observe` | Mint a single-use ticket for /api/display/ws and the server-minted viewer id for this connection. |
| `display.start` | Start this profile's Xvnc + Xfce (idempotent); blocks until the display is published. |
| `display.status` | Runtime + lease snapshot for this profile's screen. |
| `display.stop` | Stop the screen. Refused (5300, code viewer_mismatch) while a human holds unless force. |
| `display.switchSandboxImage` | Decide the pending default sandbox image switch for this profile; refused when none is pending. |
| `display.thumbnail` | One JPEG grab of the bot's screen; read-only, never changes the lease. |
| `file.attach` | Stage a non-image file into the session workspace and hand back its @file: ref. |
| `free_tier.ack_notice` | Mark the one-time availability notice as shown on the free-tier identity. |
| `free_tier.challenge_result` | Report a browser window outcome for the matching pending attempt; mint remains authoritative. |
| `free_tier.claim_nudge` | Claim the due sign-in offer; true for exactly one caller each time an offer comes due. |
| `free_tier.provision` | Explicit retry of the free-tier identity mint when the boot bootstrap could not create it. |
| `free_tier.status` | Pure read of the focused profile's free-tier identity state (no network, no side effects). |
| `gateway.capabilities` | What THIS build enforces (a client withholds a feature unless advertised). |
| `groups.approve` | Resolve one exact pending approval raised by a local or peer room member. |
| `groups.attachment.download` | Read one committed attachment for a live room viewer. |
| `groups.attachment.upload` | Store one attachment for a later groups.send manifest (idempotent per upload_id). |
| `groups.capabilities` | Describe the hosted-room protocol implemented by this gateway. |
| `groups.context` | Set one hosted room's purpose and shared notes; members see them from the next message. |
| `groups.continue` | Grant a discussion paused at its cap (room.activity bounded) one more budget; writes room.continued. |
| `groups.create` | Create a hosted room idempotently; authority is this gateway's stable install identity. |
| `groups.demote` | Fence this gateway's stale room authority against a proven newer epoch. |
| `groups.disband` | Permanently tombstone a hosted room id after stopping its work and revoking peer routes. |
| `groups.discard` | Discard one indeterminate room task after explicit user confirmation. |
| `groups.list` | List rooms hosted by this gateway, most recently changed first. |
| `groups.log` | A monotonic room-log delta after since_seq, bounded by count and page bytes. |
| `groups.peer.invite` | Mint one target-issued room/profile grant for a prospective room home. |
| `groups.peer.register` | Register and probe one scoped peer route on the room home. |
| `groups.peer.revoke` | Revoke one target-issued grant using its exact profile scope. |
| `groups.promote` | Continue a replicated room on this gateway at epoch + 1; requires confirm=true. |
| `groups.rename` | Rename one hosted room atomically with its replay event. |
| `groups.replica_state` | The local replica's coverage and authority lineage for one room. |
| `groups.replicate` | Persist one authority-stamped replay page into the local replica store; idempotent. |
| `groups.retry` | Retry one indeterminate room task after explicit user confirmation. |
| `groups.send` | Append one inert message.user event idempotently; the actor is server-owned. |
| `groups.state` | One hosted room's replay cursor and fenced authority state, plus live driver status. |
| `groups.stop` | Durably cancel queued or running work for one hosted room. |
| `handoff.fail` | Fail a not-yet-claimed handoff (client poll timeout); CAS against the watcher. |
| `handoff.request` | Queue a handoff to a messaging platform's home channel; the gateway watcher claims it. |
| `handoff.state` | Poll the handoff row for this session. |
| `i18n.catalog` | Pack + overlay messages for one language and surface; the renderer merges them over its bundled catalog. |
| `i18n.languages` | Every language some layer supplies (bundled ∪ user overlay ∪ plugin packs), en first. |
| `image.attach` | Queue a gateway-visible image file for the next turn. |
| `image.attach_bytes` | Queue an image uploaded as base64 (remote client); reply mirrors image.attach. |
| `image.detach` | Drop a queued image before the turn is sent. |
| `image.generate` | Generate an image through the tool's provider dispatcher and hand the renderer a data URL. |
| `image.render` | Lay out a local image for an inline terminal preview (kitty placeholders or half-blocks). |
| `input.detect_drop` | Recognise a terminal file drop pasted into the composer and turn it into an attachment. |
| `insights.get` | Session/message counts over the last ``days`` for the (optionally scoped) profile store. |
| `learning.delete` | Archive a skill (restorable via curator) or remove a memory chunk. |
| `learning.detail` | Node content (SKILL.md or memory chunk) for an edit prefill. |
| `learning.edit` | Rewrite a node's content (SKILL.md or memory chunk). |
| `learning.frames` | Pre-render the /journey timeline (frames + legend/summary) so the TUI walks it locally. |
| `llm.oneshot` | Stateless one-shot LLM completion (titles, ideas) on the session's or the task backend. |
| `machine.facts` | Facts about the machine running this backend and its OS account, for the desktop first run. |
| `mcp.catalog` | Deprecated: always ``{servers: []}`` (the bundled MCP catalog is gone); removed next release. |
| `mcp.servers.add` | Add a server to the profile's config from a CLI preset and/or an explicit config. |
| `mcp.servers.list` | Configured MCP servers for the (scoped) profile, secrets redacted to env-key names. |
| `mcp.servers.oauth.callback` | Relay a client-captured redirect into a client_redirect_uri flow. |
| `mcp.servers.oauth.cancel` | Cancel a flow owned by the resolved profile, waking its callback worker. |
| `mcp.servers.oauth.poll` | Poll a flow; approved persists tokens for the profile and returns the probed tools. |
| `mcp.servers.oauth.start` | Begin a PKCE OAuth flow; the client opens auth_url and polls mcp.servers.oauth.poll. |
| `mcp.servers.remove` | Drop a server from the profile's config.yaml. |
| `mcp.servers.set_api_key` | Store a credential in the profile's .env and reference it from the server config (header or env). |
| `mcp.servers.status` | Cached runtime state per configured server; never connects, probes, or starts auth. |
| `mcp.servers.test` | Return live server tools when connected (unless refresh=true), else probe; OAuth without token is not ok. |
| `message.react` | Set/clear one author's emoji reaction on a message; returns the row's full reaction list. |
| `model.disconnect` | Remove every credential (env keys and OAuth state) for a provider. |
| `model.options` | Provider/model inventory for the picker, layered over the session's live provider when given. |
| `model.save_key` | Save an API key for a provider and return its refreshed inventory row. |
| `onboarding.set_run` | Write onboarding.run in the root profile's config.yaml; answers the new state. |
| `onboarding.skip` | Skip setup: end the session's onboarding run and close the card that waits. |
| `onboarding.start` | Open the onboarding chat in the default profile: create it, write its run record and play the opening. |
| `onboarding.state` | Whether desktop first-run onboarding is due, and the chat in progress; reads the root profile's config. |
| `paste.collapse` | Spill a large paste to a file and hand back the inline placeholder. |
| `pdf.attach` | Render a PDF's pages to PNG and queue them as images for the next turn. |
| `pet.cancel` | Stop an in-flight pet generate/hatch by token (idempotent). |
| `pet.cells` | Half-block cell frames (or a kitty placement) for one pet state. |
| `pet.disable` | Turn the pet display off from the desktop picker. |
| `pet.export` | Export an installed pet as a re-importable .zip. |
| `pet.gallery` | Petdex gallery + local install state (installed-only offline); localOnly skips the remote manifest. |
| `pet.generate` | Candidate base looks for a new pet (draft step); drafts also stream via pet.generate.progress. |
| `pet.generate.status` | Whether pet generation is possible (a reference-capable image backend) and which providers. |
| `pet.hatch` | Turn a base draft into a full spritesheet pet; progress streams via pet.hatch.progress. |
| `pet.info` | Active pet for sprite renderers: spritesheet (base64) + frame geometry + state-row taxonomy. |
| `pet.info.meta` | Cheap active-pet metadata used to avoid full payload refreshes. |
| `pet.remove` | Uninstall a pet (delete its directory); if it was active, turn the display off. |
| `pet.rename` | Rename a pet's display name + realign its slug/dir; follows the active slug in config. |
| `pet.scale` | Persist display.pet.scale (clamped to engine bounds) from the desktop slider. |
| `pet.select` | Adopt a pet: install (if needed) + activate; writes display.pet.* to config. |
| `pet.thumb` | Idle-frame PNG data URI for the picker (desktop CSP breaks CDN <img>). |
| `ping` | Cheapest liveness probe; answered on the WS reader thread even while every agent is mid-turn. |
| `plugins.catalog.lookup` | One curated plugin-catalog entry by name, from the backend's live catalog (cached, with the in-tree fallback and kill list); backs hermes://plugin/install?catalog= deep links. |
| `plugins.list` | Loaded plugin manager entries (legacy flat view); the Plugins Hub uses plugins.manage list. |
| `plugins.manage` | Plugins Hub backend: list installed plugins, toggle, git-install, re-pin a catalog install, or remove a user install. |
| `preview.restart` | Spawn a hidden agent that brings the desktop preview's dev server back up. |
| `process.kill` | Kill one background process the caller's session owns and return its output snapshot. |
| `process.list` | Background processes owned by the caller's session (desktop status stack poll). |
| `process.stop` | ``/stop``: on the shared owner, kill the background processes ``session_id`` owns (required); a standalone sidecar kills every process it holds. Answers the count killed. |
| `profiles.configure` | Editor Save: apply any subset of a profile's sections and report each one. |
| `profiles.create` | Create a profile (ws twin of POST /api/profiles), mirroring launch credentials by default. |
| `profiles.describe` | Everything the profile editor shows: soul, model pin, skills, toolsets, MCP servers. |
| `profiles.get_asset` | A profile asset as a data URL. |
| `profiles.list` | Roster of profiles with previews so a client paints without N follow-up calls. |
| `profiles.set_asset` | Store or clear a profile asset (avatar) atomically. |
| `project.facts` | Structured project facts for a cwd so UIs don't re-sniff the workspace. |
| `projects.add_folder` | Attach a folder to a project (optionally as its primary path). |
| `projects.archive` | Archive (or with ``restore`` un-archive) a project; answers the full listing. |
| `projects.create` | Create a project from a name + folders; duplicate primary paths are refused (5063). |
| `projects.delete` | Delete a project and its folders; answers the full listing. |
| `projects.discover_repos` | Repos for the desktop overview: scanned-from-disk (cached) ∪ session-derived. |
| `projects.for_cwd` | Which project (if any) owns a directory, plus the resolved cwd and its git branch. |
| `projects.get` | One stored project with its folders. |
| `projects.list` | Every project of the profile (archived included) plus which one is active. |
| `projects.project_sessions` | Fully hydrated lanes for one project, from the same grouping as projects.tree. |
| `projects.record_repos` | Persist repo roots found by the client's (desktop-side) scan; return the merged list. |
| `projects.remove_folder` | Detach a folder from a project. |
| `projects.set_active` | Switch (or clear) the active project for the profile. |
| `projects.set_primary` | Make one attached folder the project's primary path. |
| `projects.tree` | Project → repo → lane overview with counts and a few preview sessions per project. |
| `projects.update` | Patch a project's display fields; answers the refreshed project. |
| `prompt.background` | Run a task on a fresh agent in the background; the answer arrives as background.complete. |
| `prompt.btw` | Side question over a snapshot of the live conversation; the answer arrives as btw.complete. |
| `prompt.submit` | Send a user turn to a live session; busy sessions queue / steer / redirect instead of refusing. |
| `reload.env` | Re-read ~/.hermes/.env (CLI /reload parity); built agents keep their pool until /new. |
| `reload.mcp` | Tear down and rediscover MCP servers for every live session (prompt cache is invalidated). |
| `request.answer` | Answer an open server→client request from a client that never received the frame. |
| `rollback.diff` | Diff between a checkpoint and the working tree, with an ANSI rendering sized to the TUI. |
| `rollback.list` | Checkpoints for the session's cwd; ``enabled: false`` when checkpointing is off. |
| `rollback.restore` | Restore the working tree (or one file) to a checkpoint by hash or 1-based index. |
| `session.activate` | Attach the frontend to a live session without closing the previously focused one. |
| `session.active_list` | Live sessions in this process, insertion order (not a DB browser). |
| `session.archive` | Set/clear archived (soft-hide, messages kept) on a session + lineage; Desktop PATCH parity. |
| `session.branch` | Fork a live session into a new stored child that shares the parent's history so far. |
| `session.branch_stored` | Whole-session branch of a stored parent: the owning backend reads and copies the transcript, which never crosses the wire (a separate method so an older gateway fails loudly, not with an empty branch). |
| `session.branch_whole` | session.branch of the whole history without echoing the copied transcript back. |
| `session.close` | Tear down a live session (its stored row stays resumable). |
| `session.compress` | Manual /compress of an idle session, optionally focused on a topic. |
| `session.context_breakdown` | Cursor-style split of the context window by category. |
| `session.control` | Run one allowlisted goal / loop / subgoal / heartbeat action and return the exact resulting snapshot. |
| `session.control.read` | Stable, allowlisted snapshot of one live session's goal / loop / heartbeat state. |
| `session.create` | Mint a live session (agent builds after the reply); a DB row appears on the first prompt unless seeded. |
| `session.cwd.set` | Change a live, idle session's working directory. |
| `session.delete` | Delete a stored session + transcripts; refused while it is live here. |
| `session.events.since` | Replay events after a seq watermark on WS reconnect; truncated means refetch state. |
| `session.events.stats` | Replay-buffer occupancy telemetry (ops/debug). |
| `session.foreign.import` | Import a foreign session into this profile's history (idempotent per origin). |
| `session.foreign.list` | One page of Claude Code / Codex sessions found on the serving backend. |
| `session.foreign.preview` | Preview a foreign session's tail before importing it. |
| `session.history` | The durable display transcript (ancestors included, row ids attached). |
| `session.interrupt` | Stop the running turn (and streaming TTS); retires the crash-recovery marker. |
| `session.list` | Human-facing stored sessions, most recent first (sub-agent / kanban sources denied). |
| `session.most_recent` | Most recent human-facing session; errors fold into a null session_id. |
| `session.redirect` | Redirect the active turn (queued for the next turn while the agent is still building). |
| `session.resume` | Attach to a stored session: reuse it if live here, else lazy / deferred / cold / eager rebuild. |
| `session.save` | Export the transcript to ~/.hermes/sessions/saved (classic /save). |
| `session.set_hidden` | Set/clear hidden (out of the default list, still resumable by its owner) on a session + lineage. |
| `session.status` | Rendered /status text for the session. |
| `session.steer` | Inject text into the next tool result without interrupting the turn. |
| `session.title` | Read or set a live session's title; a title set before the row exists is queued. |
| `session.undo` | Drop the last user turn (and everything after it) from an idle session. |
| `session.usage` | Token / context / cost counters for the session (+ Nous credit lines when available). |
| `session.workspace.move` | Re-home a stored session's workspace; git identity is replaced and a live agent follows. |
| `setup.runtime_check` | Strict provider check through the same runtime resolution the agent uses on session creation. |
| `setup.status` | Loose provider check: is ANY provider auth state discoverable for the (launch or named) profile. |
| `shared_metrics.desktop_daily` | Record one finished Desktop day (mode use + button presses); recorded=false keeps it for a retry. |
| `shared_metrics.desktop_dislike` | Count one Desktop dislike signal (fire-and-forget; capped per signal per day; a no-op unless on). |
| `shared_metrics.desktop_feature_use` | Count one Desktop area used today (fire-and-forget; once per area per UTC day; a no-op unless on). |
| `shared_metrics.desktop_friction` | Count one Desktop friction event (fire-and-forget; capped per day; a no-op unless on). |
| `shared_metrics.desktop_long_frames` | Record one finished Desktop day's long-frame histogram (uncapped); recorded=false keeps it for a retry. |
| `shared_metrics.desktop_onboarding` | Count one Desktop first-run step transition (fire-and-forget; once per step+event; a no-op unless on). |
| `shared_metrics.set` | Write both shared-metrics opt-ins at once (send requires collection) and reconcile consent windows. |
| `shared_metrics.slash_command` | Count one user-typed slash command (fire-and-forget; a no-op unless shared metrics are on). |
| `shared_metrics.startup_latency` | Record one client launch-to-ready latency (fire-and-forget; a no-op unless shared metrics are on). |
| `shared_metrics.status` | Pure read of the focused profile's shared-metrics opt-ins (collection, upload, answered). |
| `shared_metrics.update_run` | Count one Desktop packaged self-update outcome (fire-and-forget; a no-op unless shared metrics are on). |
| `shell.exec` | Run a safe (non-dangerous) shell command captured for ``!cmd`` / inline substitution. |
| `skills.manage` | Skills hub backend: list the profile's skills or search / browse / inspect / install from the hub. |
| `skills.reload` | Re-scan skill dirs; the pre-rendered ``output`` is what /reload skills prints. |
| `slash.exec` | Execute a slash command against the session's slash worker (or a live/plugin shortcut). |
| `spawn_tree.list` | Saved spawn-tree snapshots, newest first. |
| `spawn_tree.load` | Read one saved spawn-tree snapshot (path must be under the spawn-trees root). |
| `spawn_tree.save` | Persist a finished delegation tree snapshot under the session's spawn-trees dir. |
| `subagent.interrupt` | Hard-interrupt one owned child; ``found`` is false when it already finished. |
| `subagent.list` | Live children owned by this session (other sessions' children never leak). |
| `subagent.roster` | Per-conversation counts of live delegated children and running background processes, limited to conversations stored in the named profile (launch profile when omitted). Needs no attached session. |
| `subagent.steer` | Queue steering text into a live delegated child owned by this session. |
| `subagent.tail` | Last 16KB of an owned child's live transcript. |
| `subscription.change` | Schedule a downgrade / same-price change or a period-end cancellation. |
| `subscription.preview` | Chargeless quote of what a plan change would do (billing:manage). |
| `subscription.resume` | Clear a scheduled downgrade / cancellation (re-enables recurring spend). |
| `subscription.state` | Current plan, tier catalog and usage for the picker; fail-open when logged out. |
| `subscription.upgrade` | Prorate, charge and flip the plan (billing:manage, idempotent). |
| `system.battery` | Host battery for the status bar; always resolves, ``available: false`` when unreadable. |
| `terminal.resize` | Record the client's column width for server-side rendering. |
| `tools.configure` | Persist a toolset / MCP enable-disable change and rebuild the session agent so it takes effect now. |
| `tools.list` | Every toolset with its resolved tool names, flagged against the session's (or config's) enabled set. |
| `tools.show` | The /tools listing grouped by toolset, including tools deferred behind the tool_search bridge. |
| `toolsets.list` | Toolset summaries (no tool names) for the desktop Toolsets tab. |
| `usage.bars` | Two-bar dollar usage view shared by /usage, /topup and /subscription; fail-open to unavailable. |
| `vault.add` | Add a login / payment / address item to the local vault. |
| `vault.list` | Metadata-only listing across the local vault and every unlocked password manager. |
| `vault.lock` | Forget a manager's session token (every manager when no name is given). |
| `vault.preview.fill` | Fill a saved login into the in-app browser tab the renderer pinned (never submits). |
| `vault.remove` | Remove a local vault item by id. |
| `vault.source.set` | Enable or disable an external password manager (disabling also locks it). |
| `vault.sources` | Status of every login source (local vault + detected password managers). |
| `vault.unlock` | Unlock a password manager for this session with its master password. |
| `verification.status` | Best known verification evidence for a cwd/session; read-only, never runs checks. |
| `voice.record` | VAD-bounded push-to-talk; the transcript arrives as a voice.transcript event. |
| `voice.toggle` | /voice parity: report, flip voice mode on/off, or toggle speech output. |
| `voice.tts` | Speak text through the backend TTS engine (barge-in aware). |
| `wake.feed` | Push client-captured PCM into the armed detector (mic-less remote backends). |
| `wake.pause` | Release the mic (e.g. while the desktop's browser captures audio). |
| `wake.resume` | Reclaim the mic after a pause; no-op if the listener isn't armed. |
| `wake.start` | Arm the wake-word listener for the calling surface; refusals explain why. |
| `wake.status` | Everything a client needs to draw the wake-word state and decide whether to (re)arm. |
| `wake.stop` | Stop this surface's listener; persist also writes wake_word.enabled: false. |

## Contract usage

The upstream contract is generated from the Hermes gateway's `tui_gateway/contracts`. It is the source of truth for method parameter/result schemas. Mobile-side typed parameter classes are under `app/src/main/java/com/m57/hermescontrol/data/ws/contract/`. The original `AGENTS.md` requires gateway calls to use typed descriptors and the contract tests to guard method/schema drift.

Before implementation, resolve each `$ref` under `components.schemas` and preserve optional-field omission semantics. Do not infer parameters from the method name or summary.