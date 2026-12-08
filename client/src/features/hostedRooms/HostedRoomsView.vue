<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import type { HostedCapabilities, HostedEvent, HostedRoom, HostedRoomSnapshot, HostedTask } from "@hermes-web/shared/types";
import type { ParsedGatewayEvent } from "../../services/gateway/eventParser";
import { hostedPollIntervalMs, type HermesHostedRoomsService } from "../../services/hostedRooms/hostedRoomsService";

const props = defineProps<{ service: HermesHostedRoomsService; profile: string }>();
const capabilities = ref<HostedCapabilities | null>(null);
const rooms = ref<HostedRoom[]>([]);
const selectedRoomId = ref<string | null>(null);
const snapshot = ref<HostedRoomSnapshot | null>(null);
const events = ref<HostedEvent[]>([]);
const loading = ref(false);
const detailLoading = ref(false);
const error = ref("");
const notice = ref("");
const messageDraft = ref("");
const sending = ref(false);
const pendingSend = ref<{ eventId: string; text: string } | null>(null);
const stopping = ref(false);
const taskBusy = ref<string | null>(null);
const contextPurpose = ref("");
const contextNotes = ref("");
const contextRouting = ref<"inherit" | "everyone" | "lead">("inherit");
const contextLeadMemberId = ref("");
const contextDirty = ref(false);
const contextSaving = ref(false);
const pendingContextSave = ref<{ eventId: string; purpose: string; notes: string; routing?: "everyone" | "lead"; leadMemberId?: string } | null>(null);
let generation = 0;
let unsubscribeEvents: (() => void) | null = null;
let pollTimer: ReturnType<typeof setTimeout> | null = null;
let lastReadFailed = false;

function eventText(event: HostedEvent): string {
  const payload = event.payload ?? {};
  const text = payload.text ?? payload.content ?? payload.message;
  return typeof text === "string" ? text : JSON.stringify(payload, null, 2);
}
function formatTime(value?: number | null): string {
  if (!value || !Number.isFinite(value)) return "Time unavailable";
  return new Date(value * 1000).toLocaleString();
}
function memberName(member: HostedRoom["members"][number]): string {
  return member.display_name || member.handle || member.profile || member.member_id || "Unknown member";
}
function canMutateRoom(): boolean {
  return capabilities.value?.supported === true && capabilities.value.driver && snapshot.value?.driver_status?.running === true && !snapshot.value.room.disbanded_at && !detailLoading.value && !sending.value && !stopping.value && !taskBusy.value;
}
function canEditContext(): boolean {
  return capabilities.value?.context_supported === true && !!snapshot.value?.context && !snapshot.value.room.disbanded_at && !detailLoading.value && !contextSaving.value && !sending.value && !stopping.value && !taskBusy.value;
}

function driverLabel(): string {
  const status = snapshot.value?.driver_status;
  if (!status) return "Driver status unavailable";
  if (status.blocked) return "Blocked";
  if (status.working) return "Working";
  return status.running ? "Running · idle" : "Stopped";
}

function clearPoll(): void {
  if (pollTimer !== null) clearTimeout(pollTimer);
  pollTimer = null;
}

function schedulePoll(): void {
  clearPoll();
  if (!selectedRoomId.value || document.visibilityState !== "visible") return;
  const delay = hostedPollIntervalMs(snapshot.value?.change_events === true, lastReadFailed);
  pollTimer = setTimeout(async () => {
    await refreshSelectedRoom();
    schedulePoll();
  }, delay);
}

async function openRoom(roomId: string): Promise<void> {
  const current = generation;
  if (selectedRoomId.value !== roomId && (pendingSend.value || pendingContextSave.value)) {
    error.value = "Resolve or explicitly retry the pending room operation before switching rooms.";
    return;
  }
  selectedRoomId.value = roomId;
  lastReadFailed = false;
  clearPoll();
  detailLoading.value = true;
  error.value = "";
  try {
    const [state, log] = await Promise.all([
      props.service.state(props.profile, roomId),
      props.service.log(props.profile, roomId, 0, capabilities.value?.max_log_limit || 100)
    ]);
    if (current !== generation || selectedRoomId.value !== roomId) return;
    snapshot.value = state;
    syncContextDraft(state);
    events.value = [...log.events].sort((a, b) => a.seq - b.seq);
    await reconcilePendingSend();
    lastReadFailed = false;
  } catch (cause) {
    if (current === generation) { lastReadFailed = true; error.value = cause instanceof Error ? cause.message : "Could not load hosted room."; }
  } finally {
    if (current === generation) {
      detailLoading.value = false;
      schedulePoll();
    }
  }
}

async function refreshSelectedRoom(): Promise<void> {
  const roomId = selectedRoomId.value;
  if (!roomId) return;
  const current = generation;
  const service = props.service;
  detailLoading.value = true;
  try {
    const sinceSeq = events.value.reduce((latest, event) => Math.max(latest, event.seq), 0);
    const [state, log] = await Promise.all([
      service.state(props.profile, roomId),
      service.log(props.profile, roomId, sinceSeq, capabilities.value?.max_log_limit || 100)
    ]);
    if (current !== generation || service !== props.service || selectedRoomId.value !== roomId) return;
    snapshot.value = state;
    syncContextDraft(state);
    const merged = new Map(events.value.map(event => [event.event_id, event]));
    for (const event of log.events) merged.set(event.event_id, event);
    events.value = [...merged.values()].sort((a, b) => a.seq - b.seq);
    await reconcilePendingSend();
    lastReadFailed = false;
  } catch (cause) {
    if (current === generation) {
      lastReadFailed = true;
      error.value = cause instanceof Error ? cause.message : "Could not refresh hosted room.";
    }
  } finally {
    if (current === generation) {
      detailLoading.value = false;
      schedulePoll();
    }
  }
}


function syncContextDraft(state: HostedRoomSnapshot): void {
  if (!contextDirty.value && state.context) {
    contextPurpose.value = state.context.purpose;
    contextNotes.value = state.context.notes;
    contextRouting.value = "inherit";
    contextLeadMemberId.value = state.context.lead_member_id || "";
  }
}

function newEventId(): string {
  return crypto.randomUUID();
}

async function wireEventId(id: string): Promise<string> {
  const bytes = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(id));
  const hex = [...new Uint8Array(bytes)].map(value => value.toString(16).padStart(2, "0")).join("");
  return `user:${hex}`;
}

async function reconcilePendingSend(): Promise<void> {
  const pending = pendingSend.value;
  if (!pending) return;
  const expected = await wireEventId(pending.eventId);
  if (events.value.some(event => event.event_id === expected)) {
    pendingSend.value = null;
    notice.value = "The gateway confirmed the previously pending message.";
  }
}

async function sendMessage(retry = false): Promise<void> {
  const roomId = selectedRoomId.value;
  if (!roomId || sending.value || !canMutateRoom()) return;
  const pending = retry ? pendingSend.value : (messageDraft.value.trim() ? { eventId: newEventId(), text: messageDraft.value } : null);
  if (!pending || (!retry && pendingSend.value)) return;
  if (!retry) pendingSend.value = pending;
  sending.value = true;
  error.value = "";
  try {
    await props.service.send(props.profile, roomId, pending.eventId, pending.text);
    pendingSend.value = null;
    messageDraft.value = "";
    notice.value = "Message accepted by the hosted room.";
    await refreshSelectedRoom();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Message delivery could not be confirmed.";
    // Keep the exact event ID and payload. Only the explicit Retry action can retransmit it.
  } finally { sending.value = false; }
}

async function stopRoom(): Promise<void> {
  const roomId = selectedRoomId.value;
  if (!roomId || stopping.value || !canMutateRoom()) return;
  stopping.value = true;
  error.value = "";
  try {
    await props.service.stop(props.profile, roomId, newEventId());
    notice.value = "Stop request accepted.";
    await refreshSelectedRoom();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not stop hosted room."; }
  finally { stopping.value = false; }
}

async function retryTask(task: HostedTask): Promise<void> {
  const roomId = selectedRoomId.value;
  const key = `${task.member_id}:${task.task_id}:${task.execution_generation}`;
  if (!roomId || task.kind !== "retry" || taskBusy.value || !canMutateRoom()) return;
  const stillPending = snapshot.value?.driver_status?.pending_actions.some(item =>
    item.kind === task.kind && item.member_id === task.member_id && item.task_id === task.task_id &&
    item.execution_generation === task.execution_generation
  );
  if (!stillPending) { error.value = "This retry action is no longer available."; return; }
  taskBusy.value = key;
  error.value = "";
  try {
    await props.service.retry(props.profile, roomId, task);
    notice.value = "Retry request accepted.";
    await refreshSelectedRoom();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not retry hosted task."; }
  finally { taskBusy.value = null; }
}

async function approveTask(task: HostedTask, choice: "once" | "deny"): Promise<void> {
  const roomId = selectedRoomId.value;
  const key = `${task.member_id}:${task.task_id}:${task.execution_generation}`;
  if (!roomId || task.kind !== "approval" || taskBusy.value || !canMutateRoom()) return;
  const stillPending = snapshot.value?.driver_status?.pending_actions.some(item =>
    item.kind === task.kind && item.member_id === task.member_id && item.task_id === task.task_id &&
    item.execution_generation === task.execution_generation && item.request_id === task.request_id
  );
  if (!stillPending) { error.value = "This approval request is no longer available."; return; }
  taskBusy.value = key;
  error.value = "";
  try {
    await props.service.approve(props.profile, roomId, task, choice);
    notice.value = choice === "once" ? "Approval granted once." : "Approval denied.";
    await refreshSelectedRoom();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not resolve hosted approval."; }
  finally { taskBusy.value = null; }
}

async function saveContext(retry = false): Promise<void> {
  const roomId = selectedRoomId.value;
  if (!roomId || contextSaving.value || !canEditContext()) return;
  const pending = retry ? pendingContextSave.value : {
    eventId: newEventId(),
    purpose: contextPurpose.value,
    notes: contextNotes.value,
    ...(contextRouting.value !== "inherit" ? { routing: contextRouting.value } : {}),
    ...(contextRouting.value === "lead" ? { leadMemberId: contextLeadMemberId.value } : {}),
    ...(contextRouting.value === "everyone" ? { leadMemberId: "" } : {})
  };
  if (!pending) return;
  if (pending.routing === "lead" && !pending.leadMemberId) { error.value = "Choose a room member as the lead."; return; }
  if (!retry && pendingContextSave.value) return;
  pendingContextSave.value = pending;
  contextSaving.value = true;
  error.value = "";
  try {
    const receipt = await props.service.context(props.profile, roomId, pending.eventId, pending.purpose, pending.notes, pending.routing, pending.leadMemberId);
    snapshot.value = snapshot.value ? { ...snapshot.value, context: receipt.context } : snapshot.value;
    pendingContextSave.value = null;
    contextDirty.value = false;
    notice.value = "Room context saved.";
    await refreshSelectedRoom();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Context save could not be confirmed.";
    // Keep the original event ID and full payload for an explicit idempotent retry.
  } finally { contextSaving.value = false; }
}

function discardPendingContextSave(): void {
  pendingContextSave.value = null;
  contextDirty.value = false;
  if (snapshot.value) syncContextDraft(snapshot.value);
  notice.value = "The unconfirmed context save was discarded locally. Refresh to inspect the server state.";
}

function handleGatewayEvent(event: ParsedGatewayEvent): void {
  if (event.type !== "groups.changed") return;
  if (!event.roomIds) {
    void load();
    return;
  }
  const roomId = selectedRoomId.value;
  if (roomId && event.roomIds.includes(roomId)) void refreshSelectedRoom();
}

function onVisibilityChange(): void {
  if (document.visibilityState === "visible") schedulePoll();
  else clearPoll();
}

function subscribeToGatewayEvents(): void {
  unsubscribeEvents?.();
  unsubscribeEvents = props.service.subscribe(handleGatewayEvent);
}

async function load(): Promise<void> {
  const current = ++generation;
  clearPoll();
  lastReadFailed = false;
  const service = props.service;
  loading.value = true;
  error.value = "";
  notice.value = "";
  snapshot.value = null;
  events.value = [];
  try {
    const caps = await service.capabilities(props.profile);
    if (current !== generation || service !== props.service) return;
    capabilities.value = caps;
    if (!caps.supported) {
      rooms.value = [];
      selectedRoomId.value = null;
      notice.value = "This gateway does not advertise the supported hosted-room protocol v2.";
      return;
    }
    const result = await service.list(props.profile);
    if (current !== generation || service !== props.service) return;
    rooms.value = result.rooms;
    if (selectedRoomId.value && !result.rooms.some(room => room.room_id === selectedRoomId.value)) selectedRoomId.value = null;
    if (selectedRoomId.value) await openRoom(selectedRoomId.value);
  } catch (cause) {
    if (current === generation) { lastReadFailed = true; error.value = cause instanceof Error ? cause.message : "Could not load hosted rooms."; }
  } finally {
    if (current === generation) loading.value = false;
  }
}

watch(() => [props.service, props.profile] as const, () => {
  generation++;
  pendingSend.value = null;
  pendingContextSave.value = null;
  contextDirty.value = false;
  subscribeToGatewayEvents();
  clearPoll();
  lastReadFailed = false;
  capabilities.value = null;
  rooms.value = [];
  selectedRoomId.value = null;
  snapshot.value = null;
  events.value = [];
  void load();
});
onMounted(() => {
  subscribeToGatewayEvents();
  document.addEventListener("visibilitychange", onVisibilityChange);
  void load();
});
onUnmounted(() => {
  generation++;
  clearPoll();
  unsubscribeEvents?.();
  unsubscribeEvents = null;
  document.removeEventListener("visibilitychange", onVisibilityChange);
});
</script>

<template>
  <section class="hosted-rooms">
    <header class="page-heading">
      <div><h2>Hosted rooms</h2><p class="muted">Inspect hosted group sessions, member rosters, driver state and event history.</p></div>
      <button class="control" type="button" :disabled="loading || detailLoading" @click="load">{{ loading ? "Refreshing…" : "Refresh" }}</button>
    </header>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <div v-if="loading && !capabilities" class="panel">Checking hosted-room capabilities…</div>
    <div v-else-if="capabilities?.supported" class="room-layout">
      <aside class="room-list panel">
        <h3>Rooms <span class="muted">({{ rooms.length }})</span></h3>
        <p v-if="!rooms.length && !loading" class="muted">No hosted rooms were returned for this profile.</p>
        <button v-for="room in rooms" :key="room.room_id" class="room-item" :class="{ selected: selectedRoomId === room.room_id }" type="button" @click="openRoom(room.room_id)">
          <strong>{{ room.name }}</strong>
          <span class="muted">{{ room.room_id }}</span>
          <span class="muted">{{ room.members.length }} members · seq {{ room.latest_seq ?? 0 }}</span>
          <span v-if="room.disbanded_at" class="room-state">Disbanded</span>
        </button>
      </aside>
      <main class="room-detail panel">
        <template v-if="selectedRoomId && snapshot">
          <header class="detail-heading">
            <div><h3>{{ snapshot.room.name }}</h3><p class="muted">{{ snapshot.room.room_id }}</p></div>
            <div class="detail-actions">
              <span class="room-state">{{ driverLabel() }}</span>
              <button v-if="snapshot.driver_status?.running && !snapshot.room.disbanded_at" class="danger-button" type="button" :disabled="stopping || detailLoading" @click="stopRoom">{{ stopping ? "Stopping…" : "Stop room" }}</button>
            </div>
          </header>
          <section v-if="snapshot.driver_status?.pending_actions?.length" class="detail-section">
            <h4>Pending actions</h4>
            <article v-for="task in snapshot.driver_status.pending_actions" :key="`${task.member_id}:${task.task_id}:${task.execution_generation}`" class="task-card">
              <strong>{{ task.kind === "approval" ? "Approval required" : "Retry available" }}</strong>
              <p class="muted">{{ task.member_id }} · {{ task.task_id }}</p>
              <template v-if="task.kind === 'approval'">
                <p>{{ task.approval?.description || task.approval?.reason || task.approval?.command }}</p>
                <div class="detail-actions">
                  <button v-if="task.approval?.choices.includes('once')" class="control" type="button" :disabled="!!taskBusy" @click="approveTask(task, 'once')">Approve once</button>
                  <button v-if="task.approval?.choices.includes('deny')" class="danger-button" type="button" :disabled="!!taskBusy" @click="approveTask(task, 'deny')">Deny</button>
                </div>
              </template>
              <button v-else-if="task.kind === 'retry'" class="control" type="button" :disabled="!!taskBusy" @click="retryTask(task)">Retry task</button>
            </article>
          </section>

          <p v-if="snapshot.driver_status?.last_error" class="error">{{ snapshot.driver_status.last_error }}</p>
          <section class="detail-section">
            <h4>Members</h4>
            <div v-if="!snapshot.room.members.length" class="muted">No member roster available.</div>
            <div v-for="member in snapshot.room.members" :key="member.member_id || member.profile || member.handle || member.display_name || 'unknown'" class="member-row">
              <strong>{{ memberName(member) }}</strong><span class="muted">{{ member.profile || member.member_id || "" }}</span>
            </div>
          </section>
          
          <section v-if="snapshot.context && capabilities?.context_supported && !snapshot.room.disbanded_at" class="detail-section">
            <h4>Room context</h4><p class="muted">Current routing: {{ snapshot.context.routing }}</p>
            <form class="context-form" @submit.prevent="saveContext()">
              <label>Purpose<input v-model="contextPurpose" type="text" maxlength="500" @input="contextDirty = true" /></label>
              <label>Notes<textarea v-model="contextNotes" rows="3" maxlength="10000" @input="contextDirty = true" /></label>
              <label>Routing
                <select v-model="contextRouting" @change="contextDirty = true">
                  <option value="inherit">Keep current routing</option>
                  <option value="everyone">Everyone</option>
                  <option value="lead">Lead member</option>
                </select>
              </label>
              <label v-if="contextRouting === 'lead'">Lead member
                <select v-model="contextLeadMemberId" @change="contextDirty = true">
                  <option value="">Choose member</option>
                  <option v-for="member in snapshot.room.members" :key="member.member_id || member.profile || member.handle || member.display_name || 'unknown'" :value="member.member_id || ''">{{ memberName(member) }}</option>
                </select>
              </label>
              <div class="detail-actions">
                <button class="control" type="submit" :disabled="contextSaving || !!pendingContextSave || !contextDirty">{{ contextSaving ? "Saving…" : "Save context" }}</button>
                <button v-if="pendingContextSave" class="control" type="button" :disabled="contextSaving" @click="saveContext(true)">Retry uncertain save</button>
                <button v-if="pendingContextSave" class="danger-button" type="button" :disabled="contextSaving" @click="discardPendingContextSave">Discard local pending save</button>
              </div>
              <p v-if="pendingContextSave" class="muted">The previous save is unconfirmed. Retry uses the same event ID and payload.</p>
            </form>
          </section>
          <section class="detail-section">
            <h4>Send a message</h4>
            <form class="send-form" @submit.prevent="sendMessage()">
              <textarea v-model="messageDraft" rows="3" maxlength="20000" placeholder="Message the hosted room…" :disabled="sending || !!pendingSend || !canMutateRoom()" />
              <button class="control" type="submit" :disabled="sending || !!pendingSend || !messageDraft.trim() || !canMutateRoom()">Send message</button>
            </form>
            <div v-if="pendingSend" class="pending-send" role="status">
              <strong>Message delivery is unconfirmed</strong>
              <p>{{ pendingSend.text }}</p>
              <p class="muted">The message is not resent automatically. Retry keeps the same idempotency key.</p>
              <div class="detail-actions">
                <button class="control" type="button" :disabled="sending" @click="sendMessage(true)">Retry send</button>
                <button class="danger-button" type="button" :disabled="sending" @click="pendingSend = null">Discard local pending copy</button>
              </div>
            </div>
          </section>
          <section class="detail-section">
            <h4>Event history <span class="muted">({{ events.length }})</span></h4>
            <p v-if="detailLoading" class="muted">Loading room state and log…</p>
            <p v-else-if="!events.length" class="muted">No hosted-room events were returned.</p>
            <article v-for="event in events" :key="event.event_id" class="event-row">
              <div class="event-meta"><strong>#{{ event.seq }} · {{ event.kind }}</strong><time>{{ formatTime(event.created_at) }}</time></div>
              <pre>{{ eventText(event) }}</pre>
            </article>
          </section>
        </template>
        <div v-else-if="detailLoading" class="muted">Loading hosted room…</div>
        <div v-else class="empty-state"><h3>Select a room</h3><p class="muted">Choose a hosted room to inspect its state and event history.</p></div>
      </main>
    </div>

  </section>
</template>

<style scoped>
.hosted-rooms{display:grid;gap:14px;max-width:1200px;margin:auto}.page-heading,.detail-heading,.event-meta,.detail-actions{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.page-heading h2,.detail-heading h3{margin:0}.muted{color:var(--md-sys-color-on-surface-variant)}.control,.danger-button,.room-item{border:1px solid var(--md-sys-color-outline-variant);border-radius:12px;background:var(--md-sys-color-surface-container);color:var(--md-sys-color-on-surface);padding:10px;cursor:pointer}.room-layout{display:grid;grid-template-columns:minmax(230px,0.8fr) minmax(0,2fr);gap:14px;align-items:start}.room-list,.room-detail{padding:14px;min-width:0}.room-list h3{margin:0 0 10px}.room-list{display:grid;gap:8px}.room-item{display:grid;text-align:left;gap:4px}.danger-button{border:1px solid var(--md-sys-color-error);border-radius:12px;background:var(--md-sys-color-error-container);color:var(--md-sys-color-on-error-container);padding:10px;cursor:pointer}.task-card,.pending-send{border:1px solid var(--md-sys-color-outline-variant);border-radius:12px;padding:12px;margin-top:8px}.send-form,.context-form{display:grid;gap:10px}.send-form textarea,.context-form input,.context-form textarea,.context-form select{width:100%;box-sizing:border-box;border:1px solid var(--md-sys-color-outline-variant);border-radius:10px;padding:10px;background:var(--md-sys-color-surface);color:var(--md-sys-color-on-surface)}.context-form label{display:grid;gap:6px}.room-item.selected{border-color:var(--md-sys-color-primary);background:var(--md-sys-color-secondary-container)}.room-item span{overflow-wrap:anywhere}.room-state{font-size:12px;border-radius:999px;padding:4px 9px;background:var(--md-sys-color-surface-container-high);white-space:nowrap}.detail-section{border-top:1px solid var(--md-sys-color-outline-variant);padding-top:12px;margin-top:14px}.detail-section h4{margin:0 0 8px}.member-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0}.event-row{border:1px solid var(--md-sys-color-outline-variant);border-radius:10px;padding:10px;margin-top:8px;min-width:0}.event-meta time{font-size:12px;color:var(--md-sys-color-on-surface-variant)}.event-row pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:8px 0 0}.empty-state{text-align:center;padding:40px 12px}.error{color:var(--md-sys-color-error)}.notice{color:var(--md-sys-color-primary)}@media(max-width:760px){.room-layout{grid-template-columns:1fr}.page-heading,.detail-heading{align-items:flex-start;flex-direction:column}}
</style>
