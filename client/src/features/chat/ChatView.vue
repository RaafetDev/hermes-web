<script setup lang="ts">
import { computed, nextTick, onMounted, onUnmounted, ref, watch } from "vue";
import {
  sessionMessageDisplayReasoningText,
  sessionMessageTimestampMs,
  sessionMessageVisibleText,
  type SessionInfo,
  type SessionMessage
} from "@hermes-web/shared";
import { HermesGatewaySocket, GatewayRpcError } from "../../services/gateway/gatewaySocket";
import type { ParsedGatewayEvent } from "../../services/gateway/eventParser";
import { StreamSegmentGate } from "../../services/gateway/streamSegmentGate";
import { HermesSessionService } from "../../services/sessions/sessionService";
import { classifySlashCommand } from "./slashCommands";

const props = defineProps<{ service: HermesSessionService; socket: HermesGatewaySocket }>();

type ChatRole = "user" | "assistant" | "tool" | "system";
type DeliveryState = "sending" | "sent" | "queued" | "failed";
interface ChatMessage {
  id: string;
  role: ChatRole;
  content: string;
  createdAt: number;
  status?: DeliveryState;
  streaming?: boolean;
  reasoning?: string;
  toolStatus?: "running" | "complete";
  preview?: string;
  warning?: string;
  paused?: boolean;
  attachments?: Array<{ name: string; mimeType: string; size: number }>;
}

const sessions = ref<SessionInfo[]>([]);
const selectedSessionId = ref<string | null>(null);
const runtimeSessionId = ref<string | null>(null);
const messages = ref<ChatMessage[]>([]);
const composer = ref("");
const pendingAttachments = ref<File[]>([]);
const fileInput = ref<HTMLInputElement | null>(null);
const sessionAuthority = ref(false);
const loadingSessions = ref(false);
const loadingTranscript = ref(false);
const isSending = ref(false);
const isStreaming = ref(false);
const isResumingSession = ref(false);
const errorMessage = ref("");
const messageScroller = ref<HTMLDivElement | null>(null);
const activeTurnId = ref<string | null>(null);
const streamGate = new StreamSegmentGate();
const guiCreateSourceRequired = ref(false);
let boundSocket: HermesGatewaySocket | null = null;

const selectedSession = computed(() =>
  sessions.value.find((session) => session.id === selectedSessionId.value) ?? null
);
const activeTitle = computed(() =>
  selectedSession.value?.title?.trim()
  || selectedSession.value?.display_name?.trim()
  || (selectedSessionId.value ? selectedSessionId.value : "New conversation")
);
const canSend = computed(() =>
  (composer.value.trim().length > 0 || pendingAttachments.value.length > 0) && !isSending.value && !loadingTranscript.value && !isResumingSession.value &&
  (!selectedSessionId.value || runtimeSessionId.value !== null) && props.socket.status === "ready"
);

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null && !Array.isArray(value)
    ? value as Record<string, unknown>
    : null;
}
function stringValue(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}
function newId(): string {
  if (typeof crypto === "undefined" || typeof crypto.randomUUID !== "function") {
    throw new Error("Secure random IDs require Web Crypto");
  }
  return crypto.randomUUID();
}
function errorText(error: unknown): string {
  return error instanceof Error ? error.message : "The gateway request failed.";
}
function isSessionCreateSourceRefusal(error: unknown): boolean {
  if (!(error instanceof GatewayRpcError) || error.code !== 4001) return false;
  const data = asRecord(error.data);
  return Array.isArray(data?.fields) && data.fields.includes("source");
}
function mapSessionMessage(message: SessionMessage): ChatMessage {
  const roleValue = (message.role ?? "assistant").toLowerCase();
  const role: ChatRole = roleValue === "user" || roleValue === "assistant" || roleValue === "tool"
    ? roleValue
    : "system";
  const reasoning = sessionMessageDisplayReasoningText(message);
  return {
    id: message.id === null || message.id === undefined ? newId() : String(message.id),
    role,
    content: sessionMessageVisibleText(message),
    createdAt: sessionMessageTimestampMs(message) ?? Date.now(),
    ...(reasoning ? { reasoning } : {})
  };
}
function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat(undefined, { hour: "2-digit", minute: "2-digit" }).format(new Date(timestamp));
}
function sessionTitle(session: SessionInfo): string {
  return session.title?.trim() || session.display_name?.trim()
    || session.preview?.trim().slice(0, 72) || session.id;
}

async function loadSessions(): Promise<void> {
  loadingSessions.value = true;
  try {
    const page = await props.service.getSessions({ limit: 40, offset: 0, order: "recent", archived: "exclude" });
    sessions.value = page.sessions ?? [];
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    loadingSessions.value = false;
  }
}
async function loadTranscript(sessionId: string): Promise<void> {
  loadingTranscript.value = true;
  try {
    const page = await props.service.getSessionMessages(sessionId, {
      limit: 100, offset: 0, order: "latest", includeCompacted: true
    });
    messages.value = (page.messages ?? []).map(mapSessionMessage);
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    loadingTranscript.value = false;
  }
}
async function openSession(session: SessionInfo): Promise<void> {
  if (isSending.value || loadingTranscript.value || selectedSessionId.value === session.id) return;
  errorMessage.value = "";
  loadingTranscript.value = true;
  isResumingSession.value = true;
  messages.value = [];
  selectedSessionId.value = null;
  runtimeSessionId.value = null;
  streamGate.reset();
  activeTurnId.value = null;
  isStreaming.value = false;
  try {
    const result = await props.socket.sendRpc<Record<string, unknown>>("session.resume", {
      session_id: session.id, source: "desktop", omit_messages: true
    });
    const runtimeId = stringValue(result.session_id)?.trim();
    if (!runtimeId) throw new Error("The gateway did not return a runtime session ID.");
    selectedSessionId.value = session.id;
    runtimeSessionId.value = runtimeId;
    await loadTranscript(session.id);
  } catch (error) {
    errorMessage.value = errorText(error);
  } finally {
    loadingTranscript.value = false;
    isResumingSession.value = false;
  }
}
function startNewChat(): void {
  if (isSending.value) return;
  selectedSessionId.value = null;
  runtimeSessionId.value = null;
  messages.value = [];
  composer.value = "";
  pendingAttachments.value = [];
  activeTurnId.value = null;
  isStreaming.value = false;
  isSending.value = false;
  isResumingSession.value = false;
  errorMessage.value = "";
  streamGate.reset();
}
async function mintDraftSession(): Promise<string> {
  const source = guiCreateSourceRequired.value ? "gui" : "desktop";
  let result: Record<string, unknown>;
  try {
    result = await props.socket.sendRpc<Record<string, unknown>>("session.create", { source });
  } catch (error) {
    if (!guiCreateSourceRequired.value && isSessionCreateSourceRefusal(error)) {
      guiCreateSourceRequired.value = true;
      result = await props.socket.sendRpc<Record<string, unknown>>("session.create", { source: "gui" });
    } else {
      throw error;
    }
  }
  const runtimeId = stringValue(result.session_id)?.trim();
  if (!runtimeId) throw new Error("The gateway did not return a valid session creation response.");
  const storageId = stringValue(result.stored_session_id)?.trim() || runtimeId;
  runtimeSessionId.value = runtimeId;
  selectedSessionId.value = storageId;
  if (Object.prototype.hasOwnProperty.call(result, "authority_epoch")) void loadSessions();
  return runtimeId;
}
function ensureAssistantMessage(): ChatMessage {
  for (let index = messages.value.length - 1; index >= 0; index -= 1) {
    const message = messages.value[index];
    if (!message) continue;
    if (message.role === "assistant" && message.streaming) return message;
    if (message.role === "user") break;
  }
  const message: ChatMessage = {
    id: newId(), role: "assistant", content: "", createdAt: Date.now(), streaming: true
  };
  messages.value.push(message);
  return message;
}
function findToolMessage(toolId: string | null, name: string | null): ChatMessage | undefined {
  return [...messages.value].reverse().find((message) =>
    message.role === "tool" && (toolId ? message.id === toolId : message.content.startsWith(name ?? "Tool"))
  );
}

async function resumeSelectedSession(socket: HermesGatewaySocket): Promise<void> {
  const storedSessionId = selectedSessionId.value;
  if (!storedSessionId) return;

  isResumingSession.value = true;
  try {
    const result = await socket.sendRpc<Record<string, unknown>>("session.resume", {
      session_id: storedSessionId,
      source: "desktop",
      omit_messages: true
    });
    const runtimeId = stringValue(result.session_id)?.trim();
    if (!runtimeId) throw new Error("The gateway did not return a runtime session ID.");
    if (socket !== props.socket || storedSessionId !== selectedSessionId.value) return;
    runtimeSessionId.value = runtimeId;
  } catch (error) {
    if (socket === props.socket && storedSessionId === selectedSessionId.value) {
      runtimeSessionId.value = null;
      errorMessage.value = "Could not reattach the active conversation: " + errorText(error);
    }
  } finally {
    if (socket === props.socket && storedSessionId === selectedSessionId.value) {
      isResumingSession.value = false;
    }
  }
}

function handleGatewayEvent(event: ParsedGatewayEvent): void {
  if (event.type === "gateway.ready") {
    sessionAuthority.value = event.sessionAuthority === true;
    if (selectedSessionId.value) void resumeSelectedSession(props.socket);
    return;
  }
  if (event.type === "session.updated") {
    void loadSessions();
    return;
  }
  const currentRuntime = runtimeSessionId.value;
  const currentStored = selectedSessionId.value;
  if (!event.sessionId || (event.sessionId !== currentRuntime && event.sessionId !== currentStored)) return;

  switch (event.type) {
    case "message.start": {
      const admission = streamGate.evaluate(event);
      if (admission.kind !== "accept") return;
      activeTurnId.value = event.turnId ?? null;
      isStreaming.value = true;
      ensureAssistantMessage();
      void loadSessions();
      break;
    }
    case "message.delta":
    case "message.token": {
      const admission = streamGate.evaluate(event);
      if (admission.kind === "gap") {
        errorMessage.value = "A streamed message segment was missing. Reloading the saved transcript.";
        if (selectedSessionId.value) {
          void loadTranscript(selectedSessionId.value).finally(() => {
            if (runtimeSessionId.value) streamGate.resetSession(runtimeSessionId.value);
            isStreaming.value = false;
            activeTurnId.value = null;
          });
        }
        return;
      }
      if (admission.kind === "accept") {
        isStreaming.value = true;
        ensureAssistantMessage().content += admission.event.token ?? "";
      }
      break;
    }
    case "message.interim":
      streamGate.evaluate(event);
      isStreaming.value = true;
      break;
    case "thinking.delta":
    case "reasoning.delta": {
      const assistant = ensureAssistantMessage();
      assistant.reasoning = (assistant.reasoning ?? "") + (event.token ?? "");
      break;
    }
    case "reasoning.available":
      ensureAssistantMessage().reasoning = event.text ?? "";
      break;
    case "message.complete": {
      const assistant = ensureAssistantMessage();
      if (event.text !== undefined && event.text !== null) assistant.content = event.text;
      assistant.streaming = false;
      assistant.paused = event.paused === true;
      if (event.sessionId && (event.turnId ?? activeTurnId.value)) {
        streamGate.markTurnCompleted(event.sessionId, event.turnId ?? activeTurnId.value!);
      }
      isStreaming.value = false;
      break;
    }
    case "message.done": {
      if (event.sessionId && activeTurnId.value) {
        streamGate.markTurnCompleted(event.sessionId, activeTurnId.value);
      }
      for (const message of messages.value) {
        if (message.role === "assistant" && message.streaming) message.streaming = false;
      }
      activeTurnId.value = null;
      isStreaming.value = false;
      void loadSessions();
      break;
    }
    case "tool.start": {
      const toolId = event.toolId || newId();
      messages.value.push({
        id: toolId, role: "tool", content: event.name || "Tool",
        createdAt: Date.now(), toolStatus: "running"
      });
      isStreaming.value = true;
      break;
    }
    case "tool.progress": {
      const tool = findToolMessage(event.toolId ?? null, event.name ?? null);
      if (tool) tool.preview = event.preview ?? "";
      break;
    }
    case "tool.complete": {
      const tool = findToolMessage(event.toolId ?? null, event.name ?? null);
      if (tool) {
        tool.toolStatus = "complete";
        const output = stringValue(event.payload?.output);
        if (output) tool.preview = output;
      }
      break;
    }
    case "tool.output_risk": {
      const tool = findToolMessage(event.toolId ?? null, event.name ?? null);
      if (tool) tool.warning = "Output risk: " + (event.risk ?? "low");
      break;
    }
    case "session.title":
      if (event.storedSessionId) {
        sessions.value = sessions.value.map((session) =>
          session.id === event.storedSessionId ? { ...session, title: event.title ?? session.title } : session
        );
      }
      break;
    case "session.reclaimed":
      if (event.runtimeSessionId === runtimeSessionId.value && event.storedSessionId) {
        selectedSessionId.value = event.storedSessionId;
      }
      break;
    default:
      break;
  }
}

function addLocalAssistantMessage(content: string): void {
  messages.value.push({ id: newId(), role: "assistant", content, createdAt: Date.now() });
}

async function submitPromptText(text: string, queued = false, attachments: File[] = []): Promise<void> {
  const submissionId = newId();
  const userMessage: ChatMessage = {
    id: submissionId, role: "user", content: text, createdAt: Date.now(), status: "sending",
    ...(attachments.length ? { attachments: attachments.map((file) => ({ name: file.name, mimeType: file.type || "application/octet-stream", size: file.size })) } : {})
  };
  messages.value.push(userMessage);
  isSending.value = true;
  const fileRefs: string[] = [];
  const imageRefs: Array<{ path: string; mime: string }> = [];
  const cleanupPaths: string[] = [];
  const retainedCleanupPaths = new Set<string>();
  try {
    const runtimeId = runtimeSessionId.value ?? await mintDraftSession();
    for (const file of attachments) {
      const mimeType = file.type || "application/octet-stream";
      const isImage = mimeType.toLowerCase().startsWith("image/");
      let staged: Awaited<ReturnType<HermesSessionService["stageChatAttachment"]>> | null = null;
      if (file.size > 10 * 1024 * 1024) {
        staged = await props.service.stageChatAttachment(file);
        if (staged.cleanupPath) cleanupPaths.push(staged.cleanupPath);
      }
      if (isImage) {
        let path: string | null = null;
        let imageMime = staged?.mimeType || mimeType;
        if (staged) {
          path = staged.path;
          if (!sessionAuthority.value) {
            const reply = await props.socket.sendRpc<Record<string, unknown>>("image.attach", { session_id: runtimeId, path });
            if (reply.attached !== true) throw new Error(`Image attachment was not accepted: ${file.name}`);
          }
        } else {
          const reply = await props.socket.sendRpc<Record<string, unknown>>("image.attach_bytes", {
            session_id: runtimeId,
            content_base64: await fileToDataUrl(file),
            filename: file.name,
            ext: file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() : ""
          });
          if (reply.attached !== true) throw new Error(`Image attachment was not accepted: ${file.name}`);
          if (sessionAuthority.value) {
            path = stringValue(reply.path);
            imageMime = stringValue(reply.mime) || imageMime;
          }
        }
        if (sessionAuthority.value) {
          if (!path) throw new Error(`Gateway returned no image path for ${file.name}`);
          imageRefs.push({ path, mime: imageMime });
        }
        continue;
      }
      const reply = staged
        ? await props.socket.sendRpc<Record<string, unknown>>("file.attach", { session_id: runtimeId, path: staged.path, name: file.name })
        : await props.socket.sendRpc<Record<string, unknown>>("file.attach", { session_id: runtimeId, data_url: await fileToDataUrl(file), name: file.name });
      const refText = stringValue(reply.ref_text);
      if (!refText?.trim()) throw new Error(`File attachment was not accepted: ${file.name}`);
      fileRefs.push(refText);
      if (staged?.cleanupPath && reply.uploaded === false) retainedCleanupPaths.add(staged.cleanupPath);
    }
    const promptText = fileRefs.length ? fileRefs.join("\n") + (text.trim() ? `\n\n${text}` : "") : text;
    const result = await props.socket.sendRpc<Record<string, unknown>>("prompt.submit", {
      session_id: runtimeId, text: promptText, submission_id: submissionId,
      ...(queued ? { queued: true } : {}),
      ...(sessionAuthority.value && imageRefs.length ? { attachments: imageRefs } : {})
    });
    const status = stringValue(result.status);
    if (status === "rejected") throw new Error(stringValue(result.error) ?? "The gateway rejected this prompt.");
    if (status && !["accepted", "queued", "streaming", "redirected", "steered"].includes(status)) {
      throw new Error("Unexpected prompt submission status: " + status);
    }
    userMessage.status = status === "queued" ? "queued" : queued ? "queued" : "sent";
    isStreaming.value = true;
  } catch (error) {
    userMessage.status = "failed";
    composer.value = text;
    if (attachments.length) pendingAttachments.value = [...attachments, ...pendingAttachments.value];
    throw error;
  } finally {
    isSending.value = false;
    for (const path of cleanupPaths) {
      if (retainedCleanupPaths.has(path)) continue;
      try { await props.service.deleteStagedChatAttachment(path); } catch { /* best-effort cleanup */ }
    }
  }
}

async function fileToDataUrl(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return `data:${file.type || "application/octet-stream"};base64,${btoa(binary)}`;
}

function addSelectedFiles(event: Event): void {
  const input = event.target as HTMLInputElement;
  const selected = Array.from(input.files ?? []);
  if (selected.length) pendingAttachments.value = [...pendingAttachments.value, ...selected];
  input.value = "";
}

function removePendingFile(index: number): void {
  pendingAttachments.value = pendingAttachments.value.filter((_, current) => current !== index);
}

async function executeSlashCommand(command: string, depth = 0): Promise<void> {
  if (depth > 5) throw new Error("Slash command alias recursion limit reached.");
  const sessionId = runtimeSessionId.value;
  if (!sessionId) throw new Error("Create or resume a conversation before running this command.");

  const parts = command.trim().split(/\s+/, 2);
  const name = (parts[0] ?? "").toLowerCase().replace(/^\//, "");
  const argument = parts[1] ?? "";
  let result: Record<string, unknown>;
  try {
    result = await props.socket.sendRpc<Record<string, unknown>>("slash.exec", {
      session_id: sessionId,
      command: command.replace(/^\//, "")
    });
  } catch (primaryError) {
    try {
      result = await props.socket.sendRpc<Record<string, unknown>>("command.dispatch", {
        name,
        arg: argument,
        session_id: sessionId
      });
    } catch {
      throw primaryError;
    }
  }

  const type = stringValue(result.type);
  if (type === "send" || type === "skill") {
    const message = stringValue(result.message) ?? "";
    if (!message.trim()) throw new Error("The command returned an empty prompt.");
    await submitPromptText(message);
    return;
  }
  if (type === "alias") {
    const target = stringValue(result.target);
    if (!target) throw new Error("The command returned an invalid alias target.");
    await executeSlashCommand(target, depth + 1);
    return;
  }
  const output = stringValue(result.output) ?? stringValue(result.message)
    ?? (type ? `/${name}: command completed (${type})` : `/${name}: no output`);
  addLocalAssistantMessage(output);
}

async function sendMessage(): Promise<void> {
  const text = composer.value.trim();
  const selectedFiles = [...pendingAttachments.value];
  if ((!text && selectedFiles.length === 0) || isSending.value || props.socket.status !== "ready") return;
  const route = selectedFiles.length ? { kind: "not-command" as const } : classifySlashCommand(text);
  composer.value = "";
  pendingAttachments.value = [];
  errorMessage.value = "";

  try {
    switch (route.kind) {
      case "not-command":
        await submitPromptText(text, isStreaming.value, selectedFiles);
        return;
      case "interrupt":
        await interrupt();
        return;
      case "stop":
        await stopSessionAndProcesses();
        return;
      case "new-session":
        startNewChat();
        return;
      case "open-history":
        addLocalAssistantMessage("Choose a saved conversation from the Conversations list to resume it.");
        return;
      case "queue":
        await submitPromptText(route.text, true);
        return;
      case "queue-management":
        addLocalAssistantMessage(`/queue ${route.verb} is not supported in the web client yet. Use /queue <prompt> to queue a message.`);
        return;
      case "dispatch": {
        const commandBubble: ChatMessage = {
          id: newId(), role: "user", content: text, createdAt: Date.now(), status: "sending"
        };
        messages.value.push(commandBubble);
        try {
          await executeSlashCommand(text);
          commandBubble.status = "sent";
        } catch (error) {
          commandBubble.status = "failed";
          throw error;
        }
        return;
      }
    }
  } catch (error) {
    composer.value = text;
    errorMessage.value = errorText(error);
  }
}
async function interrupt(): Promise<void> {
  if (!runtimeSessionId.value || !isStreaming.value) return;
  try {
    await props.socket.sendRpc("session.interrupt", { session_id: runtimeSessionId.value });
  } catch (error) {
    errorMessage.value = errorText(error);
  }
}

async function stopSessionAndProcesses(): Promise<void> {
  await interrupt();
  try {
    const result = await props.socket.sendRpc<Record<string, unknown>>("process.stop", {});
    const killed = typeof result.killed === "number" && Number.isFinite(result.killed)
      ? Math.max(0, Math.floor(result.killed))
      : 0;
    addLocalAssistantMessage(killed > 0
      ? `Stopped ${killed} background process${killed === 1 ? "" : "es"}.`
      : "No background processes to stop.");
  } catch (error) {
    addLocalAssistantMessage("Could not stop background processes: " + errorText(error));
  }
}
function attachSocket(socket: HermesGatewaySocket): void {
  if (boundSocket && boundSocket.onEvent === handleGatewayEvent) boundSocket.onEvent = undefined;
  boundSocket = socket;
  sessionAuthority.value = socket.sessionAuthority;
  if (selectedSessionId.value) {
    // A replacement socket has no runtime attachment yet. Keep the transcript,
    // but prevent sends until gateway.ready lets us resume the stored session.
    runtimeSessionId.value = null;
    isResumingSession.value = true;
  } else {
    isResumingSession.value = false;
  }
  socket.onEvent = handleGatewayEvent;
}

watch(() => props.socket, attachSocket, { immediate: true });
watch(messages, async () => {
  await nextTick();
  const element = messageScroller.value;
  if (element) element.scrollTop = element.scrollHeight;
}, { deep: true, flush: "post" });
onMounted(() => { void loadSessions(); });
onUnmounted(() => {
  if (boundSocket && boundSocket.onEvent === handleGatewayEvent) boundSocket.onEvent = undefined;
  boundSocket = null;
});
</script>

<template>
  <section class="chat-workspace">
    <aside class="chat-rail">
      <header class="chat-rail-header">
        <div><h2>Conversations</h2><p class="chat-muted">Recent Hermes sessions</p></div>
        <button class="chat-icon-button" type="button" aria-label="Start a new chat" title="New chat" :disabled="isSending" @click="startNewChat">+</button>
      </header>
      <div class="chat-session-list">
        <p v-if="loadingSessions" class="chat-muted chat-empty-list">Loading sessions…</p>
        <p v-else-if="sessions.length === 0" class="chat-muted chat-empty-list">No saved conversations yet.</p>
        <button
          v-for="session in sessions"
          :key="session.id"
          class="chat-session-item"
          :class="{ 'chat-session-active': selectedSessionId === session.id }"
          type="button"
          :disabled="loadingTranscript"
          @click="openSession(session)"
        >
          <span class="chat-session-title">{{ sessionTitle(session) }}</span>
          <span class="chat-session-meta">{{ session.message_count ?? 0 }} messages</span>
        </button>
      </div>
      <button class="chat-refresh-button" type="button" :disabled="loadingSessions" @click="loadSessions">Refresh history</button>
    </aside>

    <div class="chat-main-panel">
      <header class="chat-main-header">
        <div class="chat-heading">
          <h2>{{ activeTitle }}</h2>
          <p class="chat-muted">{{ isStreaming ? "Hermes is responding" : "Connected to the live gateway" }}</p>
        </div>
        <button class="chat-refresh-button" type="button" :disabled="loadingTranscript" @click="selectedSessionId ? loadTranscript(selectedSessionId) : startNewChat()">Reload</button>
      </header>

      <p v-if="errorMessage" class="chat-error" role="alert">{{ errorMessage }}</p>

      <div ref="messageScroller" class="chat-message-list" role="log" aria-live="polite" aria-relevant="additions text">
        <div v-if="loadingTranscript" class="chat-empty-state">
          <span class="chat-spinner"></span><p>Loading conversation…</p>
        </div>
        <div v-else-if="messages.length === 0" class="chat-empty-state">
          <div class="chat-empty-mark">H</div>
          <h3>What would you like to work on?</h3>
          <p>Send a prompt to start a new Hermes session. Your conversation will appear here.</p>
        </div>
        <article
          v-for="message in messages"
          :key="message.id"
          class="chat-message"
          :class="{
            'chat-message-user': message.role === 'user',
            'chat-message-assistant': message.role === 'assistant',
            'chat-message-tool': message.role === 'tool',
            'chat-message-system': message.role === 'system',
            'chat-message-streaming': message.streaming
          }"
        >
          <header class="chat-message-header">
            <span class="chat-message-role">{{ message.role === "assistant" ? "Hermes" : message.role === "user" ? "You" : message.role === "tool" ? "Tool" : "System" }}</span>
            <span class="chat-message-time">{{ formatTime(message.createdAt) }}</span>
            <span v-if="message.status === 'queued'" class="chat-message-state">Queued</span>
            <span v-else-if="message.status === 'failed'" class="chat-message-state chat-message-failed">Not sent</span>
            <span v-else-if="message.paused" class="chat-message-state">Paused</span>
          </header>
          <pre v-if="message.content" class="chat-message-content">{{ message.content }}</pre>
          <ul v-if="message.attachments?.length" class="chat-message-attachments">
            <li v-for="attachment in message.attachments" :key="attachment.name + attachment.size">
              {{ attachment.name }} <span>{{ attachment.mimeType }} · {{ (attachment.size / 1024).toFixed(1) }} KB</span>
            </li>
          </ul>
          <div v-if="message.toolStatus" class="chat-tool-status">
            <span class="chat-tool-dot" :class="{ 'chat-tool-dot-done': message.toolStatus === 'complete' }"></span>
            {{ message.toolStatus === "running" ? "Running" : "Completed" }}
            <span v-if="message.preview" class="chat-tool-preview">{{ message.preview }}</span>
          </div>
          <p v-if="message.warning" class="chat-tool-warning">{{ message.warning }}</p>
          <details v-if="message.reasoning" class="chat-reasoning">
            <summary>Reasoning</summary><pre>{{ message.reasoning }}</pre>
          </details>
          <span v-if="message.streaming && !message.content" class="chat-typing-dots" aria-label="Hermes is typing">•••</span>
        </article>
      </div>

      <form class="chat-composer" @submit.prevent="sendMessage">
        <label class="chat-composer-label" for="chat-prompt">Message Hermes</label>
        <input ref="fileInput" class="chat-file-input" type="file" multiple aria-label="Choose chat attachments" @change="addSelectedFiles" />
        <div v-if="pendingAttachments.length" class="chat-pending-files">
          <div v-for="(file, index) in pendingAttachments" :key="file.name + file.size + index" class="chat-pending-file">
            <span>{{ file.name }} <small>{{ (file.size / 1024).toFixed(1) }} KB</small></span>
            <button type="button" :aria-label="`Remove ${file.name}`" @click="removePendingFile(index)">×</button>
          </div>
        </div>
        <textarea
          id="chat-prompt"
          v-model="composer"
          class="chat-composer-input"
          rows="3"
          placeholder="Ask Hermes anything…"
          :disabled="props.socket.status !== 'ready' || loadingTranscript"
          @keydown.ctrl.enter.prevent="sendMessage"
          @keydown.meta.enter.prevent="sendMessage"
        ></textarea>
        <footer class="chat-composer-footer">
          <span class="chat-muted">{{ isStreaming ? "New prompts are queued while Hermes is working." : "Ctrl/⌘ + Enter to send" }}</span>
          <div class="chat-composer-actions">
            <button class="chat-attach-button" type="button" :disabled="isSending || props.socket.status !== 'ready'" @click="fileInput?.click()">Attach files</button>
            <button v-if="isStreaming" class="chat-stop-button" type="button" @click="interrupt">Stop</button>
            <button class="chat-send-button" type="submit" :disabled="!canSend">{{ isSending ? "Sending…" : "Send" }}</button>
          </div>
        </footer>
      </form>
    </div>
  </section>
</template>

<style scoped>
.chat-workspace {
  display: grid;
  grid-template-columns: minmax(220px, 270px) minmax(0, 1fr);
  gap: 16px;
  min-height: min(760px, calc(100vh - 150px));
  color: var(--md-sys-color-on-surface);
}
.chat-rail, .chat-main-panel {
  min-width: 0;
  border: 1px solid var(--md-sys-color-outline-variant);
  border-radius: var(--hermes-shape-large);
  background: var(--md-sys-color-surface-container-low);
}
.chat-rail { display: flex; flex-direction: column; overflow: hidden; }
.chat-rail-header, .chat-main-header {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 16px; border-bottom: 1px solid var(--md-sys-color-outline-variant);
}
.chat-rail-header h2, .chat-main-header h2 { margin: 0; font-size: 16px; font-weight: 600; }
.chat-muted { color: var(--md-sys-color-on-surface-variant); font-size: 12px; line-height: 1.45; }
.chat-rail-header p, .chat-main-header p { margin: 3px 0 0; }
.chat-icon-button {
  width: 38px; height: 38px; flex: 0 0 auto; border: 0; border-radius: 50%;
  background: var(--md-sys-color-primary-container); color: var(--md-sys-color-on-primary-container);
  font-size: 24px; line-height: 1; cursor: pointer;
}
.chat-session-list { flex: 1; overflow: auto; padding: 8px; }
.chat-session-item {
  display: flex; flex-direction: column; gap: 5px; width: 100%; padding: 11px 12px;
  border: 0; border-radius: var(--hermes-shape-medium); background: transparent; color: inherit;
  text-align: start; cursor: pointer;
}
.chat-session-item:hover { background: var(--md-sys-color-surface-container); }
.chat-session-active { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.chat-session-item:disabled { opacity: .55; cursor: wait; }
.chat-session-title { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; font-size: 13px; font-weight: 600; }
.chat-session-meta { color: var(--md-sys-color-on-surface-variant); font-size: 11px; }
.chat-empty-list { padding: 10px; }
.chat-refresh-button {
  border: 1px solid var(--md-sys-color-outline-variant); border-radius: 999px; padding: 7px 12px;
  background: transparent; color: var(--md-sys-color-on-surface-variant); font: inherit; font-size: 12px; cursor: pointer;
}
.chat-refresh-button:disabled { opacity: .5; cursor: wait; }
.chat-main-panel { display: flex; flex-direction: column; min-height: 0; overflow: hidden; }
.chat-heading { min-width: 0; }
.chat-heading h2 { overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
.chat-error {
  margin: 10px 16px 0; padding: 10px 12px; border-radius: var(--hermes-shape-medium);
  background: var(--md-sys-color-error-container); color: var(--md-sys-color-on-error-container); font-size: 13px;
}
.chat-message-list {
  display: flex; flex: 1; flex-direction: column; gap: 14px; min-height: 260px; overflow: auto;
  padding: 18px clamp(12px, 3vw, 28px); scroll-behavior: smooth;
}
.chat-empty-state { display: flex; flex: 1; flex-direction: column; align-items: center; justify-content: center; text-align: center; padding: 30px; }
.chat-empty-state h3 { margin: 14px 0 6px; font-size: 20px; }
.chat-empty-state p { max-width: 380px; color: var(--md-sys-color-on-surface-variant); font-size: 13px; line-height: 1.5; }
.chat-empty-mark {
  display: grid; place-items: center; width: 52px; height: 52px; border-radius: 18px;
  background: var(--md-sys-color-primary-container); color: var(--md-sys-color-on-primary-container); font-size: 25px; font-weight: 700;
}
.chat-message { max-width: min(88%, 820px); padding: 12px 14px; border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container); }
.chat-message-user { align-self: flex-end; background: var(--md-sys-color-primary-container); color: var(--md-sys-color-on-primary-container); }
.chat-message-assistant, .chat-message-tool, .chat-message-system { align-self: flex-start; }
.chat-message-streaming { outline: 1px solid var(--md-sys-color-primary); }
.chat-message-header { display: flex; align-items: center; gap: 9px; margin-bottom: 7px; }
.chat-message-role { font-size: 11px; font-weight: 700; }
.chat-message-time, .chat-message-state { color: var(--md-sys-color-on-surface-variant); font-size: 10px; }
.chat-message-failed { color: var(--md-sys-color-error); }
.chat-message-content, .chat-reasoning pre {
  margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; font-size: 13px; line-height: 1.55;
}
.chat-tool-status { display: flex; align-items: center; flex-wrap: wrap; gap: 7px; font-size: 12px; }
.chat-tool-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--md-sys-color-tertiary); }
.chat-tool-dot-done { background: var(--md-sys-color-primary); }
.chat-tool-preview { color: var(--md-sys-color-on-surface-variant); overflow-wrap: anywhere; }
.chat-tool-warning { margin: 7px 0 0; color: var(--md-sys-color-error); font-size: 12px; }
.chat-reasoning { margin-top: 9px; color: var(--md-sys-color-on-surface-variant); font-size: 12px; }
.chat-reasoning summary { cursor: pointer; }
.chat-typing-dots { color: var(--md-sys-color-primary); letter-spacing: 3px; }
.chat-spinner { width: 22px; height: 22px; border: 2px solid var(--md-sys-color-outline-variant); border-top-color: var(--md-sys-color-primary); border-radius: 50%; animation: chat-spin .8s linear infinite; }
.chat-composer { padding: 12px 16px 14px; border-top: 1px solid var(--md-sys-color-outline-variant); background: var(--md-sys-color-surface); }
.chat-file-input { display: none; }
.chat-pending-files { display: flex; flex-wrap: wrap; gap: 7px; margin: 0 0 9px; }
.chat-pending-file { display: flex; align-items: center; gap: 8px; padding: 6px 9px; border-radius: 12px; background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); font-size: 12px; }
.chat-pending-file small, .chat-message-attachments span { color: var(--md-sys-color-on-surface-variant); font-size: 10px; }
.chat-pending-file button { border: 0; background: transparent; color: inherit; cursor: pointer; font-size: 17px; }
.chat-message-attachments { margin: 8px 0 0; padding-inline-start: 18px; font-size: 11px; }
.chat-message-attachments span { display: block; }
.chat-attach-button { border: 1px solid var(--md-sys-color-outline-variant); border-radius: 999px; padding: 9px 13px; background: transparent; color: var(--md-sys-color-on-surface-variant); font: inherit; font-size: 12px; cursor: pointer; }
.chat-attach-button:disabled { opacity: .5; cursor: not-allowed; }
.chat-composer-label { display: block; margin-bottom: 7px; color: var(--md-sys-color-on-surface-variant); font-size: 12px; font-weight: 600; }
.chat-composer-input {
  display: block; width: 100%; min-height: 72px; resize: vertical; border: 1px solid var(--md-sys-color-outline-variant);
  border-radius: var(--hermes-shape-medium); padding: 11px 12px; background: var(--md-sys-color-surface-container-low);
  color: var(--md-sys-color-on-surface); font: inherit; font-size: 14px; line-height: 1.5;
}
.chat-composer-input:focus { outline: 2px solid var(--md-sys-color-primary); outline-offset: 1px; }
.chat-composer-input:disabled { opacity: .6; }
.chat-composer-footer { display: flex; align-items: center; justify-content: space-between; gap: 12px; margin-top: 9px; }
.chat-composer-actions { display: flex; align-items: center; gap: 8px; }
.chat-send-button, .chat-stop-button {
  border: 0; border-radius: 999px; padding: 9px 18px; font: inherit; font-size: 13px; font-weight: 600; cursor: pointer;
}
.chat-send-button { background: var(--md-sys-color-primary); color: var(--md-sys-color-on-primary); }
.chat-stop-button { background: var(--md-sys-color-error-container); color: var(--md-sys-color-on-error-container); }
.chat-send-button:disabled { opacity: .45; cursor: not-allowed; }
@keyframes chat-spin { to { transform: rotate(360deg); } }
@media (max-width: 820px) {
  .chat-workspace { grid-template-columns: 1fr; min-height: 0; }
  .chat-rail { max-height: 180px; }
  .chat-session-list { display: flex; gap: 6px; overflow-x: auto; overflow-y: hidden; }
  .chat-session-item { flex: 0 0 min(230px, 70vw); }
  .chat-main-panel { min-height: 540px; }
  .chat-message { max-width: 96%; }
}
@media (prefers-reduced-motion: reduce) {
  .chat-message-list { scroll-behavior: auto; }
  .chat-spinner { animation: none; }
}
</style>
