<script setup lang="ts">
import { onMounted, onUnmounted, ref, watch } from "vue";
import type { HostedCapabilities, HostedEvent, HostedRoom, HostedRoomSnapshot } from "@hermes-web/shared/types";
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
    events.value = [...log.events].sort((a, b) => a.seq - b.seq);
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
    const merged = new Map(events.value.map(event => [event.event_id, event]));
    for (const event of log.events) merged.set(event.event_id, event);
    events.value = [...merged.values()].sort((a, b) => a.seq - b.seq);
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
            <span class="room-state">{{ driverLabel() }}</span>
          </header>
          <p v-if="snapshot.driver_status?.last_error" class="error">{{ snapshot.driver_status.last_error }}</p>
          <section class="detail-section">
            <h4>Members</h4>
            <div v-if="!snapshot.room.members.length" class="muted">No member roster available.</div>
            <div v-for="member in snapshot.room.members" :key="member.member_id || member.profile || member.handle || member.display_name || 'unknown'" class="member-row">
              <strong>{{ memberName(member) }}</strong><span class="muted">{{ member.profile || member.member_id || "" }}</span>
            </div>
          </section>
          <section v-if="snapshot.context" class="detail-section">
            <h4>Room context</h4><p>{{ snapshot.context.purpose }}</p><p class="muted">{{ snapshot.context.notes }}</p>
            <span class="muted">Routing: {{ snapshot.context.routing }}</span>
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
    <p class="muted">This web slice is read-only. Sending messages, stopping runs, retrying tasks, resolving approvals and editing room context are not yet ported.</p>
  </section>
</template>

<style scoped>
.hosted-rooms{display:grid;gap:14px;max-width:1200px;margin:auto}.page-heading,.detail-heading,.event-meta{display:flex;align-items:center;justify-content:space-between;gap:12px}.page-heading h2,.detail-heading h3{margin:0}.muted{color:var(--md-sys-color-on-surface-variant)}.control,.room-item{border:1px solid var(--md-sys-color-outline-variant);border-radius:12px;background:var(--md-sys-color-surface-container);color:var(--md-sys-color-on-surface);padding:10px;cursor:pointer}.room-layout{display:grid;grid-template-columns:minmax(230px,0.8fr) minmax(0,2fr);gap:14px;align-items:start}.room-list,.room-detail{padding:14px;min-width:0}.room-list h3{margin:0 0 10px}.room-list{display:grid;gap:8px}.room-item{display:grid;text-align:left;gap:4px}.room-item.selected{border-color:var(--md-sys-color-primary);background:var(--md-sys-color-secondary-container)}.room-item span{overflow-wrap:anywhere}.room-state{font-size:12px;border-radius:999px;padding:4px 9px;background:var(--md-sys-color-surface-container-high);white-space:nowrap}.detail-section{border-top:1px solid var(--md-sys-color-outline-variant);padding-top:12px;margin-top:14px}.detail-section h4{margin:0 0 8px}.member-row{display:flex;justify-content:space-between;gap:12px;padding:7px 0}.event-row{border:1px solid var(--md-sys-color-outline-variant);border-radius:10px;padding:10px;margin-top:8px;min-width:0}.event-meta time{font-size:12px;color:var(--md-sys-color-on-surface-variant)}.event-row pre{white-space:pre-wrap;overflow-wrap:anywhere;font:inherit;margin:8px 0 0}.empty-state{text-align:center;padding:40px 12px}.error{color:var(--md-sys-color-error)}.notice{color:var(--md-sys-color-primary)}@media(max-width:760px){.room-layout{grid-template-columns:1fr}.page-heading,.detail-heading{align-items:flex-start;flex-direction:column}}
</style>
