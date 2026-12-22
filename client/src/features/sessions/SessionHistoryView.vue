<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import {
  flattenSessionsWithBranches,
  parseLenientNullableBoolean,
  sessionMessageDisplayReasoningText,
  sessionMessageTimestampMs,
  sessionMessageVisibleText,
  type SessionInfo,
  type SessionMessage,
  type SessionSearchResult,
  type SessionTreeItem,
  type ProjectInfo
} from "@hermes-web/shared";
import { HermesSessionService } from "../../services/sessions/sessionService";
import type { HermesGatewaySocket, GatewayConnectionStatus } from "../../services/gateway/gatewaySocket";
import { mobileGatewayMethods } from "../../services/gateway/methods";
import { applyLiveSessionSnapshot, decodeLiveSessionSnapshot, emptySessionLiveTrackingState, reduceSessionLiveEvent, type SessionLiveStatus, type SessionLiveTrackingState } from "./sessionLiveStatus";
import { createBrowserChatLocalProjectionStore } from "../chat/chatProjectionStore";
import { HermesProjectsService } from "../../services/projects/projectsService";
import { groupSessionsByProject, projectChoices as getProjectChoices, sessionProjectKey, NO_PROJECT_KEY } from "./sessionProject";

const props = defineProps<{ service: HermesSessionService; gateway?: HermesGatewaySocket | null; projectsService?: HermesProjectsService | null }>();
const localProjectionStore = createBrowserChatLocalProjectionStore();
const PAGE_SIZE = 50;
const SEARCH_PAGE_SIZE = 20;
const sessions = ref<SessionInfo[]>([]);
const projects = ref<ProjectInfo[]>([]);
const projectFilter = ref<string | null>(null);
const groupByProject = ref(false);
const collapsedProjectGroups = ref<Set<string>>(new Set());
const liveStatusByStoredId = ref<Record<string, SessionLiveStatus>>({});
let liveTrackingState: SessionLiveTrackingState = emptySessionLiveTrackingState();
let removeGatewayEventListener: (() => void) | null = null;
let removeGatewayStatusListener: (() => void) | null = null;
let livePollTimer: ReturnType<typeof setInterval> | null = null;
let liveStatusRequestGeneration = 0;
let liveStatusRequestInFlight = false;
let liveStatusRefreshPending = false;
const total = ref(0);
const nextOffset = ref(0);
const hasMore = ref(false);
const loading = ref(false);
const loadingMore = ref(false);
const error = ref("");
const archivedMode = ref<"exclude" | "include" | "only">("exclude");
const searchQuery = ref("");
const isSearchMode = ref(false);
const searchResults = ref<SessionSearchResult[]>([]);
const searchHasMore = ref(false);
const searchNextOffset = ref<number | null>(null);
const searchLoading = ref(false);
const busySessionId = ref<string | null>(null);
const selectedSession = ref<SessionInfo | null>(null);
const transcript = ref<SessionMessage[]>([]);
const transcriptLoading = ref(false);
const transcriptError = ref("");
const transcriptOffset = ref(0);
const transcriptTotal = ref(0);
const hasOlderMessages = ref(false);
const loadingOlder = ref(false);
let scopeGeneration = 0;
let sessionRefreshPending = false;
let projectsLoadGeneration = 0;

type SessionDisplayRow =
  | { type: "session"; key: string; item: SessionTreeItem }
  | { type: "project"; key: string; groupKey: string; label: string; color: string | null; count: number; expanded: boolean };

function isCurrentScope(service: HermesSessionService, generation: number): boolean {
  return service === props.service && generation === scopeGeneration;
}

const sessionTree = computed(() => flattenSessionsWithBranches(sessions.value));
const sessionItems = computed<SessionTreeItem[]>(() => {
  if (!isSearchMode.value) return sessionTree.value;
  return searchResults.value.map((result) => {
    const session = searchResultToSession(result);
    return {
      session,
      depth: 0,
      branchStem: null,
      isFork: false,
      forkDepth: 0,
      displayTitle: session.title?.trim() || session.preview?.trim().slice(0, 80) || session.id
    };
  });
});
const availableProjectChoices = computed(() => getProjectChoices(sessionTree.value, projects.value));
const activeProjectFilter = computed(() => {
  if (isSearchMode.value || projectFilter.value === null) return null;
  return availableProjectChoices.value.some(choice => choice.key === projectFilter.value)
    ? projectFilter.value
    : null;
});
const filteredSessionItems = computed(() => sessionItems.value.filter(item =>
  activeProjectFilter.value === null || sessionProjectKey(item.session, projects.value) === activeProjectFilter.value
));
const visibleItems = computed<SessionDisplayRow[]>(() => {
  const items = filteredSessionItems.value;
  if (!groupByProject.value || isSearchMode.value || availableProjectChoices.value.length < 2) {
    return items.map(item => ({ type: "session", key: `session:${item.session.id}`, item }));
  }
  const rows: SessionDisplayRow[] = [];
  for (const group of groupSessionsByProject(items, projects.value)) {
    const expanded = !collapsedProjectGroups.value.has(group.key);
    rows.push({
      type: "project",
      key: `project:${group.key}`,
      groupKey: group.key,
      label: group.key === NO_PROJECT_KEY ? "No project" : group.key,
      color: group.color,
      count: group.items.length,
      expanded
    });
    if (expanded) {
      for (const item of group.items) rows.push({ type: "session", key: `session:${item.session.id}`, item });
    }
  }
  return rows;
});
const selectedTitle = computed(() => selectedSession.value?.title?.trim()
  || selectedSession.value?.display_name?.trim()
  || selectedSession.value?.id
  || "Session");

function searchResultToSession(result: SessionSearchResult): SessionInfo {
  return {
    id: result.session_id,
    title: result.title,
    preview: result.snippet,
    source: result.source,
    model: result.model,
    started_at: result.session_started,
    last_active: result.last_active,
    message_count: result.message_count,
    archived: result.archived,
    _lineage_root_id: result.lineage_root
  };
}

function publishLiveTrackingState(next: SessionLiveTrackingState): void {
  liveTrackingState = next;
  liveStatusByStoredId.value = { ...next.statusByStoredId };
}

function handleLiveGatewayEvent(event: import("../../services/gateway/eventParser").ParsedGatewayEvent): void {
  if (event.type === "sessions.changed") {
    void refresh();
    return;
  }
  publishLiveTrackingState(reduceSessionLiveEvent(liveTrackingState, event));
}

async function refreshLiveStatuses(): Promise<void> {
  if (liveStatusRequestInFlight) {
    liveStatusRefreshPending = true;
    return;
  }
  liveStatusRequestInFlight = true;
  try {
    do {
      liveStatusRefreshPending = false;
      const gateway = props.gateway;
      if (!gateway || gateway.status !== "ready") return;
      const generation = ++liveStatusRequestGeneration;
      const scope = scopeGeneration;
      try {
        const raw = await gateway.sendRpc(mobileGatewayMethods.SESSION_ACTIVE_LIST, {});
        if (gateway === props.gateway && generation === liveStatusRequestGeneration && scope === scopeGeneration) {
          const snapshot = decodeLiveSessionSnapshot(raw);
          if (snapshot) publishLiveTrackingState(applyLiveSessionSnapshot(liveTrackingState, snapshot));
        }
      } catch {
        // Older gateways may not implement session.active_list; event-derived state remains useful.
      }
    } while (liveStatusRefreshPending);
  } finally {
    liveStatusRequestInFlight = false;
  }
}

function stopLivePolling(): void {
  if (livePollTimer !== null) {
    clearInterval(livePollTimer);
    livePollTimer = null;
  }
}

function startLivePolling(): void {
  if (livePollTimer !== null) return;
  livePollTimer = setInterval(() => void refreshLiveStatuses(), 15_000);
}

function resetLiveTracking(): void {
  liveStatusRequestGeneration++;
  publishLiveTrackingState(emptySessionLiveTrackingState());
  stopLivePolling();
}

function detachGatewayListeners(): void {
  removeGatewayEventListener?.();
  removeGatewayStatusListener?.();
  removeGatewayEventListener = null;
  removeGatewayStatusListener = null;
  resetLiveTracking();
}

function attachGatewayListeners(): void {
  detachGatewayListeners();
  const gateway = props.gateway;
  if (!gateway) return;
  removeGatewayEventListener = gateway.addEventListener(handleLiveGatewayEvent);
  removeGatewayStatusListener = gateway.addStatusListener((status: GatewayConnectionStatus) => {
    if (status === "ready") {
      void refreshLiveStatuses();
      startLivePolling();
    } else {
      resetLiveTracking();
    }
  });
}

function liveStatusLabel(status: SessionLiveStatus): string {
  switch (status) {
    case "working": return "Working";
    case "waiting": return "Waiting";
    case "waiting_approval": return "Approval needed";
    case "waiting_clarify": return "Reply needed";
    default: return "Active";
  }
}

async function loadProjects(): Promise<void> {
  const service = props.projectsService;
  const generation = ++projectsLoadGeneration;
  const scope = scopeGeneration;
  if (!service) {
    projects.value = [];
    projectFilter.value = null;
    return;
  }
  try {
    const result = await service.list();
    if (service !== props.projectsService || generation !== projectsLoadGeneration || scope !== scopeGeneration) return;
    projects.value = result;
  } catch {
    if (service === props.projectsService && generation === projectsLoadGeneration && scope === scopeGeneration) {
      projects.value = [];
    }
  }
}

function selectProjectFilter(key: string): void {
  projectFilter.value = projectFilter.value === key ? null : key;
}

function toggleGroupByProject(): void {
  groupByProject.value = !groupByProject.value;
}

function toggleProjectGroup(key: string): void {
  const next = new Set(collapsedProjectGroups.value);
  if (next.has(key)) next.delete(key);
  else next.add(key);
  collapsedProjectGroups.value = next;
}

function formatEpochSeconds(value: number | null | undefined): string {
  if (value === null || value === undefined || !Number.isFinite(value) || value <= 0) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "medium", timeStyle: "short" }).format(new Date(value * 1000));
}

function formatTimestampMs(value: number | null): string {
  if (value === null || !Number.isFinite(value)) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(new Date(value));
}

async function loadSessions(reset = true): Promise<void> {
  if (loading.value || loadingMore.value) {
    if (reset) sessionRefreshPending = true;
    return;
  }
  const service = props.service;
  const generation = scopeGeneration;
  if (reset) {
    loading.value = true;
    sessions.value = [];
    nextOffset.value = 0;
    hasMore.value = false;
  } else {
    loadingMore.value = true;
  }
  error.value = "";
  try {
    const requestOffset = reset ? 0 : nextOffset.value;
    const page = await service.getSessions({
      limit: PAGE_SIZE,
      offset: requestOffset,
      order: "recent",
      archived: archivedMode.value
    });
    if (!isCurrentScope(service, generation)) return;
    const incoming = page.sessions ?? [];
    let addedCount = incoming.length;
    if (reset) {
      sessions.value = incoming;
    } else {
      const existing = new Set(sessions.value.map((session) => session.id));
      const added = incoming.filter((session) => !existing.has(session.id));
      addedCount = added.length;
      sessions.value = [...sessions.value, ...added];
    }
    total.value = page.total ?? sessions.value.length;
    nextOffset.value = (page.offset ?? requestOffset) + incoming.length;
    hasMore.value = incoming.length >= PAGE_SIZE
      && sessions.value.length < total.value
      && (reset || addedCount > 0);
  } catch (cause) {
    if (isCurrentScope(service, generation)) {
      error.value = cause instanceof Error ? cause.message : "Could not load session history.";
    }
  } finally {
    if (isCurrentScope(service, generation)) {
      loading.value = false;
      loadingMore.value = false;
      if (sessionRefreshPending) {
        sessionRefreshPending = false;
        void loadSessions(true);
      }
    }
  }
}

async function submitSearch(): Promise<void> {
  if (!searchQuery.value.trim()) {
    clearSearch();
    return;
  }
  const service = props.service;
  const generation = scopeGeneration;
  searchLoading.value = true;
  error.value = "";
  isSearchMode.value = true;
  searchResults.value = [];
  searchNextOffset.value = null;
  searchHasMore.value = false;
  try {
    const page = await service.searchSessions(searchQuery.value, { limit: SEARCH_PAGE_SIZE, offset: 0 });
    if (!isCurrentScope(service, generation)) return;
    searchResults.value = page.results ?? [];
    searchNextOffset.value = page.next_offset ?? (page.results?.length ?? 0);
    searchHasMore.value = page.has_more === true && searchNextOffset.value > 0;
  } catch (cause) {
    if (isCurrentScope(service, generation)) error.value = cause instanceof Error ? cause.message : "Session search failed.";
  } finally {
    if (isCurrentScope(service, generation)) searchLoading.value = false;
  }
}

async function loadMoreSearch(): Promise<void> {
  if (searchLoading.value || searchNextOffset.value === null) return;
  const service = props.service;
  const generation = scopeGeneration;
  searchLoading.value = true;
  error.value = "";
  try {
    const page = await service.searchSessions(searchQuery.value, {
      limit: SEARCH_PAGE_SIZE,
      offset: searchNextOffset.value
    });
    if (!isCurrentScope(service, generation)) return;
    const existing = new Set(searchResults.value.map((item) => item.session_id));
    const added = (page.results ?? []).filter((item) => !existing.has(item.session_id));
    searchResults.value = [...searchResults.value, ...added];
    const next = page.next_offset ?? (searchNextOffset.value + (page.results?.length ?? 0));
    searchNextOffset.value = next > searchNextOffset.value ? next : null;
    searchHasMore.value = page.has_more === true && added.length > 0 && searchNextOffset.value !== null;
  } catch (cause) {
    if (isCurrentScope(service, generation)) error.value = cause instanceof Error ? cause.message : "Could not load more search results.";
  } finally {
    if (isCurrentScope(service, generation)) searchLoading.value = false;
  }
}

function clearSearch(): void {
  isSearchMode.value = false;
  searchQuery.value = "";
  searchResults.value = [];
  searchNextOffset.value = null;
  searchHasMore.value = false;
  error.value = "";
}

async function refresh(): Promise<void> {
  if (isSearchMode.value) await submitSearch();
  else await loadSessions(true);
}

async function togglePinned(session: SessionInfo): Promise<void> {
  const service = props.service;
  const generation = scopeGeneration;
  busySessionId.value = session.id;
  error.value = "";
  try {
    await service.setSessionPinned(session.id, !parseLenientNullableBoolean(session.pinned));
    if (!isCurrentScope(service, generation)) return;
    await loadSessions(true);
  } catch (cause) {
    if (isCurrentScope(service, generation)) error.value = cause instanceof Error ? cause.message : "Could not update the pinned state.";
  } finally {
    if (isCurrentScope(service, generation)) busySessionId.value = null;
  }
}

async function toggleArchived(session: SessionInfo): Promise<void> {
  const service = props.service;
  const generation = scopeGeneration;
  busySessionId.value = session.id;
  error.value = "";
  try {
    await service.setSessionArchived(session.id, !parseLenientNullableBoolean(session.archived));
    if (!isCurrentScope(service, generation)) return;
    await loadSessions(true);
  } catch (cause) {
    if (isCurrentScope(service, generation)) error.value = cause instanceof Error ? cause.message : "Could not update the archived state.";
  } finally {
    if (isCurrentScope(service, generation)) busySessionId.value = null;
  }
}

async function deleteSession(session: SessionInfo): Promise<void> {
  const label = session.title?.trim() || session.id;
  if (!window.confirm(`Delete session "${label}"? This cannot be undone.`)) return;
  const service = props.service;
  const generation = scopeGeneration;
  busySessionId.value = session.id;
  error.value = "";
  try {
    await service.deleteSession(session.id);
    if (!isCurrentScope(service, generation)) return;
    props.gateway?.forgetDeletedSessions(new Set([session.id]));
    let localCleanupFailed = false;
    try {
      await localProjectionStore.removeSession(session.id);
    } catch {
      localCleanupFailed = true;
    }
    if (!isCurrentScope(service, generation)) return;
    if (selectedSession.value?.id === session.id) closeTranscript();
    await loadSessions(true);
    if (localCleanupFailed) {
      error.value = "Session deleted on the server, but its local chat notices could not be cleared from this browser.";
    }
  } catch (cause) {
    if (isCurrentScope(service, generation)) error.value = cause instanceof Error ? cause.message : "Could not delete the session.";
  } finally {
    if (isCurrentScope(service, generation)) busySessionId.value = null;
  }
}

async function openTranscript(session: SessionInfo): Promise<void> {
  const service = props.service;
  const generation = scopeGeneration;
  selectedSession.value = session;
  transcript.value = [];
  transcriptOffset.value = 0;
  transcriptTotal.value = 0;
  hasOlderMessages.value = false;
  transcriptLoading.value = true;
  transcriptError.value = "";
  try {
    const page = await service.getSessionMessages(session.id, {
      limit: PAGE_SIZE,
      offset: 0,
      order: "latest",
      includeCompacted: true
    });
    if (!isCurrentScope(service, generation) || selectedSession.value?.id !== session.id) return;
    transcript.value = page.messages ?? [];
    transcriptTotal.value = page.total ?? transcript.value.length;
    transcriptOffset.value = transcript.value.length;
    hasOlderMessages.value = transcript.value.length >= PAGE_SIZE && transcriptOffset.value < transcriptTotal.value;
  } catch (cause) {
    if (isCurrentScope(service, generation) && selectedSession.value?.id === session.id) {
      transcriptError.value = cause instanceof Error ? cause.message : "Could not load this session's messages.";
    }
  } finally {
    if (isCurrentScope(service, generation) && selectedSession.value?.id === session.id) transcriptLoading.value = false;
  }
}

async function loadOlderMessages(): Promise<void> {
  if (!selectedSession.value || loadingOlder.value || !hasOlderMessages.value) return;
  const service = props.service;
  const generation = scopeGeneration;
  const sessionId = selectedSession.value.id;
  loadingOlder.value = true;
  transcriptError.value = "";
  try {
    const page = await service.getSessionMessages(sessionId, {
      limit: PAGE_SIZE,
      offset: transcriptOffset.value,
      order: "latest",
      includeCompacted: true
    });
    if (!isCurrentScope(service, generation) || selectedSession.value?.id !== sessionId) return;
    const existing = new Set(transcript.value.map((message) => message.id).filter((id): id is number => id !== null && id !== undefined));
    const older = (page.messages ?? []).filter((message) => message.id === null || message.id === undefined || !existing.has(message.id));
    transcript.value = [...older, ...transcript.value];
    transcriptTotal.value = page.total ?? transcriptTotal.value;
    transcriptOffset.value += page.messages?.length ?? 0;
    hasOlderMessages.value = (page.messages?.length ?? 0) >= PAGE_SIZE && transcriptOffset.value < transcriptTotal.value;
  } catch (cause) {
    if (isCurrentScope(service, generation) && selectedSession.value?.id === sessionId) {
      transcriptError.value = cause instanceof Error ? cause.message : "Could not load older messages.";
    }
  } finally {
    if (isCurrentScope(service, generation) && selectedSession.value?.id === sessionId) loadingOlder.value = false;
  }
}

function closeTranscript(): void {
  selectedSession.value = null;
  transcript.value = [];
  transcriptError.value = "";
  hasOlderMessages.value = false;
}

watch(() => props.service, () => {
  sessionRefreshPending = false;
  scopeGeneration++;
  sessions.value = [];
  total.value = 0;
  nextOffset.value = 0;
  hasMore.value = false;
  loading.value = false;
  loadingMore.value = false;
  error.value = "";
  isSearchMode.value = false;
  searchQuery.value = "";
  searchResults.value = [];
  searchHasMore.value = false;
  searchNextOffset.value = null;
  searchLoading.value = false;
  busySessionId.value = null;
  selectedSession.value = null;
  transcript.value = [];
  transcriptLoading.value = false;
  transcriptError.value = "";
  transcriptOffset.value = 0;
  transcriptTotal.value = 0;
  hasOlderMessages.value = false;
  loadingOlder.value = false;
  projects.value = [];
  projectFilter.value = null;
  collapsedProjectGroups.value = new Set();
  attachGatewayListeners();
  void loadSessions(true);
  void loadProjects();
});

watch(() => props.gateway, () => attachGatewayListeners());

watch(() => props.projectsService, () => {
  projects.value = [];
  projectFilter.value = null;
  collapsedProjectGroups.value = new Set();
  void loadProjects();
});

watch(availableProjectChoices, choices => {
  if (projectFilter.value !== null && !choices.some(choice => choice.key === projectFilter.value)) {
    projectFilter.value = null;
  }
});

watch(archivedMode, () => {
  if (!isSearchMode.value) void loadSessions(true);
});

onMounted(() => {
  void loadSessions(true);
  void loadProjects();
  attachGatewayListeners();
});

onUnmounted(() => {
  scopeGeneration++;
  projectsLoadGeneration++;
  detachGatewayListeners();
  void localProjectionStore.close();
});
</script>

<template>
  <section class="sessions-page">
    <header class="sessions-heading">
      <div>
        <h1>Session history</h1>
        <p class="muted">Browse, search and inspect stored Hermes sessions. Transcript view is read-only.</p>
      </div>
      <button class="control" type="button" :disabled="loading || searchLoading" @click="refresh">Refresh</button>
    </header>

    <div class="sessions-layout">
      <section class="panel session-list-panel">
        <form class="session-search" @submit.prevent="submitSearch">
          <input v-model="searchQuery" class="field-input" type="search" placeholder="Search session history…" aria-label="Search session history" />
          <button class="primary-button" type="submit" :disabled="searchLoading">Search</button>
          <button v-if="isSearchMode" class="control" type="button" @click="clearSearch">Clear</button>
        </form>

        <div v-if="!isSearchMode" class="session-list-toolbar">
          <label for="archived-filter">Show</label>
          <select id="archived-filter" v-model="archivedMode" class="control">
            <option value="exclude">Active sessions</option>
            <option value="include">All sessions</option>
            <option value="only">Archived only</option>
          </select>
          <span class="muted session-total">{{ total }} sessions</span>
        </div>
        <div v-else class="session-list-toolbar">
          <span class="muted">{{ searchResults.length }} search results</span>
        </div>

        <div v-if="!isSearchMode && availableProjectChoices.length > 1" class="session-project-filters" aria-label="Filter sessions by project">
          <button class="session-project-chip" :class="{ 'session-project-chip-active': groupByProject }" type="button" @click="toggleGroupByProject">Group by project</button>
          <button
            v-for="choice in availableProjectChoices"
            :key="choice.key || 'home'"
            class="session-project-chip"
            :class="{ 'session-project-chip-active': activeProjectFilter === choice.key }"
            type="button"
            @click="selectProjectFilter(choice.key)"
          >
            <span class="session-project-dot" :style="{ backgroundColor: choice.color || 'var(--md-sys-color-outline)' }" />
            {{ choice.key || "No project" }}
            <small>{{ choice.count }}</small>
          </button>
        </div>

        <p v-if="error" class="session-error" role="alert">{{ error }}</p>
        <div v-if="loading || (searchLoading && visibleItems.length === 0)" class="session-empty">Loading sessions…</div>
        <div v-else-if="!visibleItems.length" class="session-empty">
          {{ isSearchMode ? "No matching sessions." : "No sessions found for this filter." }}
        </div>
        <div v-else class="session-list">
          <template v-for="row in visibleItems" :key="row.key">
            <button
              v-if="row.type === 'project'"
              class="session-project-header"
              :class="{ 'session-project-header-collapsed': !row.expanded }"
              :style="{ borderInlineStartColor: row.color || 'var(--md-sys-color-outline-variant)' }"
              type="button"
              :aria-expanded="row.expanded"
              @click="toggleProjectGroup(row.groupKey)"
            >
              <span class="session-project-dot" :style="{ backgroundColor: row.color || 'var(--md-sys-color-outline)' }" />
              <strong>{{ row.label }}</strong>
              <span class="muted">{{ row.count }} sessions</span>
              <span class="session-project-chevron">{{ row.expanded ? "⌄" : "›" }}</span>
            </button>
            <article
              v-else
              class="session-row"
              :class="{ 'session-row-selected': selectedSession?.id === row.item.session.id }"
            >
              <button class="session-open-button" type="button" :aria-label="'Open session: ' + row.item.displayTitle" :style="{ paddingInlineStart: (row.item.depth * 16) + 'px' }" @click="openTranscript(row.item.session)">
                <div class="session-title-line">
                  <span v-if="row.item.branchStem" class="session-branch">{{ row.item.branchStem }}</span>
                  <strong>{{ row.item.displayTitle }}</strong>
                  <span v-if="parseLenientNullableBoolean(row.item.session.pinned)" class="session-chip">Pinned</span>
                  <span v-if="parseLenientNullableBoolean(row.item.session.unread)" class="session-chip session-chip-unread">Unread</span>
                  <span
                    v-if="liveStatusByStoredId[row.item.session.id]"
                    class="session-live-status"
                    :class="'session-live-status-' + liveStatusByStoredId[row.item.session.id]"
                    role="status"
                  >{{ liveStatusLabel(liveStatusByStoredId[row.item.session.id]!) }}</span>
                </div>
                <p class="session-preview">{{ row.item.session.preview || "No preview available" }}</p>
                <div class="session-meta">
                  <span>{{ row.item.session.source || "Unknown source" }}</span>
                  <span v-if="row.item.session.message_count !== undefined && row.item.session.message_count !== null">{{ row.item.session.message_count }} messages</span>
                  <span>{{ formatEpochSeconds(row.item.session.last_active ?? row.item.session.started_at) }}</span>
                </div>
              </button>
              <div v-if="!isSearchMode" class="session-actions">
                <button class="icon-control" type="button" :disabled="busySessionId === row.item.session.id" :aria-label="parseLenientNullableBoolean(row.item.session.pinned) ? 'Unpin session' : 'Pin session'" @click="togglePinned(row.item.session)">
                  {{ parseLenientNullableBoolean(row.item.session.pinned) ? "★" : "☆" }}
                </button>
                <button class="icon-control" type="button" :disabled="busySessionId === row.item.session.id" :aria-label="parseLenientNullableBoolean(row.item.session.archived) ? 'Unarchive session' : 'Archive session'" @click="toggleArchived(row.item.session)">
                  {{ parseLenientNullableBoolean(row.item.session.archived) ? "Unarchive" : "Archive" }}
                </button>
                <button class="icon-control danger-control" type="button" :disabled="busySessionId === row.item.session.id" aria-label="Delete session" @click="deleteSession(row.item.session)">Delete</button>
              </div>
            </article>
          </template>
        </div>

        <button v-if="!isSearchMode && hasMore" class="control load-more" type="button" :disabled="loadingMore" @click="loadSessions(false)">
          {{ loadingMore ? "Loading…" : "Load more sessions" }}
        </button>
        <button v-if="isSearchMode && searchHasMore" class="control load-more" type="button" :disabled="searchLoading" @click="loadMoreSearch">
          {{ searchLoading ? "Loading…" : "Load more results" }}
        </button>
      </section>

      <section class="panel transcript-panel">
        <template v-if="selectedSession">
          <header class="transcript-heading">
            <div>
              <h2>{{ selectedTitle }}</h2>
              <p class="muted">{{ transcriptTotal }} messages · Read-only</p>
            </div>
            <button class="control" type="button" @click="closeTranscript">Close</button>
          </header>

          <p v-if="transcriptError" class="session-error" role="alert">{{ transcriptError }}</p>
          <div v-if="transcriptLoading" class="session-empty">Loading transcript…</div>
          <div v-else class="transcript-scroll">
            <button v-if="hasOlderMessages" class="control load-more" type="button" :disabled="loadingOlder" @click="loadOlderMessages">
              {{ loadingOlder ? "Loading…" : "Load older messages" }}
            </button>
            <article v-for="(message, index) in transcript" :key="message.id ?? (message.role + '-' + index)" class="message-row" :class="'message-' + (message.role || 'unknown')">
              <div class="message-heading">
                <strong>{{ message.role || "Message" }}</strong>
                <span class="muted">{{ formatTimestampMs(sessionMessageTimestampMs(message)) }}</span>
                <span v-if="message.display_kind" class="session-chip">{{ message.display_kind }}</span>
              </div>
              <p class="message-content">{{ sessionMessageVisibleText(message) || message.type || "Non-text content" }}</p>
              <details v-if="sessionMessageDisplayReasoningText(message)" class="message-reasoning">
                <summary>Reasoning</summary>
                <p>{{ sessionMessageDisplayReasoningText(message) }}</p>
              </details>
            </article>
          </div>
        </template>
        <div v-else class="transcript-placeholder">
          <h2>Session transcript</h2>
          <p class="muted">Select a session to inspect its messages. Sending messages and live streaming are not implemented yet.</p>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.sessions-page { display: grid; gap: 18px; }
.sessions-heading, .transcript-heading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.sessions-heading h1, .transcript-heading h2 { margin: 0; }
.sessions-heading p, .transcript-heading p { margin: 5px 0 0; }
.sessions-layout { display: grid; grid-template-columns: minmax(300px, 0.9fr) minmax(340px, 1.1fr); gap: 16px; align-items: start; }
.session-list-panel, .transcript-panel { min-width: 0; }
.session-search { display: flex; gap: 8px; }
.session-search .field-input { min-width: 0; flex: 1; }
.session-list-toolbar { display: flex; align-items: center; gap: 10px; margin: 14px 0; font-size: 12px; }
.session-total { margin-inline-start: auto; }
.session-list { display: grid; gap: 7px; }
.session-row { display: flex; align-items: center; gap: 10px; padding: 11px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-medium); cursor: pointer; }
.session-row-selected { background: var(--md-sys-color-surface-container-high); border-color: var(--md-sys-color-primary); }
.session-open-button { display: block; min-width: 0; flex: 1; width: 100%; border: 0; padding: 0; background: transparent; color: inherit; text-align: start; font: inherit; cursor: pointer; }
.session-title-line { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; }
.session-title-line strong { min-width: 0; overflow-wrap: anywhere; }
.session-branch { color: var(--md-sys-color-outline); font-family: monospace; }
.session-preview { margin: 5px 0; color: var(--md-sys-color-on-surface-variant); font-size: 12px; overflow: hidden; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; }
.session-meta { display: flex; flex-wrap: wrap; gap: 8px; color: var(--md-sys-color-outline); font-size: 10px; }
.session-chip { padding: 2px 7px; border-radius: 99px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: 10px; }
.session-chip-unread { color: var(--md-sys-color-primary); }
.session-actions { display: flex; align-items: center; flex-wrap: wrap; gap: 4px; }
.icon-control { border: 0; border-radius: 8px; padding: 6px 8px; background: transparent; color: var(--md-sys-color-on-surface-variant); cursor: pointer; font-size: 11px; }
.icon-control:hover { background: var(--md-sys-color-surface-container-high); }
.icon-control:disabled { opacity: .45; cursor: wait; }
.danger-control { color: var(--md-sys-color-error); }
.load-more { width: 100%; margin-top: 12px; }
.session-empty, .transcript-placeholder { padding: 30px 12px; text-align: center; color: var(--md-sys-color-on-surface-variant); font-size: 13px; }
.session-error { color: var(--md-sys-color-error); font-size: 12px; }
.transcript-panel { min-height: 420px; }
.transcript-scroll { display: grid; gap: 10px; max-height: 72vh; overflow: auto; margin-top: 14px; }
.message-row { padding: 12px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-low); }
.message-user { background: var(--md-sys-color-surface-container-high); }
.message-heading { display: flex; align-items: center; gap: 8px; font-size: 11px; }
.message-heading .muted { margin-inline-start: auto; }
.message-content, .message-reasoning p { margin: 9px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.55; }
.message-reasoning { margin-top: 8px; color: var(--md-sys-color-on-surface-variant); font-size: 11px; }
.message-reasoning summary { cursor: pointer; }
@media (max-width: 900px) {
  .sessions-layout { grid-template-columns: minmax(0, 1fr); }
  .transcript-scroll { max-height: none; }
}
@media (max-width: 520px) {
  .session-row { align-items: flex-start; flex-direction: column; }
  .session-actions { width: 100%; justify-content: flex-end; }
  .session-search { flex-wrap: wrap; }
  .session-search .field-input { flex-basis: 100%; }
}
</style>
