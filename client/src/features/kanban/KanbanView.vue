<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { KanbanBoard, KanbanBoardResponse, KanbanTask, KanbanTaskAttachment, KanbanTaskDetailResponse, KanbanTaskEstimate, KanbanTaskRunInspection, KanbanWorkerLog } from "@hermes-web/shared/types";
import type { KanbanLiveStatus } from "../../services/kanban/kanbanEvents";
import { HermesKanbanService } from "../../services/kanban/kanbanService";
import { filterKanbanTasks, kanbanActionsForStatus, kanbanTaskStatusLabel } from "./kanbanModel";

const props = defineProps<{ service: HermesKanbanService }>();
const boards = ref<KanbanBoard[]>([]);
const selectedBoard = ref("");
const boardData = ref<KanbanBoardResponse | null>(null);
const loading = ref(false);
const saving = ref(false);
const error = ref("");
const notice = ref("");
const query = ref("");
const showCreateBoard = ref(false);
const boardSlug = ref("");
const boardName = ref("");
const boardDescription = ref("");
const showCreateTask = ref(false);
const multiSelectMode = ref(false);
const selectedTaskIds = ref<string[]>([]);
const bulkBusy = ref(false);
const bulkTargetStatus = ref("");
const bulkAssignee = ref("");
const liveStatus = ref<KanbanLiveStatus>("disconnected");
let eventsClient: ReturnType<HermesKanbanService["createEventsClient"]> | null = null;
let eventsBoard: string | null = null;
let eventsGeneration = 0;
let eventsReloadTimer: ReturnType<typeof setTimeout> | null = null;
let fallbackPollTimer: ReturnType<typeof setInterval> | null = null;
const taskTitle = ref("");
const taskBody = ref("");
const taskTargetStatus = ref("todo");
const renameValue = ref("");
const renameMode = ref(false);
const confirmDeleteTask = ref<KanbanTask | null>(null);
const detail = ref<KanbanTaskDetailResponse | null>(null);
const detailLoading = ref(false);
const detailTaskId = ref("");
const commentDraft = ref("");
const taskLog = ref<KanbanWorkerLog | null>(null);
const logLoading = ref(false);
const attachmentBusy = ref(false);
const attachmentInput = ref<HTMLInputElement | null>(null);
const taskEstimate = ref<KanbanTaskEstimate | null>(null);
const inspectedRun = ref<KanbanTaskRunInspection | null>(null);
const runActionBusy = ref(false);
const reassignProfile = ref("");
const detailTab = ref<"overview" | "discussion" | "runs" | "activity" | "files">("overview");
let generation = 0;

const allTasks = computed(() => boardData.value?.columns.flatMap(column => column.tasks) ?? []);
const filteredTasks = computed(() => filterKanbanTasks(allTasks.value, query.value));
const columns = computed(() => (boardData.value?.columns ?? []).map(column => ({
  ...column,
  tasks: filteredTasks.value.filter(task => task.status.toLowerCase() === column.name.toLowerCase())
})));
const writableStatuses = computed(() => (boardData.value?.columns ?? []).map(column => column.name).filter(name => !["running", "review", "scheduled", "archived"].includes(name.toLowerCase())));
const selectedBoardInfo = computed(() => boards.value.find(board => board.slug === selectedBoard.value) ?? null);

async function loadBoards(): Promise<void> {
  const id = ++generation;
  loading.value = true; error.value = "";
  try {
    const result = await props.service.getBoards(false);
    if (id !== generation) return;
    boards.value = result.boards ?? [];
    const target = boards.value.find(board => board.slug === selectedBoard.value)
      ?? boards.value.find(board => board.slug === result.current)
      ?? boards.value[0];
    if (target) {
      selectedBoard.value = target.slug;
      await loadBoard(target.slug, id);
    } else {
      stopBoardEvents();
      selectedBoard.value = "";
      boardData.value = null;
    }
  } catch (cause) {
    if (id === generation) error.value = cause instanceof Error ? cause.message : "Could not load Kanban boards.";
  } finally { if (id === generation) loading.value = false; }
}
async function loadBoard(slug = selectedBoard.value, owner = generation): Promise<void> {
  if (!slug) return;
  try {
    const result = await props.service.getBoard(slug);
    if (owner === generation && slug === selectedBoard.value) {
      boardData.value = result;
      connectBoardEvents(slug, result.latest_event_id);
    }
  } catch (cause) {
    if (owner === generation) error.value = cause instanceof Error ? cause.message : "Could not load this board.";
  }
}
function stopBoardEvents(): void {
  eventsGeneration++;
  if (eventsReloadTimer !== null) window.clearTimeout(eventsReloadTimer);
  eventsReloadTimer = null;
  eventsClient?.disconnect();
  eventsClient = null;
  eventsBoard = null;
  liveStatus.value = "disconnected";
}
function liveStatusLabel(status: KanbanLiveStatus): string {
  return ({
    connecting: "Live sync connecting",
    connected: "Live",
    disconnected: "Polling / reconnecting",
    "auth-failed": "Live authentication failed",
    "board-unavailable": "Board unavailable"
  })[status];
}
async function reconcileUnavailableBoard(slug: string): Promise<void> {
  const owner = generation;
  try {
    const result = await props.service.getBoards(false);
    if (owner !== generation || selectedBoard.value !== slug) return;
    boards.value = result.boards ?? [];
    if (boards.value.some(board => board.slug === slug)) return;
    const fallback = boards.value.find(board => board.slug === result.current)
      ?? boards.value.find(board => board.slug.toLowerCase() === "default")
      ?? boards.value[0];
    notice.value = `Board "${slug}" is no longer available.`;
    stopBoardEvents();
    if (fallback) await selectBoard(fallback.slug);
    else { selectedBoard.value = ""; boardData.value = null; }
  } catch (cause) {
    if (owner === generation) error.value = cause instanceof Error ? cause.message : "Could not reconcile unavailable board.";
  }
}
function connectBoardEvents(slug: string, cursor: number | null | undefined): void {
  if (eventsBoard === slug && eventsClient) {
    eventsClient.advanceCursor(cursor);
    return;
  }
  stopBoardEvents();
  eventsBoard = slug;
  if (cursor == null || !Number.isFinite(cursor)) {
    liveStatus.value = "disconnected";
    return;
  }
  const owner = eventsGeneration;
  const client = props.service.createEventsClient();
  eventsClient = client;
  client.connect(slug, cursor, () => {
    if (owner !== eventsGeneration || selectedBoard.value !== slug) return;
    if (eventsReloadTimer !== null) window.clearTimeout(eventsReloadTimer);
    eventsReloadTimer = window.setTimeout(() => {
      eventsReloadTimer = null;
      if (owner === eventsGeneration && selectedBoard.value === slug) void loadBoard(slug);
    }, 250);
  }, status => {
    if (owner !== eventsGeneration || selectedBoard.value !== slug) return;
    liveStatus.value = status;
    if (status === "board-unavailable") void reconcileUnavailableBoard(slug);
  });
}
async function refreshBoards(): Promise<void> {
  stopBoardEvents();
  await loadBoards();
}
async function selectBoard(slug: string): Promise<void> {
  selectedTaskIds.value = []; multiSelectMode.value = false;
  if (selectedBoard.value !== slug) stopBoardEvents();
  selectedBoard.value = slug;
  const id = ++generation;
  loading.value = true; error.value = "";
  try { await loadBoard(slug, id); }
  finally { if (id === generation) loading.value = false; }
}
async function createBoard(): Promise<void> {
  const slug = boardSlug.value.trim().toLowerCase().replace(/[^a-z0-9_-]+/g, "-").replace(/^-+|-+$/g, "");
  if (!slug) { error.value = "Enter a valid board identifier."; return; }
  saving.value = true; error.value = "";
  try {
    const result = await props.service.createBoard({ slug, name: boardName.value.trim() || undefined, description: boardDescription.value.trim() || undefined });
    showCreateBoard.value = false; boardSlug.value = ""; boardName.value = ""; boardDescription.value = "";
    notice.value = result.board?.name ? `Created board: ${result.board.name}` : "Board created.";
    await loadBoards();
    if (result.board?.slug) await selectBoard(result.board.slug);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not create board."; }
  finally { saving.value = false; }
}
async function renameBoard(): Promise<void> {
  const current = selectedBoard.value;
  const name = renameValue.value.trim();
  if (!current || !name) return;
  saving.value = true; error.value = "";
  try {
    await props.service.updateBoard(current, { name });
    notice.value = "Board name updated."; renameMode.value = false;
    await loadBoards();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not rename board."; }
  finally { saving.value = false; }
}
async function archiveBoard(): Promise<void> {
  const current = selectedBoard.value;
  if (!current || current.toLowerCase() === "default") return;
  if (!window.confirm(`Archive the board "${selectedBoardInfo.value?.name || current}"? It will no longer appear in the active board list.`)) return;
  saving.value = true; error.value = "";
  try {
    await props.service.archiveBoard(current);
    stopBoardEvents();
    notice.value = "Board archived."; selectedBoard.value = ""; boardData.value = null;
    await loadBoards();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not archive board."; }
  finally { saving.value = false; }
}
async function createTask(): Promise<void> {
  const title = taskTitle.value.trim();
  if (!selectedBoard.value || !title) { error.value = "Task title is required."; return; }
  saving.value = true; error.value = "";
  try {
    const result = await props.service.createTask(selectedBoard.value, { title, body: taskBody.value.trim() || undefined });
    if (!result.task?.id) throw new Error("Server did not return the created task.");
    if (taskTargetStatus.value !== "todo") await props.service.updateTask(result.task.id, selectedBoard.value, { status: taskTargetStatus.value });
    notice.value = result.warning ? `Task created: ${result.warning}` : "Task created.";
    taskTitle.value = ""; taskBody.value = ""; taskTargetStatus.value = "todo"; showCreateTask.value = false;
    await loadBoard(selectedBoard.value);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not create task."; }
  finally { saving.value = false; }
}
async function moveTask(task: KanbanTask, targetStatus: string): Promise<void> {
  if (!selectedBoard.value) return;
  if (targetStatus === "archived" && !window.confirm(`Archive task "${task.title}"?`)) return;
  let summary: string | undefined;
  if (targetStatus === "done") {
    summary = window.prompt("Completion summary (optional):")?.trim() || undefined;
  }
  saving.value = true; error.value = "";
  try {
    await props.service.updateTask(task.id, selectedBoard.value, { status: targetStatus, ...(summary ? { summary, result: summary } : {}) });
    notice.value = `Moved "${task.title}" to ${kanbanTaskStatusLabel(targetStatus)}.`;
    await loadBoard(selectedBoard.value);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not move task."; }
  finally { saving.value = false; }
}
async function openTaskDetail(task: KanbanTask): Promise<void> {
  detailTaskId.value = task.id; detail.value = null; taskLog.value = null; taskEstimate.value = null; inspectedRun.value = null; detailTab.value = "overview";
  detailLoading.value = true; error.value = "";
  try {
    const result = await props.service.getTask(task.id, selectedBoard.value);
    if (detailTaskId.value === task.id) detail.value = result;
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not load task details."; }
  finally { if (detailTaskId.value === task.id) detailLoading.value = false; }
}
async function postComment(): Promise<void> {
  const body = commentDraft.value.trim();
  if (!body || !detail.value || !selectedBoard.value) return;
  saving.value = true; error.value = "";
  try {
    const task = detail.value.task;
    await props.service.addComment(task.id, selectedBoard.value, body);
    commentDraft.value = "";
    await openTaskDetail(task);
    notice.value = "Comment added.";
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not add comment."; }
  finally { saving.value = false; }
}
async function loadTaskLog(): Promise<void> {
  if (!detail.value || !selectedBoard.value) return;
  logLoading.value = true;
  try { taskLog.value = await props.service.getTaskLog(detail.value.task.id, selectedBoard.value); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not load worker log."; }
  finally { logLoading.value = false; }
}
async function refreshAttachments(): Promise<void> {
  if (!detail.value || !selectedBoard.value) return;
  const taskId = detail.value.task.id;
  attachmentBusy.value = true;
  try {
    const result = await props.service.listAttachments(taskId, selectedBoard.value);
    if (detail.value?.task.id === taskId) detail.value = { ...detail.value, attachments: result.attachments ?? [] };
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not load attachments."; }
  finally { attachmentBusy.value = false; }
}
async function uploadAttachments(event: Event): Promise<void> {
  const input = event.target as HTMLInputElement;
  const files = Array.from(input.files ?? []);
  input.value = "";
  if (!files.length || !detail.value || !selectedBoard.value) return;
  const taskId = detail.value.task.id;
  attachmentBusy.value = true; error.value = "";
  try {
    for (const file of files) await props.service.uploadAttachment(taskId, selectedBoard.value, file);
    await refreshAttachments();
    notice.value = files.length === 1 ? "Attachment uploaded." : `${files.length} attachments uploaded.`;
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not upload attachment."; }
  finally { attachmentBusy.value = false; }
}
async function downloadTaskAttachment(attachment: KanbanTaskAttachment): Promise<void> {
  if (!selectedBoard.value) return;
  attachmentBusy.value = true; error.value = "";
  try {
    const response = await props.service.downloadAttachment(attachment.id, selectedBoard.value);
    if (!response.ok) throw new Error(`Download failed (HTTP ${response.status}).`);
    const blob = await response.blob();
    const url = URL.createObjectURL(blob);
    const anchor = document.createElement("a");
    anchor.href = url; anchor.download = attachment.filename || `attachment-${attachment.id}`;
    document.body.appendChild(anchor); anchor.click(); anchor.remove();
    window.setTimeout(() => URL.revokeObjectURL(url), 1000);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not download attachment."; }
  finally { attachmentBusy.value = false; }
}
async function deleteTaskAttachment(attachment: KanbanTaskAttachment): Promise<void> {
  if (!selectedBoard.value || !detail.value) return;
  if (!window.confirm(`Delete attachment "${attachment.filename}"?`)) return;
  attachmentBusy.value = true; error.value = "";
  try {
    await props.service.deleteAttachment(attachment.id, selectedBoard.value);
    await refreshAttachments();
    notice.value = "Attachment deleted.";
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not delete attachment."; }
  finally { attachmentBusy.value = false; }
}
async function estimateCurrentTask(): Promise<void> {
  if (!detail.value || !selectedBoard.value) return;
  runActionBusy.value = true; error.value = "";
  try { taskEstimate.value = await props.service.estimateTask(detail.value.task.id, selectedBoard.value); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not estimate task."; }
  finally { runActionBusy.value = false; }
}
async function reassignCurrentTask(): Promise<void> {
  if (!detail.value || !selectedBoard.value || !reassignProfile.value.trim()) return;
  runActionBusy.value = true; error.value = "";
  try {
    const task = detail.value.task;
    await props.service.reassignTask(task.id, selectedBoard.value, { profile: reassignProfile.value.trim(), reclaimFirst: true });
    notice.value = "Task reassigned.";
    reassignProfile.value = "";
    await openTaskDetail(task);
    await loadBoard(selectedBoard.value);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not reassign task."; }
  finally { runActionBusy.value = false; }
}
async function reclaimCurrentTask(): Promise<void> {
  if (!detail.value || !selectedBoard.value) return;
  if (!window.confirm("Reclaim this task from its current worker?")) return;
  runActionBusy.value = true; error.value = "";
  try {
    const task = detail.value.task;
    await props.service.reclaimTask(task.id, selectedBoard.value);
    notice.value = "Task reclaimed.";
    await openTaskDetail(task);
    await loadBoard(selectedBoard.value);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not reclaim task."; }
  finally { runActionBusy.value = false; }
}
async function inspectTaskRun(runId: number): Promise<void> {
  if (!selectedBoard.value) return;
  runActionBusy.value = true; error.value = "";
  try { inspectedRun.value = await props.service.inspectRun(runId, selectedBoard.value); }
  catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not inspect run."; }
  finally { runActionBusy.value = false; }
}
async function terminateTaskRun(runId: number): Promise<void> {
  if (!detail.value || !selectedBoard.value) return;
  if (!window.confirm(`Terminate run #${runId}? This stops its worker process.`)) return;
  runActionBusy.value = true; error.value = "";
  try {
    await props.service.terminateRun(runId, selectedBoard.value, "Terminated from Hermes Web");
    notice.value = `Run #${runId} termination requested.`;
    await openTaskDetail(detail.value.task);
    await loadBoard(selectedBoard.value);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not terminate run."; }
  finally { runActionBusy.value = false; }
}
async function deleteTask(): Promise<void> {
  const task = confirmDeleteTask.value;
  if (!task || !selectedBoard.value) return;
  confirmDeleteTask.value = null; saving.value = true; error.value = "";
  try {
    await props.service.deleteTask(task.id, selectedBoard.value);
    notice.value = "Task deleted."; await loadBoard(selectedBoard.value);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not delete task."; }
  finally { saving.value = false; }
}
function toggleTaskSelection(taskId: string): void {
  selectedTaskIds.value = selectedTaskIds.value.includes(taskId)
    ? selectedTaskIds.value.filter(id => id !== taskId)
    : [...selectedTaskIds.value, taskId];
}
function toggleAllFilteredTasks(): void {
  const visibleIds = filteredTasks.value.map(task => task.id);
  const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedTaskIds.value.includes(id));
  selectedTaskIds.value = allSelected
    ? selectedTaskIds.value.filter(id => !visibleIds.includes(id))
    : [...new Set([...selectedTaskIds.value, ...visibleIds])];
}
function closeBulkSelection(): void {
  multiSelectMode.value = false;
  selectedTaskIds.value = [];
  bulkTargetStatus.value = "";
  bulkAssignee.value = "";
}
async function applyBulkMove(): Promise<void> {
  const ids = [...selectedTaskIds.value];
  const targetStatus = bulkTargetStatus.value;
  if (!ids.length || !selectedBoard.value || !targetStatus) return;
  let summary: string | undefined;
  if (targetStatus.toLowerCase() === "done") {
    summary = window.prompt("Completion summary (required):")?.trim() || undefined;
    if (!summary) { error.value = "A completion summary is required."; return; }
  }
  bulkBusy.value = true; error.value = "";
  try {
    const result = await props.service.bulkTasks(selectedBoard.value, {
      ids, status: targetStatus, ...(summary ? { summary, result: summary } : {})
    });
    const failed = (result.results ?? []).filter(item => !item.ok).map(item => item.id);
    const succeeded = (result.results ?? []).filter(item => item.ok).length;
    selectedTaskIds.value = failed;
    notice.value = failed.length
      ? `Moved ${succeeded} tasks; ${failed.length} failed.`
      : `Moved ${succeeded} tasks to ${kanbanTaskStatusLabel(targetStatus)}.`;
    if (!failed.length) closeBulkSelection();
    await loadBoard(selectedBoard.value);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Bulk move failed."; }
  finally { bulkBusy.value = false; }
}
async function applyBulkArchive(): Promise<void> {
  const ids = [...selectedTaskIds.value];
  if (!ids.length || !selectedBoard.value) return;
  if (!window.confirm(`Archive ${ids.length} selected tasks?`)) return;
  bulkBusy.value = true; error.value = "";
  try {
    const result = await props.service.bulkTasks(selectedBoard.value, { ids, archive: true });
    const failed = (result.results ?? []).filter(item => !item.ok).map(item => item.id);
    const succeeded = (result.results ?? []).filter(item => item.ok).length;
    selectedTaskIds.value = failed;
    notice.value = failed.length ? `Archived ${succeeded}; ${failed.length} failed.` : `Archived ${succeeded} tasks.`;
    if (!failed.length) closeBulkSelection();
    await loadBoard(selectedBoard.value);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Bulk archive failed."; }
  finally { bulkBusy.value = false; }
}
async function applyBulkAssign(profile: string | null): Promise<void> {
  const ids = [...selectedTaskIds.value];
  if (!ids.length || !selectedBoard.value) return;
  bulkBusy.value = true; error.value = "";
  try {
    const result = await props.service.bulkTasks(selectedBoard.value, { ids, assignee: profile ?? "", reclaim_first: true });
    const failed = (result.results ?? []).filter(item => !item.ok).map(item => item.id);
    const succeeded = (result.results ?? []).filter(item => item.ok).length;
    selectedTaskIds.value = failed;
    notice.value = failed.length
      ? `${profile ? "Assigned" : "Unassigned"} ${succeeded}; ${failed.length} failed.`
      : `${profile ? "Assigned" : "Unassigned"} ${succeeded} tasks.`;
    if (!failed.length) closeBulkSelection();
    await loadBoard(selectedBoard.value);
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Bulk assignment failed."; }
  finally { bulkBusy.value = false; }
}
async function applyBulkDelete(): Promise<void> {
  const ids = [...selectedTaskIds.value];
  if (!ids.length || !selectedBoard.value) return;
  if (!window.confirm(`Delete ${ids.length} selected tasks? This cannot be undone.`)) return;
  bulkBusy.value = true; error.value = "";
  const failed: string[] = [];
  let succeeded = 0;
  for (const id of ids) {
    try { await props.service.deleteTask(id, selectedBoard.value); succeeded++; }
    catch { failed.push(id); }
  }
  selectedTaskIds.value = failed;
  notice.value = failed.length ? `Deleted ${succeeded}; ${failed.length} failed.` : `Deleted ${succeeded} tasks.`;
  if (!failed.length) closeBulkSelection();
  await loadBoard(selectedBoard.value);
  bulkBusy.value = false;
}
function beginRename(): void {
  renameValue.value = selectedBoardInfo.value?.name || selectedBoard.value;
  renameMode.value = true;
}
function countFor(board: KanbanBoard): number {
  return board.total ?? Object.values(board.counts ?? {}).reduce((sum, count) => sum + count, 0);
}
watch(() => props.service, () => { stopBoardEvents(); boards.value = []; boardData.value = null; selectedBoard.value = ""; void loadBoards(); });
onMounted(() => {
  void loadBoards();
  fallbackPollTimer = window.setInterval(() => {
    if (document.visibilityState === "visible" && selectedBoard.value && liveStatus.value !== "connected") {
      void loadBoard(selectedBoard.value);
    }
  }, 60_000);
});
onUnmounted(() => {
  generation++;
  stopBoardEvents();
  if (fallbackPollTimer !== null) window.clearInterval(fallbackPollTimer);
  fallbackPollTimer = null;
});
</script>

<template>
<section class="kanban-view">
  <header class="kanban-heading">
    <div><h2>Kanban</h2><p class="muted">Manage task boards on the connected Hermes gateway.</p></div>
    <div class="kanban-toolbar">
      <button class="control" :disabled="loading || saving" @click="refreshBoards">Refresh</button>
      <button class="primary-button" :disabled="saving" @click="showCreateBoard = !showCreateBoard">New board</button>
    </div>
  </header>
  <p v-if="error" class="error" role="alert">{{ error }}</p><p v-if="notice" class="notice" role="status">{{ notice }}</p>

  <form v-if="showCreateBoard" class="panel kanban-form" @submit.prevent="createBoard">
    <h3>Create board</h3>
    <label>Board identifier<input v-model="boardSlug" class="field-input" required maxlength="48" placeholder="engineering" /></label>
    <label>Display name<input v-model="boardName" class="field-input" maxlength="100" placeholder="Engineering" /></label>
    <label>Description<textarea v-model="boardDescription" class="field-input" rows="2" /></label>
    <div class="kanban-toolbar"><button class="primary-button" :disabled="saving">Create board</button><button class="control" type="button" @click="showCreateBoard = false">Cancel</button></div>
  </form>

  <div class="kanban-boardbar">
    <label class="kanban-board-select">Board
      <select class="field-input" :value="selectedBoard" :disabled="!boards.length" @change="selectBoard(($event.target as HTMLSelectElement).value)">
        <option v-for="board in boards" :key="board.slug" :value="board.slug">{{ board.name || board.slug }} · {{ countFor(board) }}</option>
      </select>
    </label>
    <div v-if="selectedBoardInfo" class="kanban-board-actions">
      <button class="control" :disabled="saving" @click="beginRename">Rename</button>
      <button v-if="selectedBoard.toLowerCase() !== 'default'" class="control danger" :disabled="saving" @click="archiveBoard">Archive board</button>
    </div>
  </div>
  <form v-if="renameMode" class="panel kanban-inline-form" @submit.prevent="renameBoard">
    <label>Board name<input v-model="renameValue" class="field-input" required maxlength="100" /></label>
    <button class="primary-button" :disabled="saving">Save name</button><button class="control" type="button" @click="renameMode = false">Cancel</button>
  </form>

  <template v-if="selectedBoard">
    <div class="kanban-live-row"><span class="kanban-live-indicator" :data-status="liveStatus">{{ liveStatusLabel(liveStatus) }}</span><span v-if="boardData?.latest_event_id != null" class="muted">Event cursor {{ boardData.latest_event_id }}</span></div>
    <div class="kanban-taskbar">
      <input v-model="query" class="field-input kanban-search" type="search" placeholder="Search tasks by title, description, status or ID" />
      <div class="kanban-toolbar"><button class="control" :disabled="saving" @click="multiSelectMode ? closeBulkSelection() : (multiSelectMode = true)">{{ multiSelectMode ? "Exit selection" : "Select tasks" }}</button>
      <button class="primary-button" :disabled="saving" @click="showCreateTask = !showCreateTask">New task</button></div>
    </div>
    <div v-if="multiSelectMode" class="panel kanban-bulkbar">
      <div class="kanban-toolbar"><strong>{{ selectedTaskIds.length }} selected</strong><button class="control compact" @click="toggleAllFilteredTasks">{{ filteredTasks.length && filteredTasks.every(task => selectedTaskIds.includes(task.id)) ? "Clear visible" : "Select visible" }}</button><button class="control compact" @click="closeBulkSelection">Close</button></div>
      <div class="kanban-toolbar">
        <select v-model="bulkTargetStatus" class="field-input kanban-bulk-select"><option value="">Move selected to…</option><option v-for="status in writableStatuses" :key="status" :value="status">{{ kanbanTaskStatusLabel(status) }}</option></select>
        <button class="control compact" :disabled="bulkBusy || !selectedTaskIds.length || !bulkTargetStatus" @click="applyBulkMove">Move</button>
        <input v-model="bulkAssignee" class="field-input kanban-bulk-select" placeholder="Profile to assign" />
        <button class="control compact" :disabled="bulkBusy || !selectedTaskIds.length || !bulkAssignee.trim()" @click="applyBulkAssign(bulkAssignee.trim())">Assign</button>
        <button class="control compact" :disabled="bulkBusy || !selectedTaskIds.length" @click="applyBulkAssign(null)">Unassign</button>
        <button class="control compact" :disabled="bulkBusy || !selectedTaskIds.length" @click="applyBulkArchive">Archive</button>
        <button class="control compact danger" :disabled="bulkBusy || !selectedTaskIds.length" @click="applyBulkDelete">Delete</button>
      </div>
    </div>
    <form v-if="showCreateTask" class="panel kanban-form" @submit.prevent="createTask">
      <h3>Create task</h3>
      <label>Title<input v-model="taskTitle" class="field-input" required maxlength="240" /></label>
      <label>Description<textarea v-model="taskBody" class="field-input" rows="3" /></label>
      <label>Initial column<select v-model="taskTargetStatus" class="field-input"><option value="todo">To do</option><option v-for="status in writableStatuses" :key="status" :value="status">{{ kanbanTaskStatusLabel(status) }}</option></select></label>
      <div class="kanban-toolbar"><button class="primary-button" :disabled="saving">Create task</button><button class="control" type="button" @click="showCreateTask = false">Cancel</button></div>
    </form>
    <p v-if="loading" class="muted">Loading board…</p>
    <div v-else-if="!columns.length" class="panel muted">This board has no columns yet.</div>
    <div v-else class="kanban-columns">
      <section v-for="column in columns" :key="column.name" class="kanban-column">
        <header><h3>{{ kanbanTaskStatusLabel(column.name) }}</h3><span class="kanban-count">{{ column.tasks.length }}</span></header>
        <p v-if="!column.tasks.length" class="kanban-empty">No tasks</p>
        <article v-for="task in column.tasks" :key="task.id" class="kanban-task panel" :class="{ 'is-selected': selectedTaskIds.includes(task.id) }">
          <label v-if="multiSelectMode" class="kanban-task-select"><input type="checkbox" :checked="selectedTaskIds.includes(task.id)" @change="toggleTaskSelection(task.id)" /> Select</label>
          <div class="kanban-task-title"><strong>{{ task.title }}</strong><span v-if="task.priority != null" class="muted">P{{ task.priority }}</span></div>
          <p v-if="task.body" class="muted kanban-task-body">{{ task.body }}</p>
          <div class="kanban-meta"><span v-if="task.assignee">Assigned: {{ task.assignee }}</span><span v-if="task.tenant">Tenant: {{ task.tenant }}</span><span v-if="task.commentCount">Comments: {{ task.commentCount }}</span></div>
          <div class="kanban-task-id">#{{ task.id }}</div>
          <div class="kanban-task-actions">
            <button class="control compact" :disabled="saving" @click="openTaskDetail(task)">Details</button>
            <button v-for="action in kanbanActionsForStatus(task.status)" :key="action.targetStatus" class="control compact" :disabled="saving" @click="moveTask(task, action.targetStatus)">{{ action.targetStatus === 'archived' ? 'Archive' : '→ ' + kanbanTaskStatusLabel(action.targetStatus) }}</button>
            <button class="control compact danger" :disabled="saving" @click="confirmDeleteTask = task">Delete</button>
          </div>
        </article>
      </section>
    </div>
    <section v-if="detail || detailLoading" class="panel kanban-detail" aria-live="polite">
      <header class="kanban-detail-heading">
        <div><h3>{{ detail?.task.title || "Task details" }}</h3><p class="muted">Task #{{ detailTaskId }}</p></div>
        <button class="control" @click="detail = null; detailTaskId = &quot;&quot;; taskLog = null">Close</button>
      </header>
      <div v-if="detail" class="kanban-detail-tabs" role="tablist" aria-label="Task detail sections">
        <button class="control compact" :class="{ active: detailTab === 'overview' }" role="tab" :aria-selected="detailTab === 'overview'" @click="detailTab = 'overview'">Overview</button>
        <button class="control compact" :class="{ active: detailTab === 'discussion' }" role="tab" :aria-selected="detailTab === 'discussion'" @click="detailTab = 'discussion'">Discussion</button>
        <button class="control compact" :class="{ active: detailTab === 'runs' }" role="tab" :aria-selected="detailTab === 'runs'" @click="detailTab = 'runs'">Runs</button>
        <button class="control compact" :class="{ active: detailTab === 'activity' }" role="tab" :aria-selected="detailTab === 'activity'" @click="detailTab = 'activity'">Activity</button>
        <button class="control compact" :class="{ active: detailTab === 'files' }" role="tab" :aria-selected="detailTab === 'files'" @click="detailTab = 'files'">Files</button>
      </div>
      <p v-if="detailLoading" class="muted">Loading task details…</p>
      <template v-else-if="detail">
        <p v-if="detailTab === 'overview' && detail.task.body" class="kanban-detail-body">{{ detail.task.body }}</p>
        <div v-if="detailTab === 'overview'" class="kanban-meta"><span>Status: {{ kanbanTaskStatusLabel(detail.task.status) }}</span><span v-if="detail.task.assignee">Assigned: {{ detail.task.assignee }}</span><span>Runs: {{ detail.runs?.length ?? 0 }}</span><span>Attachments: {{ detail.attachments?.length ?? 0 }}</span></div>
        <div v-if="detailTab === 'overview' && (detail.task.progress || detail.task.warnings || detail.task.workerPid != null)" class="kanban-meta kanban-task-runtime">
          <span v-if="detail.task.progress">Progress: {{ detail.task.progress.done }}/{{ detail.task.progress.total }}</span>
          <span v-if="detail.task.warnings?.count">Warnings: {{ detail.task.warnings.count }}<template v-if="detail.task.warnings.highestSeverity"> · {{ detail.task.warnings.highestSeverity }}</template></span>
          <span v-if="detail.task.workerPid != null">Worker PID: {{ detail.task.workerPid }}</span>
          <span v-if="detail.task.lastHeartbeatAt">Heartbeat: {{ new Date(detail.task.lastHeartbeatAt * 1000).toLocaleString() }}</span>
        </div>
        <p v-if="detailTab === 'overview' && detail.task.result" class="kanban-detail-body"><strong>Result:</strong> {{ detail.task.result }}</p>
        <div v-if="detailTab === 'overview' && detail.links && (detail.links.parents.length || detail.links.children.length)" class="kanban-detail-section">
          <h4>Task links</h4><p class="muted">Parents: {{ detail.links.parents.join(", ") || "None" }} · Children: {{ detail.links.children.join(", ") || "None" }}</p>
        </div>
        <div v-if="detailTab === 'overview' && detail.task.diagnostics?.length" class="kanban-detail-section">
          <h4>Diagnostics</h4><article v-for="(diagnostic, index) in detail.task.diagnostics" :key="diagnostic.kind + index" class="kanban-comment">
            <strong>{{ diagnostic.title }} · {{ diagnostic.severity }}</strong><p>{{ diagnostic.detail }}</p>
          </article>
        </div>
        <div v-if="detailTab === 'overview'" class="kanban-detail-section">
          <h4>Task controls</h4>
          <div class="kanban-toolbar"><button class="control compact" :disabled="runActionBusy" @click="estimateCurrentTask">Estimate tokens</button><button class="control compact" :disabled="runActionBusy" @click="reclaimCurrentTask">Reclaim task</button></div>
          <div class="kanban-toolbar"><input v-model="reassignProfile" class="field-input kanban-reassign-input" placeholder="Target profile" /><button class="control compact" :disabled="runActionBusy || !reassignProfile.trim()" @click="reassignCurrentTask">Reassign</button></div>
          <p v-if="taskEstimate" class="muted">Estimate: {{ taskEstimate.ok ? (taskEstimate.estTokens != null ? taskEstimate.estTokens.toLocaleString() + ' tokens' : 'available') : (taskEstimate.reason || 'unavailable') }}<template v-if="taskEstimate.complexity"> · {{ taskEstimate.complexity }}</template><template v-if="taskEstimate.rationale"> — {{ taskEstimate.rationale }}</template></p>
        </div>
        <div v-if="detailTab === 'discussion' && detail.comments?.length" class="kanban-detail-section"><h4>Comments</h4><article v-for="comment in detail.comments" :key="comment.id" class="kanban-comment"><strong>{{ comment.author }}</strong><p>{{ comment.body }}</p></article></div>
        <p v-else-if="detailTab === 'discussion'" class="muted">No comments yet.</p>
        <form v-if="detailTab === 'discussion'" class="kanban-comment-form" @submit.prevent="postComment"><label for="kanban-comment">Add a comment</label><textarea id="kanban-comment" v-model="commentDraft" class="field-input" rows="2" maxlength="10000" required /><button class="primary-button" :disabled="saving || !commentDraft.trim()">Post comment</button></form>
        <div v-if="detailTab === 'activity' && detail.events?.length" class="kanban-detail-section"><h4>Activity</h4><ul><li v-for="event in detail.events" :key="event.id">{{ event.kind }} · {{ new Date(event.createdAt * 1000).toLocaleString() }}</li></ul></div>
        <div v-if="detailTab === 'runs' && detail.runs?.length" class="kanban-detail-section"><h4>Runs</h4><ul class="kanban-run-list"><li v-for="run in detail.runs" :key="run.id"><span>#{{ run.id }} · {{ run.status }}<span v-if="run.summary"> — {{ run.summary }}</span></span><span class="kanban-toolbar"><button class="control compact" :disabled="runActionBusy" @click="inspectTaskRun(run.id)">Inspect</button><button v-if="run.status === 'running' && run.endedAt == null && detail.task.status === 'running'" class="control compact danger" :disabled="runActionBusy" @click="terminateTaskRun(run.id)">Terminate</button></span></li></ul></div>
        <div v-if="detailTab === 'runs' && inspectedRun" class="kanban-comment"><strong>Run inspection #{{ inspectedRun.runId }}</strong><p>{{ inspectedRun.alive ? "Worker process is alive" : "Worker process is not alive" }}<template v-if="inspectedRun.pid != null"> · PID {{ inspectedRun.pid }}</template><template v-if="inspectedRun.status"> · {{ inspectedRun.status }}</template></p><p v-if="inspectedRun.reason || inspectedRun.error">{{ inspectedRun.reason || inspectedRun.error }}</p><p v-if="inspectedRun.cpuPercent != null">CPU: {{ inspectedRun.cpuPercent }}%<template v-if="inspectedRun.memoryRssBytes != null"> · RSS: {{ (inspectedRun.memoryRssBytes / 1048576).toFixed(1) }} MiB</template></p><button class="control compact" @click="inspectedRun = null">Close inspection</button></div>
        <div v-if="detailTab === 'files'" class="kanban-detail-section kanban-attachments">
          <div class="kanban-attachments-heading"><h4>Attachments ({{ detail.attachments?.length ?? 0 }})</h4><div class="kanban-toolbar">
            <button class="control compact" :disabled="attachmentBusy" @click="refreshAttachments">{{ attachmentBusy ? "Working…" : "Refresh files" }}</button>
            <button class="primary-button compact" :disabled="attachmentBusy" @click="attachmentInput?.click()">Upload files</button>
            <input ref="attachmentInput" class="visually-hidden" type="file" multiple @change="uploadAttachments" />
          </div></div>
          <p v-if="!detail.attachments?.length" class="muted">No attachments yet.</p>
          <ul v-else class="kanban-attachment-list"><li v-for="attachment in detail.attachments" :key="attachment.id">
            <div class="kanban-attachment-info"><strong>{{ attachment.filename || `File #${attachment.id}` }}</strong><span class="muted">{{ attachment.size != null ? `${Math.ceil(attachment.size / 1024)} KB` : "" }}<template v-if="attachment.uploadedBy"> · {{ attachment.uploadedBy }}</template></span></div>
            <div class="kanban-toolbar"><button class="control compact" :disabled="attachmentBusy" @click="downloadTaskAttachment(attachment)">Download</button><button class="control compact danger" :disabled="attachmentBusy" @click="deleteTaskAttachment(attachment)">Delete</button></div>
          </li></ul>
        </div>
        <div v-if="detailTab === 'runs'" class="kanban-detail-section"><button class="control" :disabled="logLoading" @click="loadTaskLog">{{ logLoading ? "Loading log…" : "Load worker log" }}</button><pre v-if="taskLog" class="kanban-log">{{ taskLog.content || "No worker log content." }}</pre></div>
      </template>
    </section>
  </template>
  <div v-else-if="!loading" class="panel muted">No active boards are available. Create a board to get started.</div>
  <div v-if="confirmDeleteTask" class="kanban-confirm panel" role="alertdialog" aria-label="Confirm task deletion">
    <p>Delete task “{{ confirmDeleteTask.title }}”? This cannot be undone.</p>
    <div class="kanban-toolbar"><button class="primary-button danger-button" :disabled="saving" @click="deleteTask">Delete task</button><button class="control" @click="confirmDeleteTask = null">Cancel</button></div>
  </div>
</section>
</template>

<style scoped>
.kanban-view{display:grid;gap:16px;min-width:0}.kanban-live-row{display:flex;align-items:center;gap:10px;flex-wrap:wrap;font-size:.78rem}.kanban-live-indicator{display:inline-flex;align-items:center;border-radius:999px;padding:4px 10px;background:var(--md-sys-color-surface-container-high);color:var(--md-sys-color-on-surface-variant)}.kanban-live-indicator[data-status="connected"]{background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container)}.kanban-live-indicator[data-status="auth-failed"],.kanban-live-indicator[data-status="board-unavailable"]{background:var(--md-sys-color-error-container);color:var(--md-sys-color-on-error-container)}.kanban-detail{display:grid;gap:12px}.kanban-detail-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.kanban-detail-heading h3{margin:0}.kanban-detail-tabs{display:flex;gap:6px;flex-wrap:wrap;border-bottom:1px solid var(--md-sys-color-outline-variant);padding-bottom:10px}.kanban-detail-tabs .active{background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container)}.kanban-detail-heading p{margin:4px 0}.kanban-detail-body{white-space:pre-wrap;overflow-wrap:anywhere}.kanban-run-list{display:grid;gap:8px;padding-inline-start:20px}.kanban-run-list li{display:flex;align-items:center;justify-content:space-between;gap:8px;flex-wrap:wrap}.kanban-reassign-input{max-width:260px}.kanban-detail-section{display:grid;gap:8px}.kanban-attachments-heading,.kanban-attachment-list li{display:flex;align-items:center;justify-content:space-between;gap:12px;flex-wrap:wrap}.kanban-attachments-heading h4{margin:0}.kanban-attachment-list{list-style:none;margin:0;padding:0;display:grid;gap:8px}.kanban-attachment-list li{padding:10px;border:1px solid var(--md-sys-color-outline-variant);border-radius:10px}.kanban-attachment-info{display:grid;gap:3px;min-width:0;overflow-wrap:anywhere}.visually-hidden{position:absolute;width:1px;height:1px;padding:0;margin:-1px;overflow:hidden;clip:rect(0,0,0,0);white-space:nowrap;border:0}.kanban-detail-section h4{margin:0}.kanban-comment{padding:10px;border-radius:10px;background:var(--md-sys-color-surface-container-low)}.kanban-comment p{margin:5px 0 0;white-space:pre-wrap}.kanban-comment-form{display:grid;gap:8px}.kanban-comment-form textarea{width:100%}.kanban-log{max-height:320px;overflow:auto;padding:12px;border-radius:10px;background:var(--md-sys-color-surface-container-high);white-space:pre-wrap;overflow-wrap:anywhere}.kanban-heading,.kanban-toolbar,.kanban-boardbar,.kanban-taskbar,.kanban-board-actions,.kanban-task-title,.kanban-task-actions{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.kanban-heading,.kanban-boardbar,.kanban-taskbar{justify-content:space-between}.kanban-heading h2{margin:0}.kanban-heading p{margin:5px 0 0}.kanban-form,.kanban-inline-form{display:grid;gap:12px;max-width:620px}.kanban-form h3{margin:0}.kanban-form label,.kanban-inline-form label,.kanban-board-select{display:grid;gap:6px;min-width:0}.kanban-form .field-input,.kanban-inline-form .field-input,.kanban-board-select .field-input,.kanban-search{width:100%;min-width:0}.kanban-boardbar{padding:12px 0;border-block:1px solid var(--md-sys-color-outline-variant)}.kanban-board-select{min-width:min(320px,100%);flex:1}.kanban-search{max-width:480px;flex:1}.kanban-columns{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:12px;align-items:start}.kanban-column{min-width:0;border:1px solid var(--md-sys-color-outline-variant);border-radius:16px;padding:12px;background:var(--md-sys-color-surface-container-low)}.kanban-column>header{display:flex;align-items:center;justify-content:space-between;margin-bottom:10px}.kanban-column h3{margin:0;font-size:1rem}.kanban-count{border-radius:999px;padding:2px 9px;background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container);font-size:.8rem}.kanban-empty{color:var(--md-sys-color-on-surface-variant);font-size:.88rem}.kanban-task{padding:12px;margin:0 0 10px;display:grid;gap:8px;background:var(--md-sys-color-surface-container)}.kanban-task.is-selected{outline:2px solid var(--md-sys-color-primary)}.kanban-task-select{display:flex;align-items:center;gap:6px;font-size:.8rem}.kanban-bulkbar{display:grid;gap:10px}.kanban-bulk-select{width:auto;min-width:180px;max-width:260px}.kanban-task-title{justify-content:space-between;align-items:flex-start}.kanban-task-title strong{overflow-wrap:anywhere}.kanban-task-body{margin:0;white-space:pre-wrap;overflow-wrap:anywhere;max-height:100px;overflow:auto}.kanban-meta{display:flex;gap:8px;flex-wrap:wrap;color:var(--md-sys-color-on-surface-variant);font-size:.78rem}.kanban-task-id{font: .72rem ui-monospace,monospace;color:var(--md-sys-color-on-surface-variant);overflow-wrap:anywhere}.kanban-task-actions{padding-top:6px;border-top:1px solid var(--md-sys-color-outline-variant)}.compact{font-size:.76rem;padding:5px 9px}.danger{color:var(--md-sys-color-error)}.danger-button{background:var(--md-sys-color-error)!important;color:var(--md-sys-color-on-error)!important}.kanban-confirm{position:sticky;bottom:12px;z-index:2;box-shadow:0 6px 24px #0002}.kanban-inline-form{grid-template-columns:minmax(0,1fr) auto auto;align-items:end}.kanban-inline-form label{grid-column:1/-1}@media(max-width:640px){.kanban-inline-form{grid-template-columns:1fr 1fr}.kanban-inline-form label{grid-column:1/-1}.kanban-heading{align-items:flex-start}.kanban-taskbar{align-items:stretch}.kanban-taskbar>*{width:100%;max-width:none}}
</style>
