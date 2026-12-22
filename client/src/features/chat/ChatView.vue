<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { ActionStatusResponse, ModelProvider } from "@hermes-web/shared/types";
import {
  sessionMessageDisplayReasoningText,
  sessionMessageTimestampMs,
  sessionMessageVisibleText,
  type SessionInfo,
  type SessionMessage
} from "@hermes-web/shared";
import { mobileGatewayMethods } from "../../services/gateway/methods";
import type { HermesGatewaySocket } from "../../services/gateway/gatewaySocket";
import type { IncomingGatewayFrame } from "../../services/gateway/jsonRpc";
import { parseGatewayEvent, parseGatewayServerRequest, type ParsedGatewayEvent, type ParsedClarifyQuestion } from "../../services/gateway/eventParser";
import { buildLegacyClarifyBatchResponses, canonicalClarifyRespondParams, combineClarifyAnswer, legacyClarifyRespondParams, type ClarifyPromptState } from "./clarifyProtocol";
import { StreamSegmentGate } from "../../services/gateway/streamSegmentGate";
import type { HermesSessionService, StagedChatAttachment } from "../../services/sessions/sessionService";
import type { HermesModelService } from "../../services/models/modelService";
import type { HermesSystemService } from "../../services/system/systemService";
import type { HermesAudioService } from "../../services/audio/audioService";
import { appendMicLevel, normalizeMicLevel } from "./voiceMeter";
import { VOICE_HOLD_ARM_MS, classifyVoiceHoldMove, voiceHoldCancelProgress } from "./voiceHoldGesture";
import { appendSpeechDraft, getSpeechRecognitionConstructor, type SpeechRecognitionLike } from "./speechInput";
import { ReplyPauseLifecycle } from "./replyPauseLifecycle";
import { compressSessionContext, createSessionBranch, createSubmissionId, dispatchSlashCommand, interruptSession, redirectSession, steerSession, submitPrompt, submitSideQuestion, switchSessionModel, type PromptImageRef } from "./chatService";
import { fenceBusySendPlanAfterTurnChange, resolveBusySendPlan } from "./busySendPolicy";
import { hydrateChatMessageAttachments } from "../../services/sessions/messageAttachments";
import { createBrowserPendingAttachmentStore } from "./pendingAttachmentStore";
import { canOptimizeImage, prepareImageUpload } from "./imageUploadPreparation";
import { StreamingBuffer } from "./streamingBuffer";
import { ChatStreamingController } from "./chatStreamingController";
import { isCurrentSessionReclaimed, shouldApplySessionTitle, shortSessionTitle } from "./chatSessionEvents";
import { projectReasoningAvailable, stripSealedReasoning } from "./chatSealedReasoning";
import { applyToolOutputRisk } from "./toolRisk";
import { reduceChatToolEvent } from "./chatToolEvents";
import { CONTINUING_NOTICE, OPERATION_INTERRUPTED_NOTICE, isGatewayInterruptSentinel, isTitleGenerationFailure, replyFailureFromPayload, resolveReplyFailureProjectionIdentity, REPETITION_LOOP_INTERRUPTED, sanitizeReplyErrorDetails } from "./chatTerminalEvents";
import { canApplyUsageModelUpdate, clearUsageContextWindow, createInitialChatAuxiliaryState, reduceChatAuxiliaryEvent } from "./chatEventReducer";
import { matchesCancelledServerRequest, matchesPromptExpiry } from "./requestCancellation";
import { createBrowserChatLocalProjectionStore, type ChatLocalProjection } from "./chatProjectionStore";
import { classifySlashCommand, parseReasoningSlashArgs } from "./slashCommands";
import { allowsProfileLockSlashCommand } from "../../services/profiles/profileLockPolicy";
import { profileLockPolicyState } from "../../services/profiles/profileLockRuntime";
import { normalizeModelSwitchResponseValue } from "./modelSwitchState";
import { isModelPinned, loadPinnedModels, PINNED_MODELS_STORAGE_KEY, savePinnedModels, togglePinnedModel, type PinnedModel } from "./pinnedModels";
import { filterModelProviders, formatProviderUsageStatus, modelCapabilityLabels, providerUsageStatus } from "./modelPickerPresentation";
import { clearSharedComposerDraft, readSharedComposerDraft, writeSharedComposerDraft } from "./sharedDraftStore";
import { DaybreakPreferenceController, isDaybreakListed } from "./daybreakPreference";
import { shouldAcceptPromptSuggestion, shouldShowPromptSuggestion } from "./promptSuggestion";
import {
  ChatSendStore,
  createBrowserChatSendStore,
  pendingSendIdsConfirmedByRowIds,
  pendingSendIdsConfirmedBySubmissionIds,
  refusalReasonOf,
  type BusySendMode,
  type PendingSend,
  type PendingSendAttachment
} from "./pendingSendStore";

const props = defineProps<{
  service: HermesSessionService;
  gateway: HermesGatewaySocket;
  scope: string;
  modelService?: HermesModelService;
  systemService?: HermesSystemService;
  audioService?: HermesAudioService;
  sharedDraft?: string | null;
  sharedFiles?: readonly File[] | null;
  startNewChat?: boolean;
}>();

const emit = defineEmits<{
  (event: "shared-draft-consumed"): void;
  (event: "shared-files-consumed", files: readonly File[]): void;
  (event: "new-chat-shortcut-consumed"): void;
}>();

const DESKTOP_SESSION_SOURCE = "desktop";
const sessions = ref<SessionInfo[]>([]);
const selectedSessionId = ref("");
const currentSessionTitle = ref<string | null>(null);
const runtimeSessionId = ref("");
const transcript = ref<SessionMessage[]>([]);
const transcriptLoading = ref(false);
const transcriptSyncReady = ref(false);
const sessionsLoading = ref(false);
const resuming = ref(false);
const sending = ref(false);
const serverRunning = ref(false);
const replyPaused = ref(false);
const replyPauseLifecycle = new ReplyPauseLifecycle(
  paused => { replyPaused.value = paused; },
  () => {
    settleContinuingNotice(true);
    notice.value = "The gateway did not resume the paused turn before the 120-second limit; queued sends may proceed.";
    void refreshTranscript(false).finally(() => { void drainPendingQueue(); });
  }
);
const stopRequested = ref(false);
const acceptedTurnPending = ref(false);
let turnStartEpoch = 0;
let acceptedTurnStartTarget: number | null = null;
const BUSY_SEND_MODE_STORAGE_KEY = "hermes-web:busy-send-mode";
const BUSY_SEND_MODES = new Set<BusySendMode>(["CORRECT", "QUEUE", "GUIDE", "INTERRUPT"]);
function loadBusySendMode(): BusySendMode {
  try {
    const stored = typeof localStorage === "undefined" ? null : localStorage.getItem(BUSY_SEND_MODE_STORAGE_KEY);
    return stored && BUSY_SEND_MODES.has(stored as BusySendMode) ? stored as BusySendMode : "CORRECT";
  } catch {
    return "CORRECT";
  }
}
const busySendMode = ref<BusySendMode>(loadBusySendMode());
let activeTurnEpoch = 0;
let activeMainTurnId: string | null = null;
let lastCompletedMainTurnId: string | null = null;
// Mirrors Android ChatViewModel's modelGeneration / activeTurnModelGeneration fence.
let modelGeneration = 0;
let activeTurnModelGeneration = 0;
let lastPendingSendCreatedAt = 0;
function nextPendingSendCreatedAt(): number {
  const persistedMaximum = sendStore.all().reduce((maximum, row) => Math.max(maximum, row.createdAt), 0);
  lastPendingSendCreatedAt = Math.max(Date.now(), lastPendingSendCreatedAt + 1, persistedMaximum + 1);
  return lastPendingSendCreatedAt;
}
watch(busySendMode, mode => {
  try { localStorage.setItem(BUSY_SEND_MODE_STORAGE_KEY, mode); }
  catch { /* The preference remains available for this mounted chat. */ }
});
const outboxReady = ref(false);
const pendingSends = ref<PendingSend[]>([]);
const sharedDraftStorage = (() => {
  try {
    return typeof sessionStorage === "undefined" ? null : sessionStorage;
  } catch {
    return null;
  }
})();
const restoredSharedDraft = ref(readSharedComposerDraft(sharedDraftStorage));
const draft = ref(restoredSharedDraft.value ?? "");
const promptSuggestion = ref<string | null>(null);
const visiblePromptSuggestion = computed(() => shouldShowPromptSuggestion({
  text: promptSuggestion.value,
  draft: draft.value,
  isAgentTyping: serverRunning.value,
  isRecordingVoice: voiceRecording.value,
  isTranscribingVoiceNote: voiceTranscribing.value,
  isDictating: dictating.value,
  isConnected: props.gateway.status === "ready",
  isSessionReady: !!runtimeSessionId.value && transcriptSyncReady.value
}));
function dismissPromptSuggestion(): void {
  promptSuggestion.value = null;
}
function acceptPromptSuggestion(): void {
  const suggestion = visiblePromptSuggestion.value ? promptSuggestion.value?.trim() : null;
  if (!suggestion) return;
  draft.value = suggestion;
  dismissPromptSuggestion();
  document.getElementById("chat-prompt")?.focus();
}
watch(draft, value => {
  if (value.trim()) dismissPromptSuggestion();
  const pendingShare = restoredSharedDraft.value;
  if (!pendingShare) return;
  if (!value.includes(pendingShare)) {
    clearSharedComposerDraft(sharedDraftStorage);
    restoredSharedDraft.value = null;
  }
});
watch(runtimeSessionId, () => {
  dismissPromptSuggestion();
  activeMainTurnId = null;
  lastCompletedMainTurnId = null;
});

watch(() => props.sharedDraft, value => {
  if (!value) return;
  const pendingShare = restoredSharedDraft.value;
  if (pendingShare === value) {
    emit("shared-draft-consumed");
    return;
  }
  const nextDraft = draft.value.trim() ? `${draft.value}\n\n${value}` : value;
  draft.value = nextDraft;
  const nextPendingShare = pendingShare ? `${pendingShare}\n\n${value}` : value;
  if (writeSharedComposerDraft(sharedDraftStorage, nextPendingShare)) {
    restoredSharedDraft.value = nextPendingShare;
  }
  emit("shared-draft-consumed");
}, { immediate: true });
const pendingAttachments = ref<File[]>([]);
watch(() => props.sharedFiles, files => {
  if (!files?.length) return;
  const existing = new Set(pendingAttachments.value.map(file => `${file.name}: ${file.size}: ${file.lastModified}`));
  const additions = files.filter(file => !existing.has(`${file.name}: ${file.size}: ${file.lastModified}`));
  if (additions.length) pendingAttachments.value = [...pendingAttachments.value, ...additions];
}, { immediate: true });
const pendingAttachmentSendOriginal = ref<Map<File, boolean>>(new Map());
const fileInput = ref<HTMLInputElement | null>(null);
const modelPickerOpen = ref(false);
const modelPickerLoading = ref(false);
const modelPickerBusy = ref(false);
const modelPickerError = ref("");
const modelPickerProviders = ref<ModelProvider[]>([]);
const modelPickerProvider = ref("");
const expandedModelProvider = ref<string | null>(null);
const modelPickerQuery = ref("");
const modelPickerCurrent = ref<string | null>(null);
function pinnedModelStorage(): Pick<Storage, "getItem" | "setItem"> | null {
  try {
    return typeof localStorage === "undefined" ? null : localStorage;
  } catch {
    return null;
  }
}
// Android stores pinned models in the single app-wide ServerStoreState, not per profile/server.
const pinnedModels = ref<PinnedModel[]>(loadPinnedModels(pinnedModelStorage(), PINNED_MODELS_STORAGE_KEY));
const pendingExpensiveModel = ref<{ spec: string; message: string } | null>(null);
const updateConfirmOpen = ref(false);
const updateBusy = ref(false);
const updateActionName = ref<string | null>(null);
const updateActionLog = ref<ActionStatusResponse | null>(null);
const updateActionError = ref("");
const compressing = ref(false);
const compressionStatus = ref("");
let compressRequestGeneration = 0;
let updateGeneration = 0;
let chatDisposed = false;
const btwOpen = ref(false);
const btwQuestion = ref("");
const btwAnswer = ref("");
const btwTaskId = ref<string | null>(null);
const btwLoading = ref(false);
const btwError = ref("");
const auxiliary = ref(createInitialChatAuxiliaryState());
const messageReactions = ref<Record<number, Array<{ emoji: string; author: string }>>>({});
type ApprovalPrompt = { key: string; sessionId: string | null; requestId: string | null; serverRequestId: string | null; command: string | null; description: string | null; choices: string[]; kind: string; path: string | null; access: string | null; host: string | null; label: string | null; risk: string | null };
let nextApprovalPromptKey = 0;
const approvalPrompts = ref<ApprovalPrompt[]>([]);
const approvalBusyKey = ref<string | null>(null);
const clarifyPrompt = ref<ClarifyPromptState | null>(null);
const clarifyAnswers = ref<Record<string, { selected: string[]; custom: string }>>({});
const clarifyBusy = ref(false);
const clarifyError = ref("");
const settledClarifyIds = new Set<string>();
const submittingClarifyIds = new Set<string>();
const inFlightClarifyBatches = new Set<string>();
let clarifyRequestGeneration = 0;
const activeClarifyQuestions = computed<ParsedClarifyQuestion[]>(() => {
  const prompt = clarifyPrompt.value;
  if (!prompt) return [];
  if (prompt.questions.length > 0) return prompt.questions;
  return [{
    qid: prompt.questionId || "q0",
    question: prompt.question,
    choices: prompt.choices,
    multiSelect: prompt.multiSelect
  }];
});
const canSubmitClarify = computed(() => activeClarifyQuestions.value.some(question => {
  if (clarifyPrompt.value?.lockedAnswers[question.qid] !== undefined) return false;
  const answer = clarifyAnswers.value[question.qid];
  return Boolean(answer?.selected.length || answer?.custom.trim());
}));
const approvalDenyReason = ref("");
const approvalAlwaysConfirmKey = ref<string | null>(null);
type VaultPrompt = { requestId: string | null; sessionId: string | null; serverRequestId: string | null; backend?: string | null; displayName?: string | null; origin?: string | null; site?: string | null; hint?: string | null; envVar?: string | null; prompt?: string | null };
const vaultUnlockPrompt = ref<VaultPrompt | null>(null);
const vaultSaveLoginPrompt = ref<VaultPrompt | null>(null);
const vaultCodePrompt = ref<VaultPrompt | null>(null);
const sudoPrompt = ref<VaultPrompt | null>(null);
const secretPrompt = ref<VaultPrompt | null>(null);
const sudoPassword = ref("");
const secretValue = ref("");
const credentialPromptBusy = ref(false);
const vaultUnlockPassword = ref("");
const vaultSaveIdentifier = ref("");
const vaultSavePassword = ref("");
const vaultCodeValue = ref("");
const vaultPromptBusy = ref(false);
const voiceRecording = ref(false);
const voiceTranscribing = ref(false);
const voiceElapsedSeconds = ref(0);
const voiceLevels = ref<number[]>(Array(14).fill(0));
const voiceHoldLocked = ref(false);
const voiceHoldHint = ref("");
const voiceHoldProgress = ref(1);
const voiceError = ref("");
const voiceNotice = ref("");
const dictating = ref(false);
const dictationError = ref("");
let speechRecognition: SpeechRecognitionLike | null = null;
let discardDictation = false;
let dictationText = "";
let voiceRecorder: MediaRecorder | null = null;
let voiceStream: MediaStream | null = null;
let voiceChunks: BlobPart[] = [];
let voiceStartedAt = 0;
let voiceMaxDurationTimer: ReturnType<typeof setTimeout> | null = null;
let voiceElapsedTimer: ReturnType<typeof setInterval> | null = null;
let voiceMeterTimer: ReturnType<typeof setInterval> | null = null;
let voiceAudioContext: AudioContext | null = null;
let voiceAnalyser: AnalyserNode | null = null;
let voiceHoldPointerId: number | null = null;
let voiceHoldStartX = 0;
let voiceHoldStartY = 0;
let voiceHoldArmTimer: ReturnType<typeof setTimeout> | null = null;
let voiceHoldArmed = false;
let voiceHoldStartPending = false;
let voiceHoldReleasePending = false;
let voiceHoldCancelPending = false;
let discardVoiceRecording = false;
let btwRequestGeneration = 0;
let modelPickerRequestGeneration = 0;
const error = ref("");
const daybreakEnabled = ref(false);
const daybreakPending = ref(false);
const daybreakController = new DaybreakPreferenceController(
  (method, params) => props.gateway.sendRpc(method, params),
  () => props.scope,
  snapshot => {
    daybreakEnabled.value = snapshot.enabled;
    daybreakPending.value = snapshot.pending;
    if (snapshot.error) error.value = snapshot.error;
  }
);
const notice = ref("");
const replyFailure = ref<{ id: string; details: string } | null>(null);
const replyFailureProjection = ref<{ messageId: string | null; failureId: string; completionId: string | null } | null>(null);
const gatewayCompressing = ref(false);
const gatewayCompressionStatus = ref("");
const streamingText = ref("");
const reasoningText = ref("");
const sealedReasoning = ref<string[]>([]);
const thinkingText = ref("");
const liveRows = ref<Array<{
  id: string;
  role: "assistant" | "tool" | "system";
  content: string;
  reasoning?: string;
  toolName?: string;
  toolId?: string;
  status?: string;
  risk?: string;
  findings?: string[];
  redacted?: boolean;
  progressPreview?: string;
  pluginCard?: { pluginId: string; cardId: string; directiveName: string | null; directiveAttrs: Record<string, string> };
  pluginCardSummary?: string;
  createdAt?: number;
}>>([]);
const streamGate = new StreamSegmentGate();
const tokenBuffer = new StreamingBuffer(33, (content) => { streamingText.value = content; });
const thinkingBuffer = new StreamingBuffer(33, (content) => { thinkingText.value = content; });
const reasoningBuffer = new StreamingBuffer(33, (content) => { reasoningText.value = content; });
const streamingController = new ChatStreamingController(
  tokenBuffer,
  thinkingBuffer,
  reasoningBuffer,
  () => {
    reasoningText.value = "";
    sealedReasoning.value = [];
  }
);
let liveRowCounter = 0;
let currentTurnLiveRowStart = 0;
const currentTurnNoticeTexts = new Set<string>();
let transcriptRequestGeneration = 0;
let resumeRequestGeneration = 0;
let activeResumeRequestGeneration: number | null = null;
let projectionLoadGeneration = 0;
let sendStore: ChatSendStore = createBrowserChatSendStore();
const attachmentStore = createBrowserPendingAttachmentStore();
const localProjectionStore = createBrowserChatLocalProjectionStore();
const outboxDurable = typeof indexedDB !== "undefined";
let outboxInitPromise: Promise<boolean> | null = null;
let previousGatewayEventHandler: ((event: ParsedGatewayEvent) => void) | undefined;
let previousGatewayFrameHandler: ((frame: IncomingGatewayFrame) => void) | undefined;

watch(
  () => [props.gateway, selectedSessionId.value, runtimeSessionId.value, resuming.value] as const,
  ([gateway, storedSessionId, runtimeId, isResuming]) => {
    if (storedSessionId && runtimeId && !isResuming) {
      gateway.registerSessionAlias(storedSessionId, runtimeId);
    }
  }
);

watch(() => selectedSessionId.value, () => {
  resumeRequestGeneration += 1;
  if (activeResumeRequestGeneration !== null) {
    activeResumeRequestGeneration = null;
    resuming.value = false;
  }
  currentSessionTitle.value = null;
});

watch(() => props.scope, () => {
  daybreakController.reset();
});

watch(() => runtimeSessionId.value, () => {
  activeTurnModelGeneration = modelGeneration;
  activeTurnEpoch += 1;
  turnStartEpoch += 1;
  acceptedTurnStartTarget = null;
  acceptedTurnPending.value = false;
  serverRunning.value = false;
  replyPauseLifecycle.reset();
  stopRequested.value = false;
  transcriptSyncReady.value = false;
  projectionLoadGeneration += 1;
  auxiliary.value = createInitialChatAuxiliaryState();
  messageReactions.value = {};
  clarifyRequestGeneration += 1;
  clarifyPrompt.value = null;
  clearCredentialPrompts();
  clarifyAnswers.value = {};
  clarifyBusy.value = false;
  clarifyError.value = "";
  settledClarifyIds.clear();
  submittingClarifyIds.clear();
  inFlightClarifyBatches.clear();
  sealedReasoning.value = [];
  replyFailure.value = null;
  replyFailureProjection.value = null;
  gatewayCompressing.value = false;
  gatewayCompressionStatus.value = "";
  currentTurnNoticeTexts.clear();
  currentTurnLiveRowStart = 0;
  liveRows.value = [];
  const runtimeId = runtimeSessionId.value;
  const sessionId = runtimeId ? selectedSessionId.value || runtimeId : "";
  if (sessionId) void restoreLocalProjections(sessionId);
});

const gatewayEventListener = (event: ParsedGatewayEvent) => {
  previousGatewayEventHandler?.(event);
  handleGatewayEvent(event);
};

const gatewayFrameListener = (frame: IncomingGatewayFrame) => {
  previousGatewayFrameHandler?.(frame);
  if (frame.kind !== "server-request") return;
  // Some legacy-compatible gateway requests omit session_id; mirror Android's
  // current-runtime fallback so the active chat can still answer the request.
  const sessionId = typeof frame.params.session_id === "string" && frame.params.session_id.trim()
    ? frame.params.session_id
    : runtimeSessionId.value;
  const event = parseGatewayServerRequest(frame.id, frame.method, {
    ...frame.params,
    session_id: sessionId
  });
  if (event) handleGatewayEvent(event);
};

const selectedSession = computed(() => {
  const session = sessions.value.find((item) => item.id === selectedSessionId.value) ?? null;
  if (session && currentSessionTitle.value) return { ...session, title: currentSessionTitle.value };
  if (!session && selectedSessionId.value && currentSessionTitle.value) {
    return { id: selectedSessionId.value, title: currentSessionTitle.value } as SessionInfo;
  }
  return session;
});
const renderedTranscript = computed(() => transcript.value.map((original, index) => {
  const originalText = sessionMessageVisibleText(original);
  const source = original.role === "assistant" && isGatewayInterruptSentinel(originalText)
    ? { ...original, role: "system", reasoning: "", reasoning_text: "", display_reasoning: "" }
    : original;
  const hydrated = hydrateChatMessageAttachments(
    source.role,
    sessionMessageVisibleText(source),
    (path, mimeType) => props.service.buildChatAttachmentUrl(path, mimeType)
  );
  return {
    key: source.id ?? `${source.role ?? "message"}-${index}`,
    source,
    reactions: typeof source.id === "number" ? messageReactions.value[source.id] ?? [] : [],
    ...hydrated
  };
}));
const renderedLiveRows = computed(() => liveRows.value
  .filter(source => {
    if (source.createdAt === undefined) return true;
    const isSentinel = source.role === "system" && isGatewayInterruptSentinel(source.content);
    const isPartial = source.role === "assistant" && (source.status === "Interrupted partial" || source.status === "Failed partial");
    if (!isSentinel && !isPartial) return true;
    return !transcript.value.some(message => {
      const messageText = sessionMessageVisibleText(message);
      const roleMatches = isSentinel
        ? (message.role === "system" || message.role === "assistant") && isGatewayInterruptSentinel(messageText)
        : message.role === "assistant" && messageText === source.content;
      if (!roleMatches || messageText.trim() !== source.content.trim()) return false;
      const messageTime = sessionMessageTimestampMs(message);
      if (messageTime === null || Math.abs(messageTime - source.createdAt!) > 120_000) return false;
      const laterUserExists = transcript.value.some(candidate => {
        if (candidate.role !== "user") return false;
        const candidateTime = sessionMessageTimestampMs(candidate);
        return candidateTime !== null && candidateTime > messageTime && candidateTime <= source.createdAt!;
      });
      return !laterUserExists;
    });
  })
  .map(source => ({
    source,
    ...hydrateChatMessageAttachments(
      source.role,
      source.content,
      (path, mimeType) => props.service.buildChatAttachmentUrl(path, mimeType)
    )
  })));
const filteredProvidersWithModels = computed(() => filterModelProviders(modelPickerProviders.value, modelPickerQuery.value)
  .map(({ provider, models }) => {
    const usage = providerUsageStatus(provider);
    return { provider, models, usage, usageLabel: formatProviderUsageStatus(usage) };
  }));
function toggleModelProvider(providerSlug: string): void {
  expandedModelProvider.value = expandedModelProvider.value === providerSlug ? null : providerSlug;
  modelPickerProvider.value = providerSlug;
}
function modelCapabilitySummary(providerSlug: string, modelName: string): string {
  const provider = modelPickerProviders.value.find(item => item.slug === providerSlug);
  return modelCapabilityLabels(provider?.capabilities?.[modelName]).join(" · ");
}

function modelSupportsDaybreak(providerSlug: string, modelName: string): boolean {
  return modelPickerProviders.value.find(item => item.slug === providerSlug)?.capabilities?.[modelName]?.daybreak === true;
}

function setDaybreakFromInput(event: Event): void {
  const target = event.target;
  if (!(target instanceof HTMLInputElement)) return;
  void daybreakController.set(target.checked, isDaybreakListed(modelPickerProviders.value));
}
const filteredPinnedModels = computed(() => {
  const query = modelPickerQuery.value.trim().toLowerCase();
  return pinnedModels.value.filter(pin => {
    const providerName = modelPickerProviders.value.find(provider => provider.slug === pin.providerSlug)?.name ?? pin.providerSlug;
    return !query || pin.modelName.toLowerCase().includes(query) ||
      pin.providerSlug.toLowerCase().includes(query) || providerName.toLowerCase().includes(query);
  });
});
const hasUncertainReceipt = computed(() =>
  pendingSends.value.some((receipt) => receipt.state === "UNKNOWN" && !receipt.userOrderingReleased)
);
const hasPendingSubmission = computed(() =>
  pendingSends.value.some((receipt) => receipt.state === "SENDING")
);
const canSend = computed(() =>
  Boolean(runtimeSessionId.value) &&
  props.gateway.status === "ready" &&
  outboxReady.value &&
  !hasUncertainReceipt.value &&
  !sending.value &&
  !resuming.value &&
  !stopRequested.value &&
  (draft.value.trim().length > 0 || pendingAttachments.value.length > 0)
);
const canQueue = computed(() =>
  Boolean(runtimeSessionId.value) &&
  props.gateway.status === "ready" &&
  outboxReady.value &&
  !hasUncertainReceipt.value &&
  !sending.value &&
  !resuming.value &&
  !stopRequested.value &&
  (serverRunning.value || replyPaused.value || hasPendingSubmission.value || acceptedTurnPending.value) &&
  (draft.value.trim().length > 0 || pendingAttachments.value.length > 0)
);
const canSubmitSlashCommand = computed(() =>
  draft.value.trim().startsWith("/") &&
  props.gateway.status === "ready" &&
  !sending.value &&
  !resuming.value
);

function refreshPendingSends(): void {
  if (!outboxReady.value) return;
  pendingSends.value = sendStore.all().filter((row) =>
    row.scope === props.scope &&
    (!selectedSessionId.value || row.sessionId === selectedSessionId.value)
  );
}

/** Acknowledge uncertainty without claiming delivery or deleting the receipt. */
async function acknowledgePendingSend(id: string): Promise<void> {
  const snapshot = sendStore.all().find((row) => row.id === id);
  if (
    !snapshot ||
    snapshot.state !== "UNKNOWN" ||
    snapshot.userOrderingReleased ||
    snapshot.scope !== props.scope ||
    snapshot.sessionId !== selectedSessionId.value ||
    !runtimeSessionId.value ||
    props.gateway.status !== "ready" ||
    serverRunning.value ||
    sending.value ||
    hasPendingSubmission.value
  ) return;

  if (!window.confirm(
    "Delivery could not be confirmed. Continuing does not prove the message was delivered and may allow a later prompt to be sent. Continue?"
  )) return;

  try {
    await sendStore.update(id, (row) => ({ ...row, userOrderingReleased: true }));
    refreshPendingSends();
    notice.value = "Uncertain delivery acknowledged. The receipt remains until an exact server match or manual removal.";
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not persist the acknowledgement.";
  }
}

/** Remove only the exact acknowledged UNKNOWN receipt; never delete a transcript row. */
async function removeAcknowledgedPendingSend(snapshot: PendingSend): Promise<void> {
  if (
    snapshot.state !== "UNKNOWN" ||
    !snapshot.userOrderingReleased ||
    snapshot.scope !== props.scope ||
    snapshot.sessionId !== selectedSessionId.value
  ) return;

  if (!window.confirm(
    "Remove this local delivery receipt? This does not delete any message on the Hermes server and does not confirm whether it was delivered."
  )) return;

  let removed = false;
  try {
    removed = await sendStore.dismissReleasedUnknown(snapshot);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not remove the local receipt.";
    return;
  }
  refreshPendingSends();
  if (!removed) {
    error.value = "The receipt changed before it could be removed. Refresh the transcript and try again.";
    return;
  }
  try {
    await attachmentStore.remove(snapshot.id);
  } catch (cause) {
    error.value = cause instanceof Error ? `Receipt removed, but attachment cleanup failed: ${cause.message}` : "Receipt removed, but attachment cleanup failed.";
    return;
  }
  notice.value = "Local receipt removed. Server-side conversation history was not changed.";
}

/** Discard only known-unsent/non-uncertain local receipts. */
async function discardPendingSend(id: string): Promise<void> {
  const snapshot = sendStore.all().find((row) => row.id === id);
  if (
    !snapshot ||
    snapshot.state === "SENDING" ||
    snapshot.state === "UNKNOWN" ||
    snapshot.scope !== props.scope ||
    snapshot.sessionId !== selectedSessionId.value
  ) return;

  if (!window.confirm("Discard this pending local send receipt?")) return;
  try {
    await sendStore.remove(id);
    await attachmentStore.remove(id);
    refreshPendingSends();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not discard the local receipt.";
  }
}

/**
 * Restore bytes from a known-rejected receipt into the composer.
 * Unknown/accepted sends are intentionally excluded because retrying may duplicate work.
 */
async function restoreRejectedAttachments(id: string): Promise<void> {
  const snapshot = sendStore.all().find((row) => row.id === id);
  if (
    !snapshot ||
    snapshot.state !== "REJECTED" ||
    snapshot.requiresAttachmentRecovery ||
    snapshot.attachments.length === 0 ||
    snapshot.scope !== props.scope ||
    snapshot.sessionId !== selectedSessionId.value
  ) return;

  try {
    const restored = await attachmentStore.restore(id, snapshot.attachments);
    if (!restored) {
      error.value = "The original attachment bytes are missing or do not match this receipt. Reattach the files manually.";
      return;
    }
    if (draft.value.trim() && !window.confirm("Replace the current draft with the rejected receipt's original text?")) {
      return;
    }
    draft.value = snapshot.text;
    const existing = new Set(pendingAttachments.value.map((file) => `${file.name}:${file.size}:${file.lastModified}`));
    const additions = restored.filter((file) => !existing.has(`${file.name}:${file.size}:${file.lastModified}`));
    const choices = new Map(pendingAttachmentSendOriginal.value);
    restored.forEach((file, index) => choices.set(file, snapshot.attachments[index]?.sendOriginal === true));
    pendingAttachmentSendOriginal.value = choices;
    pendingAttachments.value = [...pendingAttachments.value, ...additions];
    notice.value = `Restored ${additions.length} attachment(s) from local storage. Review the composer before sending a new prompt.`;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not restore the original attachment bytes.";
  }
}

/**
 * Explicitly retry one persisted receipt while the runtime session is idle.
 * Attachment bytes must be present and match the receipt; UNKNOWN/ACCEPTED retries require
 * duplicate-risk confirmation. No receipt is retried automatically.
 */
async function sendQueuedNow(id: string): Promise<void> {
  if (
    !outboxReady.value ||
    !runtimeSessionId.value ||
    !selectedSessionId.value ||
    props.gateway.status !== "ready" ||
    serverRunning.value ||
    sending.value ||
    hasPendingSubmission.value
  ) return;

  const snapshot = sendStore.all().find((row) => row.id === id);
  const retryableStates = new Set<PendingSend["state"]>([
    "QUEUED", "PARKED", "REJECTED", "UNKNOWN", "ACCEPTED"
  ]);
  if (
    !snapshot ||
    !retryableStates.has(snapshot.state) ||
    snapshot.scope !== props.scope ||
    snapshot.sessionId !== selectedSessionId.value ||
    snapshot.requiresAttachmentRecovery
  ) return;
  if (snapshot.attachments.length > 0) {
    try {
      const available = await attachmentStore.restore(id, snapshot.attachments);
      if (!available) {
        error.value = "The original attachment bytes are missing or do not match this receipt. Reattach the files manually.";
        return;
      }
    } catch (cause) {
      error.value = cause instanceof Error ? cause.message : "Could not recover the queued attachment bytes.";
      return;
    }
  }
  if (!snapshot.text.trim() && snapshot.attachments.length === 0) {
    error.value = "This receipt has no text or recoverable attachment payload.";
    return;
  }

  if (
    (snapshot.state === "UNKNOWN" || snapshot.state === "ACCEPTED") &&
    !window.confirm(
      "This prompt may already have reached Hermes. Sending it again can duplicate work. Continue with an explicit retry?"
    )
  ) return;

  try {
    await sendStore.promote(id);
    refreshPendingSends();
    await drainPendingQueue();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not prepare the pending send for retry.";
  }
}

/** One-at-a-time, user-initiated dispatch of the head QUEUED receipt, including stored files. */
async function drainPendingQueue(): Promise<void> {
  if (
    !runtimeSessionId.value ||
    !selectedSessionId.value ||
    props.gateway.status !== "ready" ||
    serverRunning.value ||
    replyPaused.value ||
    acceptedTurnPending.value ||
    !transcriptSyncReady.value ||
    transcriptLoading.value ||
    hasUncertainReceipt.value ||
    sending.value
  ) return;

  const storedSessionId = selectedSessionId.value;
  const runtimeId = runtimeSessionId.value;
  const sessionAuthority = props.gateway.capabilities.sessionAuthority;
  sending.value = true;
  error.value = "";
  notice.value = "";

  try {
    while (
      selectedSessionId.value === storedSessionId &&
      runtimeSessionId.value === runtimeId &&
      props.gateway.status === "ready" &&
      !serverRunning.value &&
      !replyPaused.value &&
      !acceptedTurnPending.value &&
      transcriptSyncReady.value &&
      !transcriptLoading.value &&
      !hasUncertainReceipt.value &&
      props.gateway.capabilities.sessionAuthority === sessionAuthority
    ) {
      const rows = sendStore.all()
        .filter(row => row.scope === props.scope && row.sessionId === storedSessionId)
        .sort((left, right) => left.createdAt - right.createdAt);
      if (rows.some(row => row.state === "SENDING")) break;
      const next = rows.find(row => row.state === "QUEUED");
      if (!next) break;

      let files: File[] = [];
      if (next.attachments.length > 0) {
        if (next.requiresAttachmentRecovery) {
          error.value = "This queued receipt needs its original files reattached; it was not sent.";
          break;
        }
        try {
          const restored = await attachmentStore.restore(next.id, next.attachments);
          if (!restored) {
            error.value = "The queued attachment bytes are missing or do not match the receipt; nothing was sent.";
            break;
          }
          files = restored;
        } catch (cause) {
          error.value = cause instanceof Error ? cause.message : "Could not recover the queued attachment bytes.";
          break;
        }
      }
      if (!next.text.trim() && files.length === 0) {
        error.value = "A queued receipt has no text or recoverable attachment payload; it was not sent.";
        break;
      }

      let promptStarted = false;
      const cleanupPaths = new Set<string>();
      const retainedCleanupPaths = new Set<string>();
      try {
        await sendStore.update(next.id, row => ({
          ...row,
          state: "SENDING",
          mode: "QUEUE",
          attempts: row.attempts + 1,
          userOrderingReleased: false
        }));
        refreshPendingSends();

        const { fileRefs, imageRefs } = await prepareChatAttachments(
          files,
          runtimeId,
          sessionAuthority,
          cleanupPaths,
          retainedCleanupPaths,
          next.attachments.map(attachment => attachment.sendOriginal === true),
          () => undefined
        );
        if (
          selectedSessionId.value !== storedSessionId ||
          runtimeSessionId.value !== runtimeId ||
          props.gateway.status !== "ready" ||
          props.gateway.capabilities.sessionAuthority !== sessionAuthority
        ) {
          throw new Error("The active session or gateway route changed while queued attachments were prepared. The prompt was not submitted.");
        }

        const fullText = fileRefs.length
          ? fileRefs.join("\n") + (next.text.trim() ? `\n\n${next.text}` : "")
          : next.text;
        const turnStartEpochBeforeSend = turnStartEpoch;
        let result: { status?: string; user_row_id?: number };

        // Local FIFO entries are dispatched only after the previous turn is terminal.
        // Android drains these through prompt.submit with queued=true; correction RPCs
        // are reserved for sends made while a turn is actively streaming.
        promptStarted = true;
        result = await submitPrompt(props.gateway, {
          sessionId: runtimeId,
          text: fullText,
          queued: true,
          submissionId: sessionAuthority ? next.id : undefined,
          attachments: sessionAuthority && imageRefs.length > 0 ? imageRefs : undefined,
          allowEmptyText: files.length > 0
        });

        const accepted = new Set(["streaming", "queued", "redirected", "steered"]);
        const state: PendingSend["state"] = result.status && accepted.has(result.status)
          ? "ACCEPTED"
          : result.status === "rejected" ? "REJECTED" : "UNKNOWN";
        const userRowId = typeof result.user_row_id === "number" &&
          Number.isSafeInteger(result.user_row_id) && result.user_row_id > 0
          ? result.user_row_id
          : null;

        await sendStore.update(next.id, row => ({
          ...row,
          state,
          userRowId,
          requiresExactReconciliation: state !== "REJECTED",
          requiresAttachmentRecovery: false,
          refusalReason: null
        }));
        refreshPendingSends();

        if (state === "ACCEPTED") {
          const targetTurnStart = turnStartEpochBeforeSend + 1;
          if (
            turnStartEpoch < targetTurnStart &&
            (result.status === "queued" || !serverRunning.value)
          ) {
            acceptedTurnStartTarget = Math.max(acceptedTurnStartTarget ?? 0, targetTurnStart);
            acceptedTurnPending.value = true;
          }
          notice.value = "Hermes accepted the queued prompt. Waiting for the next turn and exact transcript reconciliation.";
          await Promise.all([refreshTranscript(), loadSessions()]);
          continue;
        }
        if (state === "REJECTED") {
          notice.value = "Hermes rejected the queued prompt. Its original files remain available for recovery.";
        } else {
          notice.value = "The queued prompt result is uncertain. No automatic retry will happen.";
        }
        break;
      } catch (cause) {
        try {
          await sendStore.update(next.id, row => ({
            ...row,
            state: promptStarted ? "UNKNOWN" : "REJECTED",
            requiresExactReconciliation: promptStarted,
            requiresAttachmentRecovery: false,
            refusalReason: typeof cause === "object" && cause !== null
              ? refusalReasonOf(cause as { data?: unknown })
              : null
          }));
          refreshPendingSends();
        } catch {
          error.value = promptStarted
            ? "The queued prompt may have reached Hermes, but its local receipt could not be updated. Do not assume it was not sent."
            : "The queued prompt was not submitted, but its local recovery receipt could not be updated.";
        }
        if (!error.value) error.value = cause instanceof Error ? cause.message : "The queued prompt failed; delivery may be uncertain.";
        break;
      } finally {
        for (const path of cleanupPaths) {
          if (retainedCleanupPaths.has(path)) continue;
          try {
            await props.service.deleteStagedChatAttachment(path);
          } catch {
            // Best-effort cleanup; never delete a staged path the gateway references.
          }
        }
      }
    }
  } finally {
    sending.value = false;
    refreshPendingSends();
  }
}

async function initializeOutbox(): Promise<boolean> {
  if (outboxReady.value) return true;
  if (outboxInitPromise) return outboxInitPromise;

  outboxInitPromise = (async () => {
    try {
      await sendStore.initialize();
      try {
        await attachmentStore.prune(new Set(sendStore.all().map((row) => row.id)));
      } catch {
        notice.value = "Some stale local attachment data could not be cleaned up. New attachment sends will still require a successful IndexedDB write.";
      }
      outboxReady.value = true;
      refreshPendingSends();
      if (!outboxDurable) {
        notice.value = "IndexedDB is unavailable; pending sends are kept only for this tab and file attachments are disabled because their bytes cannot be recovered after reload.";
      }
      if (selectedSessionId.value && transcript.value.length) {
        try {
          await reconcilePendingSends(transcript.value, selectedSessionId.value);
        } catch (cause) {
          error.value = cause instanceof Error
            ? `Could not reconcile existing send receipts: ${cause.message}`
            : "Could not reconcile existing send receipts.";
        }
      }
      return true;
    } catch (cause) {
      error.value = cause instanceof Error
        ? `Could not initialize the local send outbox: ${cause.message}`
        : "Could not initialize the local send outbox.";
      return false;
    }
  })();

  return outboxInitPromise;
}

function submissionIdFromMessage(message: SessionMessage): string | null {
  const metadata = message.display_metadata;
  if (typeof metadata !== "object" || metadata === null || Array.isArray(metadata)) return null;
  const value = (metadata as Record<string, unknown>).submission_id;
  return typeof value === "string" && value.length > 0 ? value : null;
}

async function reconcilePendingSends(messages: readonly SessionMessage[], sessionId: string): Promise<void> {
  if (!outboxReady.value) return;
  const userMessages = messages.filter((message) => message.role?.toLowerCase() === "user");
  const rowIds = new Set(userMessages.flatMap((message) =>
    typeof message.id === "number" && Number.isSafeInteger(message.id) && message.id > 0
      ? [message.id]
      : []
  ));
  const submissionIds = new Set(userMessages.flatMap((message) => {
    const submissionId = submissionIdFromMessage(message);
    return submissionId ? [submissionId] : [];
  }));
  const scoped = sendStore.all().filter((row) =>
    row.scope === props.scope && row.sessionId === sessionId
  );
  const confirmed = new Set([
    ...pendingSendIdsConfirmedByRowIds(rowIds, scoped),
    ...pendingSendIdsConfirmedBySubmissionIds(submissionIds, scoped)
  ]);

  // Persist each removal sequentially; attachment bytes are retained until the exact REST row confirms delivery.
  for (const id of confirmed) {
    await sendStore.remove(id);
    await attachmentStore.remove(id);
  }
  refreshPendingSends();
}

function nextLiveId(): string {
  liveRowCounter += 1;
  return `live-${liveRowCounter}`;
}

function addSelectedFiles(event: Event): void {
  const input = event.currentTarget as HTMLInputElement | null;
  if (!input?.files?.length) return;
  pendingAttachments.value = [...pendingAttachments.value, ...Array.from(input.files)];
  input.value = "";
}

function sendOriginalFor(file: File): boolean {
  return pendingAttachmentSendOriginal.value.get(file) === true;
}

function setSendOriginal(file: File, sendOriginal: boolean): void {
  if (!canOptimizeImage(file)) return;
  const choices = new Map(pendingAttachmentSendOriginal.value);
  choices.set(file, sendOriginal);
  pendingAttachmentSendOriginal.value = choices;
}

function removePendingAttachments(files: readonly File[]): void {
  const removed = new Set(files);
  pendingAttachments.value = pendingAttachments.value.filter((file) => !removed.has(file));
  const choices = new Map(pendingAttachmentSendOriginal.value);
  for (const file of removed) choices.delete(file);
  pendingAttachmentSendOriginal.value = choices;
  emit("shared-files-consumed", files);
}

function removePendingFile(index: number): void {
  const file = pendingAttachments.value[index];
  if (file) removePendingAttachments([file]);
}

function formatFileSize(size: number): string {
  if (!Number.isFinite(size) || size < 0) return "Unknown size";
  if (size < 1024) return `${size} B`;
  if (size < 1024 * 1024) return `${(size / 1024).toFixed(1)} KB`;
  return `${(size / (1024 * 1024)).toFixed(1)} MB`;
}

async function fileToDataUrl(file: File): Promise<string> {
  const bytes = new Uint8Array(await file.arrayBuffer());
  let binary = "";
  for (let offset = 0; offset < bytes.length; offset += 0x8000) {
    binary += String.fromCharCode(...bytes.subarray(offset, offset + 0x8000));
  }
  return `data:${file.type || "application/octet-stream"};base64,${btoa(binary)}`;
}

function addAssistantSegment(content: string, reasoning = ""): void {
  if (!content.trim() && !reasoning.trim()) return;
  liveRows.value.push({
    id: nextLiveId(),
    role: "assistant",
    content,
    reasoning,
    createdAt: Date.now()
  });
}

function upsertFailedPartial(id: string, content: string, reasoning: string): void {
  const existing = liveRows.value.findIndex((row) => row.id === id);
  const createdAt = existing >= 0 ? liveRows.value[existing]?.createdAt ?? Date.now() : Date.now();
  const row = { id, role: "assistant" as const, content, reasoning, status: "Failed partial", createdAt };
  if (existing >= 0) liveRows.value[existing] = row;
  else liveRows.value.push(row);
}

function rememberSealedReasoning(reasoning: string): void {
  if (reasoning.trim()) sealedReasoning.value = [...sealedReasoning.value, reasoning];
}

function sealCurrentSegment(fallbackText = ""): void {
  streamingController.flushPendingTransition();
  const text = streamingText.value.trim() ? streamingText.value : fallbackText;
  rememberSealedReasoning(reasoningText.value);
  addAssistantSegment(text, reasoningText.value);
  streamingText.value = "";
  reasoningText.value = "";
  thinkingText.value = "";
  streamingController.clearStreamingBuffers();
}

function clearLiveTurn(preserveTerminalRows = false): void {
  streamingController.clearStreamingBuffers();
  streamingText.value = "";
  reasoningText.value = "";
  sealedReasoning.value = [];
  thinkingText.value = "";
  liveRows.value = preserveTerminalRows
    ? liveRows.value.filter(row => row.role === "system" || row.status === "Interrupted partial" || row.status === "Failed partial")
    : [];
  streamGate.reset();
}

async function loadSessions(): Promise<void> {
  sessionsLoading.value = true;
  error.value = "";
  try {
    const page = await props.service.getSessions({
      limit: 50,
      offset: 0,
      order: "recent",
      archived: "exclude"
    });
    sessions.value = page.sessions ?? [];
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not load sessions.";
  } finally {
    sessionsLoading.value = false;
  }
}

async function refreshTranscript(clearLive = false): Promise<boolean> {
  const sessionId = selectedSessionId.value;
  if (!sessionId) return false;
  const requestGeneration = ++transcriptRequestGeneration;
  transcriptLoading.value = true;
  transcriptSyncReady.value = false;
  try {
    const page = await props.service.getSessionMessages(sessionId, {
      limit: 50,
      offset: 0,
      order: "latest",
      includeCompacted: true
    });
    if (requestGeneration !== transcriptRequestGeneration || selectedSessionId.value !== sessionId) return false;
    transcript.value = page.messages ?? [];
    await reconcilePendingSends(page.messages ?? [], sessionId);
    if (requestGeneration !== transcriptRequestGeneration || selectedSessionId.value !== sessionId) return false;
    if (clearLive) {
      // Keep reducer-owned system rows and an interrupted partial while discarding completed stream fragments.
      clearLiveTurn(true);
    }
    transcriptSyncReady.value = true;
    return true;
  } catch (cause) {
    if (requestGeneration === transcriptRequestGeneration && selectedSessionId.value === sessionId) {
      error.value = cause instanceof Error ? cause.message : "Could not refresh the transcript.";
      transcriptSyncReady.value = false;
    }
    return false;
  } finally {
    if (requestGeneration === transcriptRequestGeneration) {
      transcriptLoading.value = false;
      if (transcriptSyncReady.value && !serverRunning.value && !replyPaused.value && !acceptedTurnPending.value) {
        void drainPendingQueue();
      }
    }
  }
}


async function forkCurrentSession(name: string): Promise<void> {
  compressRequestGeneration += 1;
  const parentRuntimeId = runtimeSessionId.value;
  if (!parentRuntimeId) throw new Error("Create or resume a conversation before forking it.");
  if (props.gateway.status !== "ready") throw new Error("Wait until the gateway reports ready before forking.");
  resuming.value = true;
  error.value = "";
  notice.value = "";
  transcriptRequestGeneration += 1;
  transcriptLoading.value = false;
  try {
    const result = await createSessionBranch(props.gateway, parentRuntimeId, name);
    const storedId = result.stored_session_id || result.session_id;
    dismissBtw();
    runtimeSessionId.value = result.session_id;
    selectedSessionId.value = storedId;
    serverRunning.value = false;
    stopRequested.value = false;
    transcript.value = [];
    clearLiveTurn();
    refreshPendingSends();
    const title = result.title || name.trim() || "Forked session";
    sessions.value = [{ id: storedId, title, source: DESKTOP_SESSION_SOURCE }, ...sessions.value.filter(session => session.id !== storedId)];
    notice.value = `Fork created: ${title}`;
    await loadSessions();
    if (!sessions.value.some(session => session.id === storedId)) {
      sessions.value = [{ id: storedId, title, source: DESKTOP_SESSION_SOURCE }, ...sessions.value];
    }
    await refreshTranscript();
  } finally {
    resuming.value = false;
  }
}

async function createNewSession(): Promise<void> {
  compressRequestGeneration += 1;
  if (!await initializeOutbox()) return;
  if (props.gateway.status !== "ready") {
    error.value = "Wait until the gateway reports ready before creating a session.";
    return;
  }

  transcriptRequestGeneration += 1;
  transcriptLoading.value = false;
  activeTurnEpoch += 1;
  turnStartEpoch += 1;
  acceptedTurnStartTarget = null;
  acceptedTurnPending.value = false;
  transcriptSyncReady.value = false;
  resuming.value = true;
  error.value = "";
  notice.value = "";
  dismissBtw();
  clearVaultPrompts();
  clearCredentialPrompts();
  clearApprovalPrompts();
  stopDictation(true);
  runtimeSessionId.value = "";
  serverRunning.value = false;
  stopRequested.value = false;
  transcript.value = [];
  clearLiveTurn();

  try {
    const result = await props.gateway.sendRpc<{
      session_id?: string;
      stored_session_id?: string;
    }>(mobileGatewayMethods.SESSION_CREATE, {
      source: DESKTOP_SESSION_SOURCE
    });
    const runtimeId = typeof result.session_id === "string" ? result.session_id.trim() : "";
    if (!runtimeId) throw new Error("The gateway did not return a runtime session ID.");

    const storedId = typeof result.stored_session_id === "string" && result.stored_session_id.trim()
      ? result.stored_session_id
      : runtimeId;
    runtimeSessionId.value = runtimeId;
    selectedSessionId.value = storedId;
    refreshPendingSends();
    sessions.value = [
      { id: storedId, title: "New chat", source: DESKTOP_SESSION_SOURCE },
      ...sessions.value.filter((session) => session.id !== storedId)
    ];
    notice.value = "New session created. Its stored transcript will appear after the first prompt.";
    emit("new-chat-shortcut-consumed");
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not create a new session.";
  } finally {
    resuming.value = false;
  }
}

const startNewChatRequested = ref(false);
watch([() => props.startNewChat, () => props.gateway.status], ([requested, status]) => {
  if (!requested) {
    startNewChatRequested.value = false;
    return;
  }
  if (status !== "ready" || startNewChatRequested.value) return;
  startNewChatRequested.value = true;
  void createNewSession();
}, { immediate: true });

async function resumeSession(): Promise<void> {
  const requestGeneration = ++resumeRequestGeneration;
  compressRequestGeneration += 1;
  if (!await initializeOutbox() || requestGeneration !== resumeRequestGeneration) return;
  const sessionId = selectedSessionId.value;
  if (!sessionId) return;
  if (props.gateway.status !== "ready") {
    error.value = "Wait until the gateway reports ready before resuming a session.";
    return;
  }

  transcriptRequestGeneration += 1;
  transcriptLoading.value = false;
  activeResumeRequestGeneration = requestGeneration;
  resuming.value = true;
  error.value = "";
  notice.value = "";
  dismissBtw();
  clearVaultPrompts();
  clearCredentialPrompts();
  stopDictation(true);
  runtimeSessionId.value = "";
  serverRunning.value = false;
  transcript.value = [];
  clearLiveTurn();

  try {
    const result = await props.gateway.sendRpc<{
      session_id?: string;
      resumed?: string;
      running?: boolean;
    }>(mobileGatewayMethods.SESSION_RESUME, {
      session_id: sessionId,
      source: DESKTOP_SESSION_SOURCE,
      omit_messages: true
    });

    if (requestGeneration !== resumeRequestGeneration || selectedSessionId.value !== sessionId) return;
    const runtimeId = typeof result.session_id === "string" ? result.session_id.trim() : "";
    if (!runtimeId) throw new Error("The gateway did not return a runtime session ID.");
    if (typeof result.resumed === "string" && result.resumed !== sessionId) {
      throw new Error("The gateway resumed a different stored session; the chat was not attached.");
    }

    runtimeSessionId.value = runtimeId;
    serverRunning.value = result.running === true;
    stopRequested.value = false;
    notice.value = result.running === true
      ? "Session resumed. The gateway reports an active turn."
      : "Session resumed. You can send a prompt.";
    await refreshTranscript();
    if (requestGeneration !== resumeRequestGeneration || runtimeSessionId.value !== runtimeId) return;
    void replayPendingApprovals(runtimeId);
  } catch (cause) {
    if (requestGeneration !== resumeRequestGeneration) return;
    runtimeSessionId.value = "";
    error.value = cause instanceof Error ? cause.message : "Could not resume this session.";
  } finally {
    if (requestGeneration === resumeRequestGeneration) {
      if (activeResumeRequestGeneration === requestGeneration) activeResumeRequestGeneration = null;
      resuming.value = false;
    }
  }
}

async function stopCurrentTurn(): Promise<void> {
  if (!runtimeSessionId.value || (!serverRunning.value && !replyPaused.value) || stopRequested.value) return;
  if (props.gateway.status !== "ready") {
    error.value = "The gateway connection is not ready; the interrupt request was not sent.";
    return;
  }

  replyPauseLifecycle.stop();
  settleContinuingNotice(true);
  stopRequested.value = true;
  error.value = "";
  notice.value = "Interrupt request sent. Waiting for the gateway's terminal event…";
  try {
    if (selectedSessionId.value) {
      await sendStore.park(props.scope, selectedSessionId.value);
      refreshPendingSends();
    }
    const result = await interruptSession(props.gateway, runtimeSessionId.value);
    if (result.status) notice.value = `Gateway interrupt status: ${result.status}. Waiting for the terminal event…`;
  } catch (cause) {
    stopRequested.value = false;
    error.value = cause instanceof Error ? cause.message : "Could not interrupt the active turn.";
  }
}

const INLINE_ATTACHMENT_MAX_BYTES = 10 * 1024 * 1024;

async function prepareChatAttachments(
  files: readonly File[],
  runtimeId: string,
  sessionAuthority: boolean,
  cleanupPaths: Set<string>,
  retainedCleanupPaths: Set<string>,
  sendOriginalChoices: readonly boolean[],
  onRpcStarted: () => void
): Promise<{ fileRefs: string[]; imageRefs: PromptImageRef[] }> {
  const fileRefs: string[] = [];
  const imageRefs: PromptImageRef[] = [];

  for (const [index, sourceFile] of files.entries()) {
    const sourceMime = sourceFile.type || "application/octet-stream";
    const isImage = sourceMime.toLowerCase().startsWith("image/");
    const file = isImage
      ? await prepareImageUpload(sourceFile, sendOriginalChoices[index] === true)
      : sourceFile;
    const mimeType = file.type || "application/octet-stream";
    let staged: StagedChatAttachment | null = null;

    if (file.size > INLINE_ATTACHMENT_MAX_BYTES) {
      staged = await props.service.stageChatAttachment(file);
      if (staged.cleanupPath) cleanupPaths.add(staged.cleanupPath);
    }

    if (isImage) {
      if (staged) {
        if (sessionAuthority) {
          imageRefs.push({ path: staged.path, mime: staged.mimeType || mimeType });
        } else {
          onRpcStarted();
          const reply = await props.gateway.sendRpc<{ attached?: boolean }>(
            mobileGatewayMethods.IMAGE_ATTACH,
            { session_id: runtimeId, path: staged.path }
          );
          if (reply.attached !== true) throw new Error(`Image attachment was not accepted: ${file.name}`);
        }
      } else {
        const dataUrl = await fileToDataUrl(file);
        onRpcStarted();
        const reply = await props.gateway.sendRpc<{
          attached?: boolean;
          path?: string;
          mime?: string;
        }>(mobileGatewayMethods.IMAGE_ATTACH_BYTES, {
          session_id: runtimeId,
          content_base64: dataUrl,
          filename: file.name,
          ext: file.name.includes(".") ? file.name.split(".").pop()?.toLowerCase() ?? "" : ""
        });
        if (reply.attached !== true) throw new Error(`Image attachment was not accepted: ${file.name}`);
        if (sessionAuthority) {
          const path = typeof reply.path === "string" ? reply.path.trim() : "";
          if (!path) throw new Error(`Gateway returned no image path for ${file.name}`);
          imageRefs.push({ path, mime: reply.mime || mimeType });
        }
      }
      continue;
    }

    let reply: { ref_text?: string; uploaded?: boolean };
    if (staged) {
      onRpcStarted();
      reply = await props.gateway.sendRpc<{ ref_text?: string; uploaded?: boolean }>(
        mobileGatewayMethods.FILE_ATTACH,
        { session_id: runtimeId, path: staged.path, name: file.name }
      );
    } else {
      const dataUrl = await fileToDataUrl(file);
      onRpcStarted();
      reply = await props.gateway.sendRpc<{ ref_text?: string; uploaded?: boolean }>(
        mobileGatewayMethods.FILE_ATTACH,
        { session_id: runtimeId, data_url: dataUrl, name: file.name }
      );
    }
    const refText = typeof reply.ref_text === "string" ? reply.ref_text : "";
    if (!refText.trim()) throw new Error(`File attachment was not accepted: ${file.name}`);
    fileRefs.push(refText);
    if (staged?.cleanupPath && reply.uploaded === false) {
      retainedCleanupPaths.add(staged.cleanupPath);
    }
  }

  return { fileRefs, imageRefs };
}

async function submitDraft(mode: BusySendMode, allowIdleQueue = false): Promise<void> {
  const queueAllowed = canQueue.value ||
    (!serverRunning.value && !hasPendingSubmission.value && !acceptedTurnPending.value && canSend.value) ||
    (allowIdleQueue && canSend.value);
  if (mode === "QUEUE" ? !queueAllowed : !canSend.value) return;

  const text = draft.value;
  const files = [...pendingAttachments.value];
  if (!text.trim() && files.length === 0) return;
  const storedSessionId = selectedSessionId.value;
  const runtimeId = runtimeSessionId.value;
  const sessionAuthority = props.gateway.capabilities.sessionAuthority;
  const wasStreaming = serverRunning.value;
  const hadOutstandingDelivery = hasPendingSubmission.value || acceptedTurnPending.value;
  const turnEpochAtClick = activeTurnEpoch;
  let plan = resolveBusySendPlan(mode, wasStreaming, hadOutstandingDelivery, files.length, replyPaused.value);
  let route = plan.route;
  let receiptId = "";
  let receiptStored = false;
  let attachmentRpcStarted = false;
  let promptStarted = false;
  const cleanupPaths = new Set<string>();
  const retainedCleanupPaths = new Set<string>();

  sending.value = true;
  error.value = "";
  notice.value = "";

  try {
    const submissionId = sessionAuthority ? createSubmissionId() : undefined;
    receiptId = submissionId ?? createSubmissionId();
    const attachmentMetadata: PendingSendAttachment[] = files.map((file) => ({
      uri: `file:pending/${createSubmissionId()}`,
      name: file.name,
      mimeType: file.type || "application/octet-stream",
      size: file.size,
      source: "LOCAL",
      sendOriginal: sendOriginalFor(file)
    }));
    if (files.length > 0) {
      if (!attachmentStore.durable) {
        throw new Error("Persistent attachment storage is unavailable in this browser. No attachment was sent; enable IndexedDB or reattach later.");
      }
      await attachmentStore.save(receiptId, files);
    }

    plan = fenceBusySendPlanAfterTurnChange(
      plan,
      activeTurnEpoch !== turnEpochAtClick,
      serverRunning.value || replyPaused.value || hasPendingSubmission.value || acceptedTurnPending.value
    );
    route = plan.route;
    if (route === "INTERRUPT" && !serverRunning.value) {
      plan = { mode: "CORRECT", route: "SUBMIT" };
      route = "SUBMIT";
    }

    const queueLocally = route === "QUEUE_LOCAL";
    const receipt: PendingSend = {
      id: receiptId,
      scope: props.scope,
      sessionId: storedSessionId,
      text,
      attachments: attachmentMetadata,
      mode: plan.mode,
      state: queueLocally ? "QUEUED" : "SENDING",
      createdAt: nextPendingSendCreatedAt(),
      attempts: queueLocally ? 0 : 1,
      requiresAttachmentRecovery: false,
      userRowId: null,
      requiresExactReconciliation: false,
      userOrderingReleased: false,
      refusalReason: null
    };
    await sendStore.put(receipt);
    receiptStored = true;
    refreshPendingSends();

    if (queueLocally) {
      draft.value = "";
      removePendingAttachments(files);
      notice.value = "Saved to the local send queue. It will be dispatched after the active turn and transcript refresh finish.";
      return;
    }

    if (route === "INTERRUPT") {
      promptStarted = true;
      stopRequested.value = true;
      notice.value = "Interrupt requested. The replacement will be sent after the current turn reaches a terminal event.";
      const interruptResult = await interruptSession(props.gateway, runtimeId);
      const targetTurnChanged = activeTurnEpoch !== turnEpochAtClick;
      let queuedMode: BusySendMode;
      if (interruptResult.status === "not_interrupted") {
        queuedMode = "QUEUE";
      } else if (interruptResult.status === "interrupted") {
        queuedMode = targetTurnChanged && serverRunning.value ? "QUEUE" : "INTERRUPT";
      } else {
        await sendStore.update(receiptId, current => ({
          ...current,
          state: "UNKNOWN",
          requiresExactReconciliation: true
        }));
        draft.value = "";
        removePendingAttachments(files);
        stopRequested.value = false;
        refreshPendingSends();
        error.value = "The interrupt result was not recognized. The replacement is preserved as an uncertain receipt and will not be sent automatically.";
        return;
      }
      await sendStore.update(receiptId, current => ({
        ...current,
        state: "QUEUED",
        mode: queuedMode,
        requiresExactReconciliation: false,
        requiresAttachmentRecovery: false,
        refusalReason: null
      }));
      draft.value = "";
      removePendingAttachments(files);
      if (!serverRunning.value) stopRequested.value = false;
      refreshPendingSends();
      notice.value = queuedMode === "INTERRUPT"
        ? "The turn was interrupted. The replacement is reserved for dispatch after transcript refresh."
        : "The turn could not be interrupted safely. The replacement is queued behind the current work.";
      return;
    }

    const { fileRefs, imageRefs } = await prepareChatAttachments(
      files,
      runtimeId,
      sessionAuthority,
      cleanupPaths,
      retainedCleanupPaths,
      files.map((file) => sendOriginalFor(file)),
      () => { attachmentRpcStarted = true; }
    );

    if (
      selectedSessionId.value !== storedSessionId ||
      runtimeSessionId.value !== runtimeId ||
      props.gateway.status !== "ready" ||
      props.gateway.capabilities.sessionAuthority !== sessionAuthority
    ) {
      throw new Error("The active session or gateway route changed while attachments were being prepared. The prompt was not submitted.");
    }

    if (route === "REDIRECT" || route === "STEER") {
      const turnChanged = activeTurnEpoch !== turnEpochAtClick;
      if (!serverRunning.value || turnChanged) {
        if (serverRunning.value || hasPendingSubmission.value || acceptedTurnPending.value) {
          await sendStore.update(receiptId, current => ({
            ...current,
            state: "QUEUED",
            mode: "QUEUE",
            requiresExactReconciliation: false
          }));
          draft.value = "";
          removePendingAttachments(files);
          refreshPendingSends();
          notice.value = "The active turn changed while preparing the correction. It was moved to the local FIFO queue instead of affecting a newer turn.";
          return;
        }
        route = "SUBMIT";
        plan = { mode: "CORRECT", route: "SUBMIT" };
        await sendStore.update(receiptId, current => ({ ...current, mode: "CORRECT" }));
      }
    }

    const fullText = fileRefs.length
      ? fileRefs.join("\n") + (text.trim() ? `\n\n${text}` : "")
      : text;
    const turnStartEpochBeforeSend = turnStartEpoch;
    promptStarted = true;
    const result = route === "REDIRECT"
      ? await redirectSession(props.gateway, runtimeId, fullText)
      : route === "STEER"
        ? await steerSession(props.gateway, runtimeId, fullText)
        : await submitPrompt(props.gateway, {
            sessionId: runtimeId,
            text: fullText,
            submissionId,
            attachments: sessionAuthority && imageRefs.length > 0 ? imageRefs : undefined,
            allowEmptyText: files.length > 0
          });

    if ((route === "REDIRECT" || route === "STEER") && result.status === "rejected") {
      await sendStore.update(receiptId, current => ({
        ...current,
        state: "QUEUED",
        mode: "QUEUE",
        requiresExactReconciliation: false,
        refusalReason: null
      }));
      draft.value = "";
      removePendingAttachments(files);
      refreshPendingSends();
      notice.value = "The gateway could not apply the correction to the active turn. The prompt was moved to the local queue.";
      return;
    }

    const accepted = new Set(["streaming", "queued", "redirected", "steered"]);
    const nextState: PendingSend["state"] = result.status && accepted.has(result.status)
      ? "ACCEPTED"
      : result.status === "rejected" ? "REJECTED" : "UNKNOWN";
    const userRowId = typeof result.user_row_id === "number" &&
      Number.isSafeInteger(result.user_row_id) && result.user_row_id > 0
      ? result.user_row_id
      : null;

    await sendStore.update(receiptId, current => ({
      ...current,
      mode: plan.mode,
      state: nextState,
      userRowId,
      requiresExactReconciliation: nextState !== "REJECTED",
      requiresAttachmentRecovery: false,
      refusalReason: null
    }));
    refreshPendingSends();

    if (nextState === "ACCEPTED") {
      draft.value = "";
      removePendingAttachments(files);
      const targetTurnStart = turnStartEpochBeforeSend + (!wasStreaming && hadOutstandingDelivery ? 2 : 1);
      if (
        turnStartEpoch < targetTurnStart &&
        (result.status === "queued" || !serverRunning.value)
      ) {
        acceptedTurnStartTarget = Math.max(acceptedTurnStartTarget ?? 0, targetTurnStart);
        acceptedTurnPending.value = true;
      }
      notice.value = route === "REDIRECT"
        ? "Hermes accepted the correction for the active turn."
        : route === "STEER"
          ? "Hermes accepted the steering instruction."
          : `Gateway accepted the prompt (${result.status}). Waiting for the live response.`;
      await Promise.all([refreshTranscript(), loadSessions()]);
    } else if (nextState === "REJECTED") {
      if (files.length > 0) {
        removePendingAttachments(files);
        notice.value = "The gateway rejected this prompt. Reattach the files before creating a new send.";
      } else {
        notice.value = "The gateway rejected this prompt. The draft was kept for recovery.";
      }
    } else {
      if (files.length > 0) {
        removePendingAttachments(files);
        notice.value = "Delivery is uncertain. Original files remain in this browser's IndexedDB until the transcript confirms the send; no automatic retry will occur.";
      } else {
        notice.value = "The gateway returned an unrecognized status. Delivery is uncertain; the draft was kept.";
      }
    }
  } catch (cause) {
    if (!receiptStored && files.length > 0) {
      try { await attachmentStore.remove(receiptId); } catch { /* Preserve the original send error. */ }
    }
    const code = typeof cause === "object" && cause !== null && "code" in cause
      ? (cause as { code?: unknown }).code
      : null;
    if (
      receiptStored &&
      (route === "REDIRECT" || route === "STEER") &&
      [4001, 4009, 4010].includes(Number(code))
    ) {
      await sendStore.update(receiptId, current => ({
        ...current,
        state: "QUEUED",
        mode: "QUEUE",
        requiresExactReconciliation: false,
        refusalReason: null
      }));
      draft.value = "";
      removePendingAttachments(files);
      refreshPendingSends();
      notice.value = "The active turn changed before the correction was accepted. The prompt is safely queued for normal submission.";
      return;
    }
    if (receiptStored) {
      if (route === "INTERRUPT") {
        draft.value = "";
        removePendingAttachments(files);
        stopRequested.value = false;
      }
      try {
        await sendStore.update(receiptId, current => ({
          ...current,
          state: promptStarted ? "UNKNOWN" : "REJECTED",
          requiresExactReconciliation: promptStarted,
          requiresAttachmentRecovery: false,
          refusalReason: typeof cause === "object" && cause !== null
            ? refusalReasonOf(cause as { data?: unknown })
            : null
        }));
        refreshPendingSends();
      } catch {
        error.value = promptStarted
          ? "The request may have reached the gateway, but its local receipt could not be updated. Do not assume it was not sent."
          : "The prompt was not submitted, but its local recovery receipt could not be updated.";
      }
    }
    if (files.length > 0 && attachmentRpcStarted) removePendingAttachments(files);
    if (!error.value) {
      error.value = cause instanceof Error
        ? cause.message
        : promptStarted ? "Prompt submission failed; delivery is uncertain." : "Attachment preparation failed; the prompt was not submitted.";
    }
  } finally {
    sending.value = false;
    refreshPendingSends();
    for (const path of cleanupPaths) {
      if (retainedCleanupPaths.has(path)) continue;
      try {
        await props.service.deleteStagedChatAttachment(path);
      } catch {
        // Best-effort cleanup; a retained file is never deleted while the gateway references it.
      }
    }
    void drainPendingQueue();
  }
}

async function openModelPicker(): Promise<void> {
  if (!props.modelService) {
    error.value = "The model catalog is unavailable. Reconnect to Hermes and try again.";
    return;
  }
  const generation = ++modelPickerRequestGeneration;
  const requestScope = props.scope;
  modelPickerOpen.value = true;
  modelPickerLoading.value = true;
  modelPickerError.value = "";
  modelPickerQuery.value = "";
  expandedModelProvider.value = null;
  try {
    const [catalog, info] = await Promise.all([
      props.modelService.getModelOptions(false),
      props.modelService.getModelInfo().catch(() => null)
    ]);
    if (generation !== modelPickerRequestGeneration || requestScope !== props.scope) return;
    modelPickerProviders.value = catalog.providers;
    void daybreakController.sync(isDaybreakListed(catalog.providers));
    modelPickerCurrent.value = info?.provider && info.model ? info.provider + "/" + info.model : null;
    const currentProvider = info?.provider
      ?? catalog.providers.find(provider => provider.is_current)?.slug
      ?? catalog.providers[0]?.slug
      ?? "";
    modelPickerProvider.value = currentProvider;
    if (!catalog.providers.length) modelPickerError.value = "No configured model providers were returned by Hermes.";
  } catch (cause) {
    if (generation === modelPickerRequestGeneration) {
      modelPickerError.value = cause instanceof Error ? cause.message : "Could not load the model catalog.";
    }
  } finally {
    if (generation === modelPickerRequestGeneration) modelPickerLoading.value = false;
  }
}

function closeModelPicker(): void {
  if (modelPickerBusy.value) return;
  modelPickerOpen.value = false;
}

async function performModelSwitch(spec: string, confirmExpensive = false): Promise<void> {
  const sessionId = runtimeSessionId.value;
  if (!sessionId) throw new Error("Model switching requires an active session. Create or resume a chat first.");
  const isReset = spec.trim().toLowerCase() === "reset";
  const currentModel = modelPickerCurrent.value ??
    (typeof auxiliary.value.usage.model === "string" ? auxiliary.value.usage.model : null);
  const modelName = spec.trim().split(/\s+--/)[0]?.trim() ?? "";
  const provider = /--provider\s+([^\s]+)/i.exec(spec)?.[1];
  const requestedModel = provider && modelName ? provider + "/" + modelName : modelName;
  const isDifferentModel = !currentModel || currentModel.toLowerCase() !== requestedModel.toLowerCase();
  // Android advances the model generation when a non-reset switch is initiated;
  // an expensive-confirmation retry must not advance it a second time.
  if (!confirmExpensive && !isReset && isDifferentModel) {
    modelGeneration += 1;
    auxiliary.value = clearUsageContextWindow(auxiliary.value);
  }
  modelPickerBusy.value = true;
  modelPickerError.value = "";
  try {
    const result = await switchSessionModel(props.gateway, sessionId, spec, confirmExpensive);
    if (result.confirm_required === true) {
      if (confirmExpensive) throw new Error("The gateway still requires confirmation for this model.");
      pendingExpensiveModel.value = {
        spec,
        message: typeof result.confirm_message === "string" && result.confirm_message.trim()
          ? result.confirm_message
          : typeof result.warning === "string" && result.warning.trim()
            ? result.warning
            : "This model may incur higher costs. Continue?"
      };
      modelPickerOpen.value = false;
      return;
    }
    pendingExpensiveModel.value = null;
    modelPickerOpen.value = false;
    if (isReset) {
      // Android invalidates the context window only after a reset is accepted.
      modelGeneration += 1;
      auxiliary.value = clearUsageContextWindow(auxiliary.value);
    }
    const warning = typeof result.warning === "string" ? result.warning.trim() : "";
    notice.value = spec.toLowerCase() === "reset"
      ? "Session model override reset."
      : "Session model switch accepted: " + spec;
    if (warning) addAssistantSegment(warning.startsWith("⚠") ? warning : "⚠ " + warning);
    const value = normalizeModelSwitchResponseValue(result.value, isReset);
    if (value) modelPickerCurrent.value = value;
  } finally {
    modelPickerBusy.value = false;
  }
}

function pinnedProviderLabel(pin: PinnedModel): string {
  return modelPickerProviders.value.find(provider => provider.slug === pin.providerSlug)?.name ?? pin.providerSlug;
}

function toggleModelPin(providerSlug: string, modelName: string): void {
  const next = togglePinnedModel(pinnedModels.value, providerSlug, modelName);
  pinnedModels.value = next;
  savePinnedModels(pinnedModelStorage(), PINNED_MODELS_STORAGE_KEY, next);
}

async function chooseChatModel(model: string, provider = modelPickerProvider.value): Promise<void> {
  if (!provider || !model) return;
  try {
    await performModelSwitch(model + " --provider " + provider + " --session");
  } catch (cause) {
    modelPickerError.value = cause instanceof Error ? cause.message : "Model switch failed.";
  }
}

async function confirmExpensiveModelSwitch(): Promise<void> {
  const pending = pendingExpensiveModel.value;
  if (!pending) return;
  pendingExpensiveModel.value = null;
  try {
    await performModelSwitch(pending.spec, true);
  } catch (cause) {
    pendingExpensiveModel.value = pending;
    modelPickerError.value = cause instanceof Error ? cause.message : "Model switch confirmation failed.";
  }
}

async function resetChatModel(): Promise<void> {
  try {
    await performModelSwitch("reset");
  } catch (cause) {
    modelPickerError.value = cause instanceof Error ? cause.message : "Could not reset the session model.";
  }
}


async function submitBtwQuestion(question: string): Promise<void> {
  const trimmed = question.trim();
  if (!trimmed) {
    addAssistantSegment("Usage: /btw <question> — Ask a side question about this session without mutating its history.");
    return;
  }
  const sessionId = runtimeSessionId.value;
  if (!sessionId) {
    addAssistantSegment("No active session for side questions. Start or resume a chat first.");
    return;
  }
  const generation = ++btwRequestGeneration;
  btwQuestion.value = trimmed;
  btwAnswer.value = "";
  btwTaskId.value = null;
  btwError.value = "";
  btwLoading.value = true;
  btwOpen.value = true;
  try {
    const result = await submitSideQuestion(props.gateway, sessionId, trimmed);
    if (generation !== btwRequestGeneration || runtimeSessionId.value !== sessionId || !btwOpen.value) return;
    btwTaskId.value = typeof result.task_id === "string" && result.task_id.trim() ? result.task_id : null;
  } catch (cause) {
    if (generation !== btwRequestGeneration || !btwOpen.value) return;
    btwLoading.value = false;
    btwError.value = cause instanceof Error ? cause.message : "Failed to dispatch side question.";
  }
}

function dismissBtw(): void {
  btwRequestGeneration += 1;
  btwOpen.value = false;
  btwLoading.value = false;
}

async function copyBtwAnswer(): Promise<void> {
  if (!btwAnswer.value) return;
  try {
    await navigator.clipboard.writeText(btwAnswer.value);
    notice.value = "Side-question answer copied.";
  } catch {
    btwError.value = "Clipboard access is unavailable in this browser.";
  }
}


function openUpdateConfirm(): void {
  if (!props.systemService) {
    error.value = "Hermes update is unavailable until the System service is connected.";
    return;
  }
  updateActionError.value = "";
  updateConfirmOpen.value = true;
}

function closeUpdateConfirm(): void {
  if (updateBusy.value) return;
  updateConfirmOpen.value = false;
}

async function applyChatUpdate(): Promise<void> {
  const service = props.systemService;
  if (!service || updateBusy.value) return;
  const generation = ++updateGeneration;
  updateConfirmOpen.value = false;
  updateBusy.value = true;
  updateActionName.value = null;
  updateActionLog.value = null;
  updateActionError.value = "";
  try {
    const started = await service.applyUpdate();
    if (started.ok === false) throw new Error(started.message || "The server rejected the update request.");
    const name = typeof started.name === "string" ? started.name.trim() : "";
    if (!name) throw new Error("Update started but the server did not return an action name.");
    updateActionName.value = name;
    notice.value = "Hermes update started; tracking server progress.";
    let consecutiveFailures = 0;
    while (!chatDisposed && generation === updateGeneration) {
      await new Promise(resolve => setTimeout(resolve, 1500));
      if (chatDisposed || generation !== updateGeneration) break;
      try {
        const status = await service.getActionStatus(name, 200);
        consecutiveFailures = 0;
        updateActionLog.value = status;
        if (status.running !== true) {
          if (status.exit_code === 0) notice.value = "Hermes update finished successfully.";
          else updateActionError.value = status.exit_code == null
            ? "Hermes update finished; exit status is unavailable."
            : "Hermes update failed with exit code " + status.exit_code + ".";
          try {
            const receipt = await service.getUpdateReceipt();
            const followups = receipt.summary?.followups ?? receipt.receipt?.followups ?? [];
            if (followups.length) {
              notice.value += " Follow-up actions: " + followups.map(item => item.step || item.reason || "Review update receipt").join("; ");
            }
          } catch {
            // The action log remains authoritative for completion if receipt retrieval is unavailable.
          }
          break;
        }
      } catch (cause) {
        consecutiveFailures += 1;
        if (consecutiveFailures >= 5) throw cause;
      }
    }
  } catch (cause) {
    updateActionError.value = cause instanceof Error ? cause.message : "Hermes update failed.";
  } finally {
    if (generation === updateGeneration) updateBusy.value = false;
  }
}


async function compressSession(focusTopic: string): Promise<void> {
  const storedSessionId = selectedSessionId.value;
  let activeRuntimeId = runtimeSessionId.value;
  if (!storedSessionId || !activeRuntimeId) {
    addAssistantSegment("No active session to compress. Create or resume a chat first.");
    return;
  }
  if (compressing.value) return;
  const generation = ++compressRequestGeneration;
  const isCurrent = () =>
    generation === compressRequestGeneration &&
    selectedSessionId.value === storedSessionId &&
    runtimeSessionId.value === activeRuntimeId;
  compressing.value = true;
  compressionStatus.value = "Compressing context…";
  error.value = "";
  try {
    const response = await compressSessionContext(props.gateway, activeRuntimeId, focusTopic);
    if (!isCurrent()) return;
    const status = typeof response.status === "string" ? response.status : null;
    const validStatuses = new Set(["ok", "compressed", "preview", "noop"]);
    if (status !== null && !validStatuses.has(status)) {
      throw new Error("The gateway returned an unrecognized session.compress status.");
    }
    if (
      status === null &&
      response.messages == null &&
      response.summary == null &&
      response.message == null &&
      response.compressed == null &&
      response.target_session_id == null
    ) {
      throw new Error("The gateway returned an unrecognized compression response; transcript was not changed.");
    }

    const summary = typeof response.summary === "object" && response.summary !== null
      ? response.summary as Record<string, unknown>
      : {};
    const responseLines = Array.isArray(response.lines)
      ? response.lines.filter((line): line is string => typeof line === "string" && line.trim().length > 0)
      : [];
    const summaryLines = [summary.headline, summary.token_line, summary.note]
      .filter((line): line is string => typeof line === "string" && line.trim().length > 0);
    const fallbackMessage = typeof response.message === "string" && response.message.trim()
      ? response.message.trim()
      : "Context compressed.";
    const feedback = responseLines.join("\n") || summaryLines.join("\n") || fallbackMessage;

    if (status === "preview" || status === "noop") {
      notice.value = feedback;
      compressionStatus.value = "";
      return;
    }

    const isMessageArray = (value: unknown): value is SessionMessage[] =>
      Array.isArray(value) && value.every(message => typeof message === "object" && message !== null && !Array.isArray(message));
    let authoritativeMessages: SessionMessage[] | null = isMessageArray(response.messages) ? response.messages : null;
    const targetSessionId = typeof response.target_session_id === "string"
      ? response.target_session_id.trim()
      : "";
    if (targetSessionId) {
      const resumed = await props.gateway.sendRpc<unknown>(mobileGatewayMethods.SESSION_RESUME, {
        session_id: targetSessionId,
        source: DESKTOP_SESSION_SOURCE
      });
      if (!isCurrent()) return;
      if (typeof resumed !== "object" || resumed === null || Array.isArray(resumed)) {
        throw new Error("Compression committed, but the gateway returned an invalid session resume response.");
      }
      const resumedRecord = resumed as Record<string, unknown>;
      const resumedRuntimeId = typeof resumedRecord.session_id === "string" ? resumedRecord.session_id.trim() : "";
      if (!resumedRuntimeId) {
        throw new Error("Compression committed, but the gateway did not return a runtime session ID.");
      }
      activeRuntimeId = resumedRuntimeId;
      runtimeSessionId.value = resumedRuntimeId;
      serverRunning.value = resumedRecord.running === true;
      stopRequested.value = false;
      if (isMessageArray(resumedRecord.messages)) authoritativeMessages = resumedRecord.messages;
    }

    if (!isCurrent()) return;
    const hasIncompleteIds = authoritativeMessages?.some(message => message.id == null) ?? false;
    if (authoritativeMessages && !hasIncompleteIds) {
      transcriptRequestGeneration += 1;
      transcriptLoading.value = false;
      transcript.value = authoritativeMessages;
      liveRows.value = [];
      clearLiveTurn();
      await reconcilePendingSends(authoritativeMessages, storedSessionId);
    } else {
      compressionStatus.value = "Refreshing the authoritative transcript…";
      await refreshTranscript(true);
      if (error.value) throw new Error(error.value);
    }
    if (!isCurrent()) return;
    await loadSessions();
    if (!isCurrent()) return;
    notice.value = hasIncompleteIds
      ? feedback + "\nHistory refresh was required because the compression response contained messages without row IDs."
      : feedback;
    compressionStatus.value = "";
  } catch (cause) {
    if (isCurrent()) {
      error.value = cause instanceof Error ? cause.message : "Context compression failed.";
      compressionStatus.value = "";
    }
  } finally {
    if (generation === compressRequestGeneration) compressing.value = false;
  }
}

function slashString(value: unknown): string | null {
  return typeof value === "string" ? value : null;
}

async function executeSlashCommand(command: string, depth = 0, dispatchOnly = false): Promise<void> {
  if (!allowsProfileLockSlashCommand(profileLockPolicyState.value.enabled, command)) {
    throw new Error("This command is unavailable while the profile lock is active. Unlock the profile to continue.");
  }
  if (depth > 5) throw new Error("Slash command alias recursion limit reached.");
  const sessionId = runtimeSessionId.value;
  if (!sessionId) throw new Error("Create or resume a conversation before running this command.");

  const parts = command.trim().split(/\s+/, 2);
  const name = (parts[0] ?? "").toLowerCase().replace(/^\//, "");
  const argument = parts[1] ?? "";
  let result: Record<string, unknown>;
  if (dispatchOnly) {
    result = await dispatchSlashCommand(props.gateway, sessionId, command);
  } else {
    try {
      result = await props.gateway.sendRpc<Record<string, unknown>>("slash.exec", {
        session_id: sessionId,
        command: command.replace(/^\//, "")
      });
    } catch (primaryError) {
      try {
        result = await props.gateway.sendRpc<Record<string, unknown>>("command.dispatch", {
          name,
          arg: argument,
          session_id: sessionId
        });
      } catch {
        throw primaryError;
      }
    }
  }

  const type = slashString(result.type);
  if (type === "send" || type === "skill") {
    const message = slashString(result.message) ?? "";
    if (!message.trim()) throw new Error("The command returned an empty prompt.");
    const mode: BusySendMode = serverRunning.value ? "QUEUE" : "CORRECT";
    if (mode === "QUEUE" ? !canQueue.value : !canSend.value) {
      throw new Error("The command returned a prompt, but the current chat state cannot submit it safely.");
    }
    draft.value = message;
    await submitDraft(mode, true);
    return;
  }
  if (type === "alias") {
    const target = slashString(result.target);
    if (!target) throw new Error("The command returned an invalid alias target.");
    await executeSlashCommand(target, depth + 1);
    return;
  }
  if (type === "prefill") {
    draft.value = slashString(result.message) ?? "";
    notice.value = slashString(result.notice) ?? "Command prepared a draft.";
    return;
  }

  const output = slashString(result.output) ?? slashString(result.message)
    ?? (type ? `/${name}: command completed (${type})` : `/${name}: no output`);
  addAssistantSegment(output);
  draft.value = "";
}


const REASONING_EFFORT_LEVELS = new Set(["none", "minimal", "low", "medium", "high", "xhigh", "max", "ultra"]);

async function handleReasoningSlashCommand(argument: string): Promise<void> {
  const sessionId = runtimeSessionId.value;
  if (!sessionId) throw new Error("Reasoning controls require an active session.");
  const parsed = parseReasoningSlashArgs(argument);
  if (!parsed) {
    const result = await props.gateway.sendRpc<Record<string, unknown>>(mobileGatewayMethods.CONFIG_GET, {
      key: "reasoning",
      session_id: sessionId
    });
    const value = typeof result.value === "string" && result.value.trim() ? result.value : "unknown";
    const display = typeof result.display === "string" && result.display.trim() ? result.display : "unknown";
    addAssistantSegment(`reasoning: ${value} · display ${display}`);
    return;
  }

  const normalizedValue = parsed.value.trim().toLowerCase();
  const isEffort = REASONING_EFFORT_LEVELS.has(normalizedValue);
  if (isEffort && parsed.scopeName !== "global" && props.modelService) {
    // Android rejects only explicit capability negatives; unavailable capability data stays permissive.
    let reasoningSupported: boolean | null | undefined;
    let canDisableReasoning: boolean | null | undefined;
    try {
      const info = await props.modelService.getModelInfo();
      reasoningSupported = info.capabilities?.reasoning;
      canDisableReasoning = info.capabilities?.can_disable_reasoning;
    } catch {
      // A transient capability lookup failure is equivalent to unknown capabilities.
    }
    if (reasoningSupported === false) {
      throw new Error("Reasoning is not supported for the current model.");
    }
    if (normalizedValue === "none" && canDisableReasoning === false) {
      throw new Error("Reasoning cannot be disabled for this model (always on).");
    }
  }

  const configValue = isEffort ? normalizedValue : parsed.value;
  const scopeName = isEffort ? (parsed.scopeName ?? "session") : parsed.scopeName;
  const params: Record<string, unknown> = {
    key: "reasoning",
    value: configValue,
    session_id: sessionId
  };
  if (scopeName) params.scope = scopeName;
  const result = await props.gateway.sendRpc<Record<string, unknown>>(mobileGatewayMethods.CONFIG_SET, params);
  if (result.key !== "reasoning" || typeof result.value !== "string" || !result.value.trim()) {
    throw new Error("Invalid reasoning config.set response.");
  }
  addAssistantSegment(`reasoning: ${result.value}`);
}

async function handleComposerSubmit(mode: BusySendMode): Promise<void> {
  const original = draft.value;
  if (original.trim().startsWith("/") && !allowsProfileLockSlashCommand(profileLockPolicyState.value.enabled, original)) {
    error.value = "This command is unavailable while the profile lock is active. Unlock the profile to continue.";
    return;
  }
  dismissPromptSuggestion();
  const route = classifySlashCommand(original);
  if (route.kind === "not-command") {
    await submitDraft(mode);
    return;
  }

  error.value = "";
  notice.value = "";
  try {
    switch (route.kind) {
      case "interrupt":
        await stopCurrentTurn();
        draft.value = "";
        return;

      case "stop": {
        await stopCurrentTurn();
        try {
          const result = await props.gateway.sendRpc<Record<string, unknown>>("process.stop", {});
          const killed = typeof result.killed === "number" && Number.isFinite(result.killed)
            ? Math.max(0, Math.floor(result.killed))
            : 0;
          addAssistantSegment(killed > 0
            ? `Stopped ${killed} background process${killed === 1 ? "" : "es"}.`
            : "No background processes to stop.");
        } catch (cause) {
          addAssistantSegment("Could not stop background processes: " +
            (cause instanceof Error ? cause.message : "Unknown gateway error."));
        }
        draft.value = "";
        return;
      }

      case "new-session":
        await createNewSession();
        draft.value = "";
        return;

      case "open-history":
        addAssistantSegment("Choose a saved conversation from the Session selector above to resume it.");
        draft.value = "";
        return;

      case "queue":
        if (route.text === original) {
          addAssistantSegment("Usage: /queue <prompt> — submit this prompt to run after the active turn.");
          draft.value = "";
          return;
        }
        if (!canQueue.value && !canSend.value) {
          throw new Error("Wait for a ready session with no unresolved delivery receipt before queueing a prompt.");
        }
        draft.value = route.text;
        await submitDraft("QUEUE", true);
        return;

      case "reasoning":
        draft.value = "";
        await handleReasoningSlashCommand(route.argument);
        return;

      case "model":
        draft.value = "";
        if (!route.argument.trim()) {
          await openModelPicker();
        } else {
          await performModelSwitch(route.argument);
        }
        return;

      case "btw":
        draft.value = "";
        await submitBtwQuestion(route.argument);
        return;

      case "update":
        draft.value = "";
        openUpdateConfirm();
        return;

      case "compress":
        draft.value = "";
        await compressSession(route.focusTopic);
        return;

      case "fork":
        draft.value = "";
        await forkCurrentSession(route.name);
        return;

      case "undo": {
        const countToken = route.count.trim().split(/\s+/, 1)[0] ?? "";
        const turns = /^[+-]?\d+$/.test(countToken) ? Number(countToken) : Number.NaN;
        if (Number.isFinite(turns) && turns > 1 && !window.confirm(`Undo the last ${turns} turns? This rewrites the server conversation history.`)) return;
        draft.value = "";
        await executeSlashCommand(original, 0, true);
        await Promise.all([refreshTranscript(), loadSessions()]);
        return;
      }

      case "queue-management":
        addAssistantSegment(`/queue ${route.verb} is not supported by the web gateway port yet. Use /queue <prompt> to queue a message.`);
        draft.value = "";
        return;

      case "unsupported-special":
        addAssistantSegment(`${route.name} has a dedicated Android RPC/REST handler that has not been ported to the web client. It was not sent as a generic slash command.`);
        draft.value = "";
        return;

      case "dispatch":
        draft.value = "";
        await executeSlashCommand(original);
        return;
    }
  } catch (cause) {
    if (!draft.value) draft.value = original;
    error.value = cause instanceof Error ? cause.message : "Slash command failed.";
  }
}

async function queuePrompt(): Promise<void> {
  await handleComposerSubmit("QUEUE");
}

async function send(): Promise<void> {
  await handleComposerSubmit(busySendMode.value);
}


const MAX_VOICE_NOTE_DURATION_MS = 120_000;
const MIN_VOICE_NOTE_DURATION_MS = 500;
const MAX_VOICE_NOTE_BYTES = 25 * 1024 * 1024;

function stopDictation(discard = false): void {
  const recognition = speechRecognition;
  if (!recognition) return;
  discardDictation = discard;
  try {
    if (discard) recognition.abort();
    else recognition.stop();
  } catch {
    speechRecognition = null;
    dictating.value = false;
    dictationText = "";
  }
}

function startDictation(): void {
  if (dictating.value || voiceRecording.value || voiceTranscribing.value) return;
  dictationError.value = "";
  voiceNotice.value = "";
  const Recognition = getSpeechRecognitionConstructor();
  if (!Recognition) {
    dictationError.value = "Speech dictation is not supported by this browser. Try a Chromium-based browser or use Record voice note.";
    return;
  }
  const recognition = new Recognition();
  speechRecognition = recognition;
  dictationText = "";
  discardDictation = false;
  recognition.continuous = false;
  recognition.interimResults = false;
  recognition.lang = navigator.language || "en-US";
  recognition.onresult = event => {
    for (let index = event.resultIndex; index < event.results.length; index += 1) {
      const result = event.results[index];
      if (result?.isFinal) dictationText += result[0]?.transcript ?? "";
    }
  };
  recognition.onerror = event => {
    const messages: Record<string, string> = {
      "not-allowed": "Microphone permission was denied for speech dictation.",
      "service-not-allowed": "The browser speech service is not allowed.",
      "no-speech": "No speech was detected.",
      "network": "The browser speech recognition service is unavailable because of a network error."
    };
    dictationError.value = messages[event.error] ?? "Speech dictation failed: " + event.error;
  };
  recognition.onend = () => {
    const text = dictationText.trim();
    const discard = discardDictation || chatDisposed;
    speechRecognition = null;
    dictating.value = false;
    dictationText = "";
    discardDictation = false;
    if (!discard && text) {
      draft.value = appendSpeechDraft(draft.value, text);
      voiceNotice.value = "Speech added to the draft. Review it before sending.";
    }
  };
  try {
    recognition.start();
    dictating.value = true;
    voiceNotice.value = "Listening… speech recognition is provided by your browser and may use its configured service.";
  } catch (cause) {
    speechRecognition = null;
    dictating.value = false;
    dictationError.value = cause instanceof Error ? cause.message : "Could not start speech dictation.";
  }
}

function stopVoiceLevelMeter(): void {
  if (voiceMeterTimer) clearInterval(voiceMeterTimer);
  voiceMeterTimer = null;
  const context = voiceAudioContext;
  voiceAudioContext = null;
  voiceAnalyser = null;
  if (context && context.state !== "closed") void context.close().catch(() => undefined);
  voiceLevels.value = Array(14).fill(0);
}

function startVoiceLevelMeter(stream: MediaStream): void {
  if (typeof AudioContext === "undefined") return;
  try {
    const context = new AudioContext();
    const analyser = context.createAnalyser();
    analyser.fftSize = 256;
    context.createMediaStreamSource(stream).connect(analyser);
    const samples = new Uint8Array(analyser.fftSize);
    voiceAudioContext = context;
    voiceAnalyser = analyser;
    void context.resume().catch(() => undefined);
    voiceMeterTimer = setInterval(() => {
      if (!voiceAnalyser) return;
      voiceAnalyser.getByteTimeDomainData(samples);
      voiceLevels.value = appendMicLevel(voiceLevels.value, normalizeMicLevel(samples), 14);
    }, 60);
  } catch {
    stopVoiceLevelMeter();
  }
}

function stopVoiceTimers(): void {
  if (voiceMaxDurationTimer) clearTimeout(voiceMaxDurationTimer);
  if (voiceElapsedTimer) clearInterval(voiceElapsedTimer);
  voiceMaxDurationTimer = null;
  voiceElapsedTimer = null;
  if (voiceMeterTimer) clearInterval(voiceMeterTimer);
  voiceMeterTimer = null;
}

function releaseVoiceStream(): void {
  stopVoiceLevelMeter();
  voiceStream?.getTracks().forEach(track => track.stop());
  voiceStream = null;
}

function readAudioDataUrl(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onerror = () => reject(reader.error ?? new Error("Could not read the voice recording."));
    reader.onload = () => {
      if (typeof reader.result !== "string" || !reader.result.startsWith("data:")) {
        reject(new Error("The browser returned an invalid audio recording."));
        return;
      }
      resolve(reader.result);
    };
    reader.readAsDataURL(blob);
  });
}

function stopVoiceRecording(discard = false): void {
  if (!voiceRecorder) return;
  discardVoiceRecording = discard;
  stopVoiceTimers();
  if (voiceRecorder.state !== "inactive") {
    try { voiceRecorder.stop(); }
    catch {
      voiceRecorder = null;
      voiceRecording.value = false;
      voiceChunks = [];
      resetVoiceHoldState();
      releaseVoiceStream();
    }
  }
}

function resetVoiceHoldState(): void {
  if (voiceHoldArmTimer) clearTimeout(voiceHoldArmTimer);
  voiceHoldArmTimer = null;
  voiceHoldPointerId = null;
  voiceHoldArmed = false;
  voiceHoldStartPending = false;
  voiceHoldReleasePending = false;
  voiceHoldCancelPending = false;
  voiceHoldLocked.value = false;
  voiceHoldHint.value = "";
  voiceHoldProgress.value = 1;
}
function beginVoiceHold(event: PointerEvent): void {
  if (event.pointerType === "mouse" && event.button !== 0) return;
  if (!props.audioService || sending.value || voiceRecording.value || voiceTranscribing.value || dictating.value) return;
  event.preventDefault();
  voiceHoldPointerId = event.pointerId;
  voiceHoldStartX = event.clientX;
  voiceHoldStartY = event.clientY;
  voiceHoldArmed = false;
  voiceHoldStartPending = false;
  voiceHoldReleasePending = false;
  voiceHoldCancelPending = false;
  voiceHoldLocked.value = false;
  voiceHoldProgress.value = 1;
  voiceHoldHint.value = "Hold to record…";
  try { (event.currentTarget as HTMLElement).setPointerCapture(event.pointerId); } catch { /* capture may be unavailable */ }
  voiceHoldArmTimer = setTimeout(() => {
    voiceHoldArmTimer = null;
    if (voiceHoldPointerId !== event.pointerId || voiceHoldCancelPending) return;
    voiceHoldArmed = true;
    voiceHoldStartPending = true;
    voiceHoldHint.value = "Release to transcribe · slide up to lock";
    void startVoiceRecording().finally(() => {
      voiceHoldStartPending = false;
      if (voiceHoldCancelPending) {
        if (voiceRecording.value) stopVoiceRecording(true);
        else resetVoiceHoldState();
      } else if (voiceHoldReleasePending && !voiceHoldLocked.value) {
        if (voiceRecording.value) stopVoiceRecording();
        else resetVoiceHoldState();
      }
    });
  }, VOICE_HOLD_ARM_MS);
}
function moveVoiceHold(event: PointerEvent): void {
  if (voiceHoldPointerId !== event.pointerId || voiceHoldLocked.value || voiceHoldCancelPending) return;
  const deltaX = event.clientX - voiceHoldStartX;
  const deltaY = event.clientY - voiceHoldStartY;
  const action = classifyVoiceHoldMove(deltaX, deltaY);
  if (!voiceHoldArmed) {
    if (action === "cancel") resetVoiceHoldState();
    return;
  }
  if (action === "lock") {
    voiceHoldLocked.value = true;
    voiceHoldProgress.value = 1;
    voiceHoldHint.value = "Recording locked · stop or cancel when ready";
    return;
  }
  if (action === "cancel") {
    voiceHoldCancelPending = true;
    voiceHoldProgress.value = 0;
    voiceHoldHint.value = "Cancelling recording…";
    if (voiceRecording.value) stopVoiceRecording(true);
    else if (!voiceHoldStartPending) resetVoiceHoldState();
    return;
  }
  voiceHoldProgress.value = voiceHoldCancelProgress(deltaX);
}
function endVoiceHold(event: PointerEvent): void {
  if (voiceHoldPointerId !== event.pointerId) return;
  try {
    const target = event.currentTarget as HTMLElement;
    if (target.hasPointerCapture(event.pointerId)) target.releasePointerCapture(event.pointerId);
  } catch { /* capture may already have been released */ }
  voiceHoldPointerId = null;
  if (!voiceHoldArmed) {
    resetVoiceHoldState();
    void startDictation();
    return;
  }
  if (voiceHoldCancelPending) {
    if (voiceHoldStartPending) voiceHoldReleasePending = true;
    else if (voiceRecording.value) stopVoiceRecording(true);
    else resetVoiceHoldState();
    return;
  }
  if (voiceHoldLocked.value) return;
  if (voiceHoldStartPending) {
    voiceHoldReleasePending = true;
    return;
  }
  if (voiceRecording.value) stopVoiceRecording();
  else resetVoiceHoldState();
}
function cancelVoiceHold(event: PointerEvent): void {
  if (voiceHoldPointerId !== event.pointerId) return;
  voiceHoldPointerId = null;
  if (voiceHoldArmTimer) clearTimeout(voiceHoldArmTimer);
  voiceHoldArmTimer = null;
  if (!voiceHoldArmed) {
    resetVoiceHoldState();
    return;
  }
  voiceHoldCancelPending = true;
  if (voiceHoldStartPending) voiceHoldReleasePending = true;
  else if (voiceRecording.value) stopVoiceRecording(true);
  else resetVoiceHoldState();
}
function handleVoiceButtonClick(event: MouseEvent): void {
  // Pointer clicks are handled by the hold gesture. Keep click support for
  // keyboard and assistive-technology activation.
  if (event.detail !== 0) return;
  if (voiceRecording.value) stopVoiceRecording();
  else void startVoiceRecording();
}

async function startVoiceRecording(): Promise<void> {
  const audioService = props.audioService;
  if (!audioService || voiceRecording.value || voiceTranscribing.value) return;
  voiceError.value = "";
  voiceNotice.value = "";
  if (!navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === "undefined") {
    voiceError.value = "This browser does not support microphone recording. Use a current browser with MediaRecorder and microphone access.";
    return;
  }
  try {
    voiceStream = await navigator.mediaDevices.getUserMedia({ audio: { channelCount: 1 } });
    if (chatDisposed) { releaseVoiceStream(); return; }
    const mimeCandidates = ["audio/webm;codecs=opus", "audio/ogg;codecs=opus", "audio/mp4"];
    const mimeType = mimeCandidates.find(candidate => MediaRecorder.isTypeSupported(candidate));
    voiceRecorder = new MediaRecorder(voiceStream, mimeType ? { mimeType } : undefined);
    voiceChunks = [];
    discardVoiceRecording = false;
    voiceStartedAt = Date.now();
    voiceElapsedSeconds.value = 0;
    voiceLevels.value = Array(14).fill(0);
    voiceRecorder.ondataavailable = event => {
      if (event.data.size > 0) voiceChunks.push(event.data);
    };
    voiceRecorder.onerror = () => {
      voiceError.value = "The microphone recording failed.";
      stopVoiceRecording(true);
    };
    voiceRecorder.onstop = async () => {
      const recorder = voiceRecorder;
      const chunks = voiceChunks;
      const duration = Date.now() - voiceStartedAt;
      const discard = discardVoiceRecording || chatDisposed;
      voiceRecorder = null;
      voiceChunks = [];
      voiceRecording.value = false;
      resetVoiceHoldState();
      releaseVoiceStream();
      stopVoiceTimers();
      if (discard) return;
      if (duration < MIN_VOICE_NOTE_DURATION_MS) {
        voiceNotice.value = "Recording was too short and has been discarded.";
        return;
      }
      const blob = new Blob(chunks, { type: recorder?.mimeType || "audio/webm" });
      if (!blob.size) {
        voiceError.value = "The browser produced an empty audio recording.";
        return;
      }
      if (blob.size > MAX_VOICE_NOTE_BYTES) {
        voiceError.value = "The recording exceeds the 25 MiB transcription limit.";
        return;
      }
      if (!audioService) {
        voiceError.value = "Audio transcription is unavailable until the dashboard connection is restored.";
        return;
      }
      voiceTranscribing.value = true;
      voiceError.value = "";
      voiceNotice.value = "Transcribing voice note with the active Hermes profile…";
      try {
        const dataUrl = await readAudioDataUrl(blob);
        const result = await audioService.transcribeAudio(dataUrl, blob.type || "audio/webm");
        if (result.ok !== true) throw new Error("Hermes could not transcribe this recording.");
        const text = result.transcript?.trim() ?? "";
        if (!text) {
          voiceNotice.value = "No speech was detected in the recording.";
        } else {
          draft.value = draft.value.trim() ? draft.value.trim() + "\n" + text : text;
          voiceNotice.value = result.provider ? "Voice note transcribed by " + result.provider + ". Review the text before sending." : "Voice note transcribed. Review the text before sending.";
        }
      } catch (cause) {
        voiceError.value = cause instanceof Error ? cause.message : "Voice transcription failed.";
        voiceNotice.value = "";
      } finally {
        voiceTranscribing.value = false;
      }
    };
    voiceRecorder.start(250);
    startVoiceLevelMeter(voiceStream);
    voiceRecording.value = true;
    voiceElapsedTimer = setInterval(() => {
      voiceElapsedSeconds.value = Math.floor((Date.now() - voiceStartedAt) / 1000);
    }, 250);
    voiceMaxDurationTimer = setTimeout(() => stopVoiceRecording(), MAX_VOICE_NOTE_DURATION_MS);
    voiceNotice.value = "Recording… select Stop & transcribe when finished.";
  } catch (cause) {
    releaseVoiceStream();
    voiceRecorder = null;
    voiceRecording.value = false;
    voiceError.value = cause instanceof Error ? cause.message : "Microphone permission was denied or the device is unavailable.";
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function clearApprovalPrompts(): void {
  approvalPrompts.value = [];
  approvalBusyKey.value = null;
  approvalDenyReason.value = "";
  approvalAlwaysConfirmKey.value = null;
}

function approvalPromptFromEvent(event: ParsedGatewayEvent): ApprovalPrompt | null {
  if (event.type !== "approval.request" || !event.choices?.length) return null;
  return {
    key: event.serverRequestId ?? event.requestId ?? "approval-local-" + (++nextApprovalPromptKey),
    sessionId: event.sessionId, requestId: event.requestId ?? null, serverRequestId: event.serverRequestId ?? null,
    command: event.command ?? null, description: event.description ?? null, choices: event.choices,
    kind: event.approvalKind ?? "command", path: event.path ?? null, access: event.access ?? null,
    host: event.host ?? null, label: event.label ?? null, risk: event.approvalRisk ?? null
  };
}

function surfaceApprovalEvent(event: ParsedGatewayEvent): void {
  const prompt = approvalPromptFromEvent(event);
  if (!prompt) return;
  const duplicate = approvalPrompts.value.some(item =>
    (prompt.serverRequestId && item.serverRequestId === prompt.serverRequestId) ||
    (prompt.requestId && item.requestId === prompt.requestId)
  );
  if (duplicate) return;
  approvalPrompts.value = [...approvalPrompts.value, prompt];
  if (!prompt.serverRequestId && prompt.requestId && prompt.sessionId) {
    void props.gateway.sendRpc(mobileGatewayMethods.APPROVAL_RECEIVED, {
      session_id: prompt.sessionId, request_id: prompt.requestId
    }).catch(() => undefined);
  }
}

async function replayPendingApprovals(sessionId: string): Promise<void> {
  if (!sessionId || props.gateway.status !== "ready") return;
  try {
    const result = await props.gateway.sendRpc<unknown>(mobileGatewayMethods.APPROVAL_PENDING, { session_id: sessionId });
    if (!isRecord(result) || !Array.isArray(result.approvals)) return;
    for (const entry of result.approvals) {
      if (!isRecord(entry)) continue;
      const event = parseGatewayEvent({ type: "approval.request", session_id: sessionId, payload: entry });
      if (event) { surfaceApprovalEvent(event); break; }
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not replay pending approvals.";
  }
}

function requestAlwaysApproval(prompt: ApprovalPrompt): void {
  approvalAlwaysConfirmKey.value = prompt.key;
}

function markClarifySettled(id: string | null | undefined): void {
  if (!id) return;
  settledClarifyIds.delete(id);
  settledClarifyIds.add(id);
  while (settledClarifyIds.size > 256) {
    const oldest = settledClarifyIds.values().next().value as string | undefined;
    if (!oldest) break;
    settledClarifyIds.delete(oldest);
  }
}

function clearClarifyPrompt(settled = false): void {
  const active = clarifyPrompt.value;
  if (settled && active) {
    markClarifySettled(active.clarifyId);
    markClarifySettled(active.serverRequestId);
  }
  clarifyRequestGeneration += 1;
  clarifyPrompt.value = null;
  clarifyAnswers.value = {};
  clarifyBusy.value = false;
  clarifyError.value = "";
}

function surfaceClarifyEvent(event: ParsedGatewayEvent): void {
  const id = event.clarifyId ?? null;
  const requestIds = [id, event.serverRequestId ?? null].filter((value): value is string => Boolean(value));
  if (requestIds.some(value => settledClarifyIds.has(value) || submittingClarifyIds.has(value))) return;
  const prompt: ClarifyPromptState = {
    sessionId: event.sessionId,
    clarifyId: id,
    question: event.question ?? "",
    choices: event.choices ?? [],
    questionId: event.questionId ?? null,
    multiSelect: event.multiSelect === true,
    questions: event.questions ?? [],
    serverRequestId: event.serverRequestId ?? null,
    executionGeneration: event.executionGeneration ?? null,
    lockedAnswers: event.lockedAnswers ?? {}
  };
  const activePrompt = clarifyPrompt.value;
  const isSameRequest = Boolean(activePrompt && (
    (id && activePrompt.clarifyId === id) ||
    (prompt.serverRequestId && activePrompt.serverRequestId === prompt.serverRequestId)
  ));
  if (isSameRequest && activePrompt) {
    clarifyPrompt.value = {
      ...prompt,
      lockedAnswers: { ...activePrompt.lockedAnswers, ...prompt.lockedAnswers }
    };
    return;
  }
  if (activePrompt) {
    markClarifySettled(activePrompt.clarifyId);
    markClarifySettled(activePrompt.serverRequestId);
  }
  const resolved = prompt.questions.length > 0
    ? prompt.questions
    : [{ qid: prompt.questionId || "q0", question: prompt.question, choices: prompt.choices, multiSelect: prompt.multiSelect }];
  if (!resolved.some(question => question.question.trim() || question.choices.length > 0)) return;
  clarifyRequestGeneration += 1;
  clarifyPrompt.value = prompt;
  clarifyAnswers.value = Object.fromEntries(resolved.map(question => [
    question.qid,
    { selected: [], custom: "" }
  ]));
  clarifyError.value = "";
}

function toggleClarifyChoice(qid: string, choice: string, multiSelect: boolean): void {
  const current = clarifyAnswers.value[qid] ?? { selected: [], custom: "" };
  const selected = current.selected.includes(choice)
    ? current.selected.filter(item => item !== choice)
    : multiSelect ? [...current.selected, choice] : [choice];
  clarifyAnswers.value = { ...clarifyAnswers.value, [qid]: { ...current, selected } };
}

function setClarifyCustom(qid: string, event: Event): void {
  const value = (event.target as HTMLInputElement | null)?.value ?? "";
  const current = clarifyAnswers.value[qid] ?? { selected: [], custom: "" };
  clarifyAnswers.value = { ...clarifyAnswers.value, [qid]: { ...current, custom: value } };
}

function dismissClarifyPrompt(): void {
  clearClarifyPrompt(true);
  notice.value = "Clarification dismissed.";
}

async function submitClarifyResponse(): Promise<void> {
  const prompt = clarifyPrompt.value;
  if (!prompt || clarifyBusy.value || !canSubmitClarify.value) return;
  const sessionId = prompt.sessionId || runtimeSessionId.value;
  if (!sessionId) {
    clarifyError.value = "The clarification is not linked to an active session.";
    return;
  }
  const generation = ++clarifyRequestGeneration;
  const scope = props.scope;
  const requestId = prompt.clarifyId;
  const requestIds = [prompt.clarifyId, prompt.serverRequestId].filter((value): value is string => Boolean(value));
  const batchKey = prompt.serverRequestId ? `${scope}|${sessionId}|${prompt.serverRequestId}` : null;
  if (requestIds.some(value => settledClarifyIds.has(value) || submittingClarifyIds.has(value))) return;
  if (batchKey && inFlightClarifyBatches.has(batchKey)) return;
  requestIds.forEach(value => submittingClarifyIds.add(value));
  if (batchKey) inFlightClarifyBatches.add(batchKey);
  clarifyBusy.value = true;
  clarifyError.value = "";

  const answers: Record<string, string> = {};
  for (const question of activeClarifyQuestions.value) {
    const draft = clarifyAnswers.value[question.qid] ?? { selected: [], custom: "" };
    answers[question.qid] = combineClarifyAnswer(draft.selected, draft.custom);
  }
  const questions = activeClarifyQuestions.value;
  const isBatchPayload = prompt.questions.length > 0;
  const isCurrent = (): boolean =>
    generation === clarifyRequestGeneration &&
    runtimeSessionId.value === sessionId &&
    props.scope === scope &&
    requestIds.every(value => !settledClarifyIds.has(value));

  try {
    if (prompt.serverRequestId && props.gateway.capabilities.canonicalClarifyBatch && isBatchPayload) {
      let card: ClarifyPromptState = prompt;
      let lastRemaining: string[] | null = null;
      let callsMade = 0;
      const finalAnswers: Record<string, string> = { ...prompt.lockedAnswers };
      for (const [qid, answer] of Object.entries(answers)) {
        if (answer.trim()) finalAnswers[qid] = answer.trim();
      }

      for (const question of prompt.questions) {
        if (!isCurrent()) return;
        const existingLocked = card.lockedAnswers[question.qid];
        const rawAnswer = finalAnswers[question.qid];
        const hasNewNonBlank = Boolean(answers[question.qid]?.trim());
        if (existingLocked !== undefined && (!hasNewNonBlank || rawAnswer === existingLocked)) continue;

        callsMade += 1;
        const result = await props.gateway.sendRpc<{ status?: string; remaining?: string[] }>(
          mobileGatewayMethods.CLARIFY_LOCK,
          {
            request_id: prompt.serverRequestId,
            question_id: question.qid,
            answer: rawAnswer ?? null
          }
        );
        if (!isCurrent()) return;
        if (result.status === "expired") {
          clearClarifyPrompt(true);
          notice.value = "Clarification request expired.";
          return;
        }
        if (result.status !== "ok") throw new Error("The gateway returned an unexpected clarify.lock response.");
        lastRemaining = Array.isArray(result.remaining) ? result.remaining : null;
        card = {
          ...card,
          lockedAnswers: { ...card.lockedAnswers, [question.qid]: rawAnswer ?? "" }
        };
        clarifyPrompt.value = card;
      }

      if (lastRemaining?.length) {
        clarifyError.value = `Questions still remaining: ${lastRemaining.join(", ")}`;
        return;
      }

      if (callsMade === 0 && prompt.questions[0]) {
        const probe = await props.gateway.sendRpc<{ status?: string; remaining?: string[] }>(
          mobileGatewayMethods.CLARIFY_LOCK,
          {
            request_id: prompt.serverRequestId,
            question_id: prompt.questions[0].qid,
            answer: finalAnswers[prompt.questions[0].qid] ?? null
          }
        );
        if (!isCurrent()) return;
        if (probe.status === "expired") {
          clearClarifyPrompt(true);
          notice.value = "Clarification request expired.";
          return;
        }
        if (probe.status !== "ok") throw new Error("The gateway could not confirm the clarification state.");
        if (probe.remaining?.length) {
          clarifyError.value = `Questions still remaining: ${probe.remaining.join(", ")}`;
          return;
        }
      }
    } else if (prompt.serverRequestId) {
      const finalAnswers: Record<string, string> = { ...prompt.lockedAnswers };
      for (const [qid, answer] of Object.entries(answers)) {
        if (answer.trim()) finalAnswers[qid] = answer.trim();
      }
      props.gateway.respondToServerRequest(
        prompt.serverRequestId,
        isBatchPayload ? { answers: finalAnswers } : { answer: Object.values(answers)[0] ?? "" }
      );
    } else if (isBatchPayload) {
      for (const [qid, answer] of buildLegacyClarifyBatchResponses(prompt.questions, answers, prompt.lockedAnswers)) {
        if (!isCurrent()) return;
        await props.gateway.sendRpc(
          mobileGatewayMethods.CLARIFY_RESPOND,
          legacyClarifyRespondParams(sessionId, prompt, answer, qid)
        );
        if (!isCurrent()) return;
        if (answer) {
          const updated = {
            ...prompt,
            lockedAnswers: { ...prompt.lockedAnswers, [qid]: answer }
          };
          if (clarifyPrompt.value?.clarifyId === prompt.clarifyId) clarifyPrompt.value = updated;
        }
      }
    } else {
      const question = questions[0];
      const answer = question ? answers[question.qid] ?? "" : Object.values(answers)[0] ?? "";
      const canonical = canonicalClarifyRespondParams(sessionId, prompt, answer);
      const params = canonical ?? legacyClarifyRespondParams(sessionId, prompt, answer, prompt.questionId);
      await props.gateway.sendRpc(mobileGatewayMethods.CLARIFY_RESPOND, params);
    }

    if (!isCurrent()) return;
    clearClarifyPrompt(true);
    serverRunning.value = true;
    notice.value = "Clarification response submitted.";
    void refreshTranscript();
  } catch (cause) {
    if (isCurrent()) clarifyError.value = cause instanceof Error ? cause.message : "Could not submit the clarification.";
  } finally {
    requestIds.forEach(value => submittingClarifyIds.delete(value));
    if (batchKey) inFlightClarifyBatches.delete(batchKey);
    if (generation === clarifyRequestGeneration) clarifyBusy.value = false;
  }
}

async function respondToApproval(prompt: ApprovalPrompt, choice: string, reason = ""): Promise<void> {
  const sessionId = prompt.sessionId || runtimeSessionId.value;
  if (!sessionId || approvalBusyKey.value) return;
  const denyReason = choice === "deny" && prompt.kind !== "command" ? reason.trim() : "";
  approvalBusyKey.value = prompt.key;
  approvalPrompts.value = approvalPrompts.value.filter(item => item.key !== prompt.key);
  approvalAlwaysConfirmKey.value = null;
  approvalDenyReason.value = "";
  const params: Record<string, unknown> = { session_id: sessionId, choice, all: false };
  if (prompt.requestId) params.request_id = prompt.requestId;
  if (denyReason) params.reason = denyReason;
  try {
    if (prompt.serverRequestId) {
      props.gateway.respondToServerRequest(prompt.serverRequestId, { choice, all: false, ...(denyReason ? { reason: denyReason } : {}) });
    } else {
      await props.gateway.sendRpc(mobileGatewayMethods.APPROVAL_RESPOND, params);
    }
    notice.value = "Approval response submitted.";
    if (!prompt.serverRequestId) await replayPendingApprovals(sessionId);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not submit approval response.";
    if (runtimeSessionId.value === sessionId) approvalPrompts.value = [...approvalPrompts.value, prompt];
  } finally {
    approvalBusyKey.value = null;
  }
}

async function confirmAlwaysApproval(): Promise<void> {
  const prompt = approvalPrompts.value.find(item => item.key === approvalAlwaysConfirmKey.value);
  if (prompt) await respondToApproval(prompt, "always");
}

function clearVaultPrompts(): void {
  vaultUnlockPrompt.value = null;
  vaultSaveLoginPrompt.value = null;
  vaultCodePrompt.value = null;
  vaultUnlockPassword.value = "";
  vaultSaveIdentifier.value = "";
  vaultSavePassword.value = "";
  vaultCodeValue.value = "";
  vaultPromptBusy.value = false;
}

function clearCredentialPrompts(): void {
  sudoPrompt.value = null;
  secretPrompt.value = null;
  sudoPassword.value = "";
  secretValue.value = "";
  credentialPromptBusy.value = false;
}

async function respondToVaultPrompt(
  prompt: VaultPrompt,
  method: typeof mobileGatewayMethods.VAULT_UNLOCK_RESPOND | typeof mobileGatewayMethods.VAULT_SAVE_LOGIN_RESPOND | typeof mobileGatewayMethods.VAULT_CODE_RESPOND,
  field: "password" | "login" | "code",
  wireValue: string,
  resultValue: string
): Promise<void> {
  const sessionId = prompt.sessionId || runtimeSessionId.value;
  if (!sessionId || vaultPromptBusy.value) return;
  const params: Record<string, unknown> = { session_id: sessionId, [field]: wireValue };
  if (prompt.requestId) params.request_id = prompt.requestId;
  vaultPromptBusy.value = true;
  try {
    if (prompt.serverRequestId) {
      props.gateway.respondToServerRequest(prompt.serverRequestId, { value: resultValue });
    } else {
      await props.gateway.sendRpc(method, params);
    }
    notice.value = field === "login" && wireValue ? "Credential save response sent." : field === "password" && wireValue ? "Vault unlock response sent." : field === "code" && wireValue ? "Verification code response sent." : "Vault prompt dismissed.";
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not respond to the credential-vault prompt.";
  } finally {
    vaultPromptBusy.value = false;
  }
}

async function respondToCredentialPrompt(
  prompt: VaultPrompt,
  method: typeof mobileGatewayMethods.SUDO_RESPOND | typeof mobileGatewayMethods.SECRET_RESPOND,
  field: "password" | "value",
  value: string
): Promise<void> {
  const sessionId = prompt.sessionId || runtimeSessionId.value;
  if (!sessionId || credentialPromptBusy.value) return;
  const params: Record<string, unknown> = { session_id: sessionId, [field]: value };
  if (prompt.requestId) params.request_id = prompt.requestId;
  credentialPromptBusy.value = true;
  try {
    if (prompt.serverRequestId) {
      props.gateway.respondToServerRequest(prompt.serverRequestId, { value });
    } else {
      await props.gateway.sendRpc(method, params);
    }
    notice.value = value ? "Credential response sent." : "Credential prompt dismissed.";
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not respond to the credential prompt.";
  } finally {
    credentialPromptBusy.value = false;
  }
}

async function submitSudo(): Promise<void> {
  const prompt = sudoPrompt.value;
  const password = sudoPassword.value;
  if (!prompt || !password.trim()) return;
  sudoPrompt.value = null;
  sudoPassword.value = "";
  await respondToCredentialPrompt(prompt, mobileGatewayMethods.SUDO_RESPOND, "password", password);
}

async function dismissSudo(): Promise<void> {
  const prompt = sudoPrompt.value;
  if (!prompt) return;
  sudoPrompt.value = null;
  sudoPassword.value = "";
  await respondToCredentialPrompt(prompt, mobileGatewayMethods.SUDO_RESPOND, "password", "");
}

async function submitSecret(): Promise<void> {
  const prompt = secretPrompt.value;
  const value = secretValue.value;
  if (!prompt || !value.trim()) return;
  secretPrompt.value = null;
  secretValue.value = "";
  await respondToCredentialPrompt(prompt, mobileGatewayMethods.SECRET_RESPOND, "value", value);
}

async function dismissSecret(): Promise<void> {
  const prompt = secretPrompt.value;
  if (!prompt) return;
  secretPrompt.value = null;
  secretValue.value = "";
  await respondToCredentialPrompt(prompt, mobileGatewayMethods.SECRET_RESPOND, "value", "");
}

async function submitVaultUnlock(): Promise<void> {
  const prompt = vaultUnlockPrompt.value;
  const secret = vaultUnlockPassword.value;
  if (!prompt || !secret.trim()) return;
  vaultUnlockPrompt.value = null;
  vaultUnlockPassword.value = "";
  await respondToVaultPrompt(prompt, mobileGatewayMethods.VAULT_UNLOCK_RESPOND, "password", secret, secret);
}

async function dismissVaultUnlock(): Promise<void> {
  const prompt = vaultUnlockPrompt.value;
  if (!prompt) return;
  vaultUnlockPrompt.value = null;
  vaultUnlockPassword.value = "";
  await respondToVaultPrompt(prompt, mobileGatewayMethods.VAULT_UNLOCK_RESPOND, "password", "", "");
}

async function submitVaultSaveLogin(): Promise<void> {
  const prompt = vaultSaveLoginPrompt.value;
  const identifier = vaultSaveIdentifier.value.trim();
  const secret = vaultSavePassword.value;
  if (!prompt || !identifier || !secret) return;
  const login = JSON.stringify({ identifier, password: secret });
  vaultSaveLoginPrompt.value = null;
  vaultSaveIdentifier.value = "";
  vaultSavePassword.value = "";
  await respondToVaultPrompt(prompt, mobileGatewayMethods.VAULT_SAVE_LOGIN_RESPOND, "login", login, login);
}

async function dismissVaultSaveLogin(): Promise<void> {
  const prompt = vaultSaveLoginPrompt.value;
  if (!prompt) return;
  vaultSaveLoginPrompt.value = null;
  vaultSaveIdentifier.value = "";
  vaultSavePassword.value = "";
  await respondToVaultPrompt(prompt, mobileGatewayMethods.VAULT_SAVE_LOGIN_RESPOND, "login", "", "");
}

async function submitVaultCode(): Promise<void> {
  const prompt = vaultCodePrompt.value;
  const code = vaultCodeValue.value.trim();
  if (!prompt || !code) return;
  vaultCodePrompt.value = null;
  vaultCodeValue.value = "";
  await respondToVaultPrompt(prompt, mobileGatewayMethods.VAULT_CODE_RESPOND, "code", code, code);
}

async function dismissVaultCode(): Promise<void> {
  const prompt = vaultCodePrompt.value;
  if (!prompt) return;
  vaultCodePrompt.value = null;
  vaultCodeValue.value = "";
  await respondToVaultPrompt(prompt, mobileGatewayMethods.VAULT_CODE_RESPOND, "code", "", "");
}

function projectionPluginSummary(card: NonNullable<ChatLocalProjection["pluginCard"]>): string {
  return [card.directiveName, ...Object.entries(card.directiveAttrs).map(([key, value]) => key + "=" + value)]
    .filter(Boolean).join(" · ");
}

async function restoreLocalProjections(sessionId: string): Promise<void> {
  const generation = ++projectionLoadGeneration;
  try {
    const rows = await localProjectionStore.load(sessionId);
    if (generation !== projectionLoadGeneration || !runtimeSessionId.value ||
      (selectedSessionId.value || runtimeSessionId.value) !== sessionId) return;
    for (const row of rows) {
      if (liveRows.value.some((live) => live.id === row.id)) continue;
      const restoredRow = {
        id: row.id,
        role: "system" as const,
        content: row.content,
        status: row.status,
        createdAt: row.createdAt,
        ...(row.pluginCard ? {
          pluginCard: row.pluginCard,
          pluginCardSummary: projectionPluginSummary(row.pluginCard)
        } : {})
      };
      const insertAt = liveRows.value.findIndex((live) =>
        live.createdAt !== undefined && live.createdAt > row.createdAt
      );
      if (insertAt >= 0) liveRows.value.splice(insertAt, 0, restoredRow);
      else liveRows.value.push(restoredRow);
    }
  } catch {
    if (generation === projectionLoadGeneration && runtimeSessionId.value &&
      (selectedSessionId.value || runtimeSessionId.value) === sessionId) {
      notice.value = "Local chat notices could not be restored from this browser.";
    }
  }
}

function persistLocalProjection(row: ChatLocalProjection): void {
  void localProjectionStore.upsert(row).catch(() => {
    notice.value = "A local chat notice could not be saved in this browser.";
  });
}

function settleContinuingNotice(restoreStopped: boolean): void {
  liveRows.value = liveRows.value.flatMap(row => {
    if (row.role !== "system" || row.content !== CONTINUING_NOTICE) return [row];
    return restoreStopped ? [{ ...row, content: OPERATION_INTERRUPTED_NOTICE }] : [];
  });
  currentTurnNoticeTexts.delete(CONTINUING_NOTICE);
  if (restoreStopped) currentTurnNoticeTexts.add(OPERATION_INTERRUPTED_NOTICE);
}

function appendGatewayNotice(
  text: string | null | undefined,
  persist = true,
  eventSeq?: number | null
): void {
  const normalized = text?.trim();
  if (!normalized || currentTurnNoticeTexts.has(normalized)) return;
  currentTurnNoticeTexts.add(normalized);
  const sessionId = selectedSessionId.value || runtimeSessionId.value;
  const id = persist && sessionId && typeof eventSeq === "number"
    ? "gateway-notice-" + eventSeq
    : nextLiveId();
  const createdAt = Date.now();
  const existing = liveRows.value.findIndex((row) => row.id === id);
  const row = { id, role: "system" as const, content: normalized, status: "Gateway notice", createdAt };
  if (existing >= 0) liveRows.value[existing] = row;
  else liveRows.value.push(row);
  if (persist && sessionId) {
    persistLocalProjection({
      id, sessionId, kind: "gateway_notice", content: normalized, status: "Gateway notice", createdAt
    });
  }
}

function reduceCurrentSessionAuxiliaryEvent(
  event: Parameters<typeof reduceChatAuxiliaryEvent>[1]
): void {
  const sessionId = runtimeSessionId.value;
  if (!sessionId) return;
  const currentModel = modelPickerCurrent.value ??
    (typeof auxiliary.value.usage.model === "string" ? auxiliary.value.usage.model : null);
  auxiliary.value = reduceChatAuxiliaryEvent(
    auxiliary.value,
    event,
    sessionId,
    Date.now(),
    currentModel,
    canApplyUsageModelUpdate(modelPickerBusy.value, activeTurnModelGeneration, modelGeneration)
  );
  // Android accepts model/context updates only from the active model generation;
  // usage counters still merge when an older turn reports its final snapshot.
  const resolvedModel = auxiliary.value.usage.model;
  if (!modelPickerBusy.value && typeof resolvedModel === "string" && resolvedModel.trim()) {
    modelPickerCurrent.value = resolvedModel;
  }
}

function handleGatewayEvent(event: ParsedGatewayEvent): void {
  const isGlobalEvent = event.type === "background.complete" || event.type === "session.updated" || event.type === "session.title" || event.type === "session.reclaimed" || (event.type === "error" && !event.sessionId);
  // Android treats sessionless notifications as legacy-compatible current-session events.
  if (!isGlobalEvent && event.sessionId !== null && event.sessionId !== runtimeSessionId.value) return;

  if (runtimeSessionId.value) reduceCurrentSessionAuxiliaryEvent(event);

  if (event.type === "message.start" || event.type === "message.interim" || event.type === "message.complete" || event.type === "message.done" || event.type === "tool.start") {
    streamingController.flushPendingTransition();
  }

  switch (event.type) {
    case "review.summary": {
      const text = event.text?.trim();
      if (text) {
        currentTurnNoticeTexts.add(text);
        const sessionId = selectedSessionId.value || runtimeSessionId.value;
        const id = typeof event.seq === "number" ? "review-summary-" + event.seq : nextLiveId();
        const createdAt = Date.now();
        if (!liveRows.value.some((row) => row.id === id)) {
          liveRows.value.push({ id, role: "system", content: text, status: "Review summary", createdAt });
        }
        if (sessionId) persistLocalProjection({
          id, sessionId, kind: "review_summary", content: text, status: "Review summary", createdAt
        });
      }
      break;
    }
    case "background.complete":
      notice.value = event.label?.trim() ? "Background job finished: " + event.label.trim() : "Background job finished";
      break;

    case "session.updated":
      void loadSessions();
      break;

    case "session.title": {
      const storedId = event.storedSessionId;
      const title = shortSessionTitle(event.title ?? "");
      const knownSessionIds = sessions.value.map(session => session.id);
      if (shouldApplySessionTitle(storedId, title, selectedSessionId.value, knownSessionIds)) {
        if (storedId === selectedSessionId.value) currentSessionTitle.value = title;
        sessions.value = sessions.value.map(session =>
          session.id === storedId ? { ...session, title } : session
        );
      }
      break;
    }

    case "session.reclaimed": {
      if (!isCurrentSessionReclaimed(
        runtimeSessionId.value,
        selectedSessionId.value,
        event.runtimeSessionId,
        event.storedSessionId
      )) break;
      // Fence a late session.resume response so it cannot rebind the reclaimed runtime.
      resumeRequestGeneration += 1;
      activeResumeRequestGeneration = null;
      transcriptRequestGeneration += 1;
      activeTurnEpoch += 1;
      activeMainTurnId = null;
      lastCompletedMainTurnId = null;
      dismissPromptSuggestion();
      turnStartEpoch += 1;
      acceptedTurnStartTarget = null;
      acceptedTurnPending.value = false;
      replyPauseLifecycle.reset();
      runtimeSessionId.value = "";
      resuming.value = false;
      transcriptLoading.value = false;
      serverRunning.value = false;
      stopRequested.value = false;
      notice.value = "";
      error.value = "Live session was reclaimed by the server. Retry to reconnect.";
      break;
    }

    case "error": {
      const message = typeof event.payload?.message === "string"
        ? event.payload.message
        : typeof event.payload?.error === "string" ? event.payload.error : "Unknown gateway error";
      if (serverRunning.value) activeTurnEpoch += 1;
      serverRunning.value = false;
      sending.value = false;
      stopRequested.value = false;
      replyPauseLifecycle.reset();
      streamingController.resetStreaming();
      streamingText.value = "";
      reasoningText.value = "";
      thinkingText.value = "";
      error.value = "Backend error: " + sanitizeReplyErrorDetails(message);
      break;
    }

    case "status.update": {
      const kind = typeof event.payload?.kind === "string" ? event.payload.kind : "";
      const text = typeof event.payload?.text === "string" ? event.payload.text.trim() : "";
      if (kind === "compressing" || kind === "compacting") {
        gatewayCompressing.value = true;
        gatewayCompressionStatus.value = text || "⏳ Compressing context...";
      } else if (kind === "compacted") {
        gatewayCompressing.value = false;
        gatewayCompressionStatus.value = "";
        appendGatewayNotice(text, true, event.seq);
      } else if (kind === "ready") {
        gatewayCompressing.value = false;
        gatewayCompressionStatus.value = "";
      } else if (kind === "goal" || kind === "loop" || kind === "warn" || kind === "fallback") {
        if (!isTitleGenerationFailure(text)) appendGatewayNotice(text, true, event.seq);
      }
      break;
    }
    case "message.reaction":
      if (event.rowId !== null && event.rowId !== undefined) {
        messageReactions.value = { ...messageReactions.value, [event.rowId]: event.reactions ?? [] };
      }
      break;
    case "plugin.card": {
      const pluginId = event.pluginId;
      const cardId = event.cardId;
      if (!pluginId || !cardId || !event.text?.trim()) break;
      const card = { pluginId, cardId, directiveName: event.directiveName ?? null, directiveAttrs: event.directiveAttrs ?? {} };
      const pluginCardSummary = [card.directiveName, ...Object.entries(card.directiveAttrs).map(([key, value]) => key + "=" + value)].filter(Boolean).join(" · ");
      const existing = liveRows.value.findIndex((row) => row.role === "system" && row.pluginCard?.pluginId === pluginId && row.pluginCard.cardId === cardId);
      const sessionId = selectedSessionId.value || runtimeSessionId.value;
      const id = existing >= 0 ? liveRows.value[existing]!.id : "plugin-card-" + pluginId + "-" + cardId;
      const createdAt = existing >= 0 ? liveRows.value[existing]!.createdAt ?? Date.now() : Date.now();
      const nextRow = {
        id, role: "system" as const, content: event.text, status: "Plugin card", pluginCard: card, pluginCardSummary, createdAt
      };
      if (existing >= 0) liveRows.value[existing] = nextRow;
      else liveRows.value.push(nextRow);
      if (sessionId) persistLocalProjection({
        id, sessionId, kind: "plugin_card", content: event.text, status: "Plugin card", createdAt, pluginCard: card
      });
      break;
    }
    case "transcript.resync_required":
      // Android handles this event by reloading the stored transcript for the affected session.
      void refreshTranscript(true);
      break;

    case "clarify.request":
      streamingController.resetStreaming();
      streamingText.value = "";
      thinkingText.value = "";
      surfaceClarifyEvent(event);
      break;
    case "clarify.expire":
    case "clarify.settled":
      if (event.clarifyId) markClarifySettled(event.clarifyId);
      if (
        !event.clarifyId ||
        clarifyPrompt.value?.clarifyId === event.clarifyId ||
        clarifyPrompt.value?.serverRequestId === event.clarifyId
      ) {
        if (event.type === "clarify.expire") notice.value = "Clarification request expired.";
        clearClarifyPrompt(true);
      }
      break;
    case "request.cancel": {
      const cancelledId = event.requestId;
      if (
        event.requestMethod === "clarify" &&
        (clarifyPrompt.value?.serverRequestId === cancelledId ||
          clarifyPrompt.value?.clarifyId === cancelledId)
      ) {
        clearClarifyPrompt(true);
      } else if (event.requestMethod === "approval" && cancelledId) {
        approvalPrompts.value = approvalPrompts.value.filter(prompt =>
          !matchesCancelledServerRequest(prompt, cancelledId)
        );
      } else if (
        event.requestMethod === "vault.unlock_prompt" &&
        matchesCancelledServerRequest(vaultUnlockPrompt.value, cancelledId)
      ) {
        vaultUnlockPrompt.value = null;
        vaultUnlockPassword.value = "";
      } else if (
        event.requestMethod === "vault.save_login" &&
        matchesCancelledServerRequest(vaultSaveLoginPrompt.value, cancelledId)
      ) {
        vaultSaveLoginPrompt.value = null;
        vaultSaveIdentifier.value = "";
        vaultSavePassword.value = "";
      } else if (
        event.requestMethod === "vault.code" &&
        matchesCancelledServerRequest(vaultCodePrompt.value, cancelledId)
      ) {
        vaultCodePrompt.value = null;
        vaultCodeValue.value = "";
      } else if (event.requestMethod === "sudo" && matchesCancelledServerRequest(sudoPrompt.value, cancelledId)) {
        sudoPrompt.value = null;
        sudoPassword.value = "";
      } else if (event.requestMethod === "secret" && matchesCancelledServerRequest(secretPrompt.value, cancelledId)) {
        secretPrompt.value = null;
        secretValue.value = "";
      }
      break;
    }
    case "approval.request":
      surfaceApprovalEvent(event);
      break;
    case "sudo.request":
      sudoPrompt.value = {
        requestId: event.requestId ?? null,
        sessionId: event.sessionId,
        serverRequestId: event.serverRequestId ?? null
      };
      sudoPassword.value = "";
      break;
    case "sudo.expire":
      if (matchesPromptExpiry(sudoPrompt.value, event)) {
        sudoPrompt.value = null;
        sudoPassword.value = "";
      }
      break;
    case "secret.request":
      secretPrompt.value = {
        requestId: event.requestId ?? null,
        sessionId: event.sessionId,
        serverRequestId: event.serverRequestId ?? null,
        envVar: event.envVar,
        prompt: event.prompt
      };
      secretValue.value = "";
      break;
    case "secret.expire":
      if (matchesPromptExpiry(secretPrompt.value, event)) {
        secretPrompt.value = null;
        secretValue.value = "";
      }
      break;
    case "vault.unlock.request":
      vaultUnlockPrompt.value = {
        requestId: event.requestId ?? null, sessionId: event.sessionId,
        serverRequestId: event.serverRequestId ?? null, backend: event.backend, displayName: event.displayName
      };
      vaultUnlockPassword.value = "";
      break;
    case "vault.unlock.expire":
      if (matchesPromptExpiry(vaultUnlockPrompt.value, event)) { vaultUnlockPrompt.value = null; vaultUnlockPassword.value = ""; }
      break;
    case "vault.save_login.request":
      vaultSaveLoginPrompt.value = {
        requestId: event.requestId ?? null, sessionId: event.sessionId,
        serverRequestId: event.serverRequestId ?? null, origin: event.origin, site: event.site
      };
      vaultSaveIdentifier.value = "";
      vaultSavePassword.value = "";
      break;
    case "vault.save_login.expire":
      if (matchesPromptExpiry(vaultSaveLoginPrompt.value, event)) {
        vaultSaveLoginPrompt.value = null; vaultSaveIdentifier.value = ""; vaultSavePassword.value = "";
      }
      break;
    case "vault.code.request":
      vaultCodePrompt.value = {
        requestId: event.requestId ?? null, sessionId: event.sessionId,
        serverRequestId: event.serverRequestId ?? null, site: event.site, hint: event.hint
      };
      vaultCodeValue.value = "";
      break;
    case "vault.code.expire":
      if (matchesPromptExpiry(vaultCodePrompt.value, event)) { vaultCodePrompt.value = null; vaultCodeValue.value = ""; }
      break;

    case "btw.complete": {
      if (!btwOpen.value) return;
      if (btwTaskId.value && event.taskId && btwTaskId.value !== event.taskId) return;
      if (event.taskId) btwTaskId.value = event.taskId;
      if (event.question?.trim()) btwQuestion.value = event.question;
      btwAnswer.value = event.text ?? "";
      btwLoading.value = false;
      btwError.value = "";
      break;
    }

    case "prompt.suggestion": {
      if (shouldAcceptPromptSuggestion({
        currentSessionId: runtimeSessionId.value || null,
        eventSessionId: event.sessionId,
        eventTurnId: event.turnId ?? null,
        lastCompletedTurnId: lastCompletedMainTurnId,
        mainTurnBusy: serverRunning.value,
        text: event.text ?? null
      })) {
        promptSuggestion.value = event.text?.trim() ?? null;
      }
      break;
    }

    case "message.start": {
      const admission = streamGate.evaluate(event);
      if (admission.kind !== "accept") return;
      activeTurnEpoch += 1;
      activeMainTurnId = event.turnId ?? null;
      dismissPromptSuggestion();
      turnStartEpoch += 1;
      activeTurnModelGeneration = modelGeneration;
      if (replyPaused.value) {
        settleContinuingNotice(false);
        replyPauseLifecycle.continue();
      }
      if (acceptedTurnStartTarget !== null && turnStartEpoch >= acceptedTurnStartTarget) {
        acceptedTurnStartTarget = null;
        acceptedTurnPending.value = false;
      }
      currentTurnNoticeTexts.clear();
      liveRows.value = liveRows.value.filter(row => row.status !== "Failed partial");
      replyFailure.value = null;
      replyFailureProjection.value = null;
      // Upstream seals a non-empty orphan segment before a new turn starts.
      if (streamingText.value || reasoningText.value) sealCurrentSegment();
      currentTurnLiveRowStart = liveRows.value.length;
      streamingController.beginStreamingMessage();
      streamingText.value = "";
      reasoningText.value = "";
      thinkingText.value = "";
      serverRunning.value = true;
      stopRequested.value = false;
      notice.value = "Assistant is responding…";
      break;
    }

    case "message.delta":
    case "message.token": {
      dismissPromptSuggestion();
      const admission = streamGate.evaluate(event);
      if (admission.kind === "gap") {
        streamingController.flushPendingTransition();
        error.value = "A gap was detected in the streamed response. Reloading the authoritative transcript.";
        void refreshTranscript(true);
        return;
      }
      if (admission.kind === "accept") {
        tokenBuffer.append(admission.event.token ?? "", false);
      }
      break;
    }

    case "message.interim": {
      dismissPromptSuggestion();
      const admission = streamGate.evaluate(event);
      if (admission.kind !== "accept") return;
      const fallback = event.text ?? "";
      const resolved = streamingText.value.trim() ? streamingText.value : fallback;
      if (resolved.trim()) {
        const previous = liveRows.value.at(-1);
        if (previous?.role !== "assistant" || previous.content.trim() !== resolved.trim()) {
          rememberSealedReasoning(reasoningText.value);
          addAssistantSegment(resolved, reasoningText.value);
        }
      }
      streamingText.value = "";
      reasoningText.value = "";
      thinkingText.value = "";
      streamingController.clearStreamingBuffers();
      break;
    }

    case "thinking.delta":
      dismissPromptSuggestion();
      if (!event.token) {
        thinkingBuffer.clear();
        thinkingText.value = "";
      } else {
        thinkingBuffer.append(event.token, false);
      }
      break;

    case "reasoning.delta":
      dismissPromptSuggestion();
      reasoningBuffer.append(event.token ?? "", false);
      break;

    case "reasoning.available": {
      reasoningBuffer.clear();
      const currentTurnAssistantRows = liveRows.value
        .slice(currentTurnLiveRowStart)
        .filter(row => row.role === "assistant");
      const lastSealedText = currentTurnAssistantRows.at(-1)?.content ?? "";
      const projected = projectReasoningAvailable(
        event.text,
        sealedReasoning.value,
        streamingText.value,
        lastSealedText
      );
      if (projected !== null) reasoningText.value = projected;
      break;
    }

    case "tool.start":
      dismissPromptSuggestion();
      // Match Android: flush text/reasoning before reduction, then clear all
      // throttled channels even when the preceding segment contained no text.
      if (streamingText.value || reasoningText.value) sealCurrentSegment();
      streamingController.clearStreamingBuffers();
      liveRows.value = reduceChatToolEvent(liveRows.value, event, nextLiveId);
      break;

    case "tool.complete":
    case "tool.progress":
    case "tool.generating":
      liveRows.value = reduceChatToolEvent(liveRows.value, event, nextLiveId);
      break;

    case "tool.output_risk": {
      liveRows.value = applyToolOutputRisk(liveRows.value, event);
      break;
    }

    case "message.complete": {
      lastCompletedMainTurnId = event.turnId ?? activeMainTurnId;
      activeMainTurnId = null;
      if (event.paused) replyPauseLifecycle.pause();
      else if (replyPaused.value) {
        replyPauseLifecycle.complete();
        settleContinuingNotice(false);
      }
      const fullText = event.text ?? "";
      if (runtimeSessionId.value) {
        reduceCurrentSessionAuxiliaryEvent({
          type: "session.usage",
          sessionId: runtimeSessionId.value,
          payload: event.payload
        });
      }
      const failureCandidate = replyFailureFromPayload(event.payload, fullText, event.completionId, event.seq);
      const existingFailureProjection = replyFailureProjection.value;
      const currentTurnRows = liveRows.value.slice(currentTurnLiveRowStart);
      const sealedPrefix = currentTurnRows
        .filter((row) => row.role === "assistant" && row.status !== "Failed partial")
        .map((row) => row.content)
        .join("");
      const rawReasoning = event.reasoning?.trim() ? event.reasoning : reasoningText.value;
      const strippedReasoning = stripSealedReasoning(rawReasoning, sealedReasoning.value);
      const sealedAssistantContents = new Set(currentTurnRows
        .filter(row => row.role === "assistant" && row.status !== "Failed partial")
        .map(row => row.content.trim())
        .filter(Boolean));
      const currentReasoning = sealedAssistantContents.has(strippedReasoning.trim()) ? "" : strippedReasoning;
      sealedReasoning.value = [];

      if (failureCandidate) {
        const partialText = event.payload?.partial === true
          ? (fullText.trim() ? fullText : streamingText.value)
          : streamingText.value;
        const visiblePartial = sealedPrefix && partialText.startsWith(sealedPrefix)
          ? partialText.slice(sealedPrefix.length)
          : partialText;
        const hasPartial = visiblePartial.trim().length > 0 || currentReasoning.trim().length > 0;
        const projectionIdentity = resolveReplyFailureProjectionIdentity({
          sessionIdentity: selectedSessionId.value || runtimeSessionId.value || event.sessionId || "",
          completionId: event.completionId,
          candidateFailureId: failureCandidate.id,
          existing: existingFailureProjection,
          hasPartial
        });
        const failure = { ...failureCandidate, id: projectionIdentity.failureId };
        const projectionMessageId = projectionIdentity.messageId;
        if (hasPartial && projectionMessageId) {
          upsertFailedPartial(projectionMessageId, visiblePartial, currentReasoning);
        } else if (projectionMessageId) {
          liveRows.value = liveRows.value.filter((row) => row.id !== projectionMessageId);
        }
        replyFailureProjection.value = projectionIdentity;
        replyFailure.value = failure;
        if (event.turnId) streamGate.markTurnCompleted(runtimeSessionId.value, event.turnId);
        streamingText.value = "";
        reasoningText.value = "";
        thinkingText.value = "";
        streamingController.resetStreaming();
        if (serverRunning.value) activeTurnEpoch += 1;
        serverRunning.value = false;
        stopRequested.value = false;
        notice.value = "The response failed. Sensitive diagnostic values have been redacted.";
        void Promise.all([refreshTranscript(false), loadSessions()])
          .finally(() => { void drainPendingQueue(); });
        break;
      }

      if (isGatewayInterruptSentinel(fullText)) {
        const repetitionLoop = !event.paused && fullText.trim() === REPETITION_LOOP_INTERRUPTED;
        if (!repetitionLoop && (streamingText.value.trim() || currentReasoning.trim())) {
          const visiblePartial = sealedPrefix && streamingText.value.startsWith(sealedPrefix)
            ? streamingText.value.slice(sealedPrefix.length)
            : streamingText.value;
          if (visiblePartial.trim() || currentReasoning.trim()) {
            addAssistantSegment(visiblePartial, currentReasoning);
            const partialRow = liveRows.value.at(-1);
            if (partialRow?.role === "assistant") partialRow.status = "Interrupted partial";
          }
        }
        appendGatewayNotice(event.paused ? CONTINUING_NOTICE : fullText, !event.paused, event.seq);
        if (event.turnId) streamGate.markTurnCompleted(runtimeSessionId.value, event.turnId);
        streamingText.value = "";
        reasoningText.value = "";
        thinkingText.value = "";
        streamingController.resetStreaming();
        if (serverRunning.value) activeTurnEpoch += 1;
        serverRunning.value = false;
        stopRequested.value = false;
        notice.value = event.paused
          ? "The gateway paused this turn; continuation is pending."
          : "The assistant turn was interrupted.";
        void Promise.all([refreshTranscript(false), loadSessions()])
          .finally(() => { void drainPendingQueue(); });
        break;
      }

      const finalText = sealedPrefix && fullText.startsWith(sealedPrefix)
        ? fullText.slice(sealedPrefix.length)
        : fullText;
      if (finalText.trim()) addAssistantSegment(finalText, currentReasoning);
      if (event.turnId) streamGate.markTurnCompleted(runtimeSessionId.value, event.turnId);
      streamingText.value = "";
      reasoningText.value = "";
      thinkingText.value = "";
      streamingController.resetStreaming();
      if (serverRunning.value) activeTurnEpoch += 1;
      serverRunning.value = false;
      stopRequested.value = false;
      replyFailure.value = null;
      replyFailureProjection.value = null;
      notice.value = "Response completed. Refreshing the server transcript…";
      void refreshTranscript(true).finally(() => { void drainPendingQueue(); });
      break;
    }

    case "message.done":
      if (activeMainTurnId !== null) lastCompletedMainTurnId = activeMainTurnId;
      activeMainTurnId = null;
      if (replyFailure.value) {
        streamingController.resetStreaming();
        streamingText.value = "";
        reasoningText.value = "";
        sealedReasoning.value = [];
        thinkingText.value = "";
        if (serverRunning.value) activeTurnEpoch += 1;
        serverRunning.value = false;
        stopRequested.value = false;
        void refreshTranscript(false).finally(() => { void drainPendingQueue(); });
        break;
      }
      if (streamingText.value || reasoningText.value) sealCurrentSegment();
      streamingController.resetStreaming();
      thinkingText.value = "";
      if (serverRunning.value) activeTurnEpoch += 1;
      serverRunning.value = false;
      stopRequested.value = false;
      notice.value = "Response finished. Refreshing the server transcript…";
      void refreshTranscript(true).finally(() => { void drainPendingQueue(); });
      break;
  }
}

function formatTimestamp(value: unknown): string {
  const timestamp = sessionMessageTimestampMs({ timestamp: value });
  if (timestamp === null) return "";
  return new Intl.DateTimeFormat(undefined, { dateStyle: "short", timeStyle: "short" }).format(new Date(timestamp));
}

onMounted(() => {
  previousGatewayEventHandler = props.gateway.onEvent;
  props.gateway.onEvent = gatewayEventListener;
  previousGatewayFrameHandler = props.gateway.onFrame;
  props.gateway.onFrame = gatewayFrameListener;
  const runtimeId = runtimeSessionId.value;
  const projectionSessionId = runtimeId ? selectedSessionId.value || runtimeId : "";
  if (projectionSessionId) void restoreLocalProjections(projectionSessionId);
  void initializeOutbox();
  void loadSessions();
});

onUnmounted(() => {
  daybreakController.reset();
  replyPauseLifecycle.dispose();
  projectionLoadGeneration += 1;
  void localProjectionStore.close();
  transcriptRequestGeneration += 1;
  chatDisposed = true;
  updateGeneration += 1;
  compressRequestGeneration += 1;
  modelPickerRequestGeneration += 1;
  btwRequestGeneration += 1;
  clarifyRequestGeneration += 1;
  submittingClarifyIds.clear();
  inFlightClarifyBatches.clear();
  streamingController.clearStreamingBuffers();
  clearCredentialPrompts();
  clearVaultPrompts();
  stopDictation(true);
  stopVoiceRecording(true);
  releaseVoiceStream();
  if (props.gateway.onEvent === gatewayEventListener) {
    props.gateway.onEvent = previousGatewayEventHandler;
  }
  if (props.gateway.onFrame === gatewayFrameListener) {
    props.gateway.onFrame = previousGatewayFrameHandler;
  }
});
</script>

<template>
  <section class="chat-page">
    <header class="chat-heading">
      <div>
        <h1>Chat</h1>
        <p class="muted">Resume an existing Hermes session and send prompts through the gateway.</p>
      </div>
      <span class="chat-connection" :class="{ 'chat-connected': gateway.status === 'ready' }">
        {{ gateway.status }}
      </span>
    </header>

    <section class="chat-toolbar panel">
      <label for="chat-session">Session</label>
      <select id="chat-session" class="field-input" v-model="selectedSessionId" :disabled="sessionsLoading || resuming" @change="resumeSession">
        <option value="">Choose an existing session…</option>
        <option v-for="session in sessions" :key="session.id" :value="session.id">
          {{ session.title?.trim() || session.display_name?.trim() || session.preview?.trim().slice(0, 70) || session.id }}
        </option>
      </select>
      <button class="control" type="button" :disabled="sessionsLoading" @click="loadSessions">
        {{ sessionsLoading ? "Loading…" : "Refresh sessions" }}
      </button>
      <button class="primary-button" type="button" :disabled="resuming || gateway.status !== 'ready'" @click="createNewSession">
        New chat
      </button>
      <button class="control" type="button" :disabled="!selectedSessionId || resuming || gateway.status !== 'ready'" @click="resumeSession">
        {{ resuming ? "Resuming…" : "Resume" }}
      </button>
      <button class="control" type="button" :disabled="!runtimeSessionId || transcriptLoading || resuming" @click="refreshTranscript()">
        {{ transcriptLoading ? "Refreshing…" : "Refresh transcript" }}
      </button>
    </section>




    <div v-if="updateConfirmOpen" class="chat-modal-backdrop" role="presentation">
      <section class="chat-model-dialog chat-update-dialog panel" role="alertdialog" aria-modal="true" aria-labelledby="chat-update-title">
        <h2 id="chat-update-title">Update Hermes?</h2>
        <p>This starts the server-side Hermes update process. The chat command will not be sent to the agent.</p>
        <p class="muted">The update runs in the background. You can follow its output here while this chat remains open.</p>
        <div class="chat-model-actions">
          <button class="primary-button" type="button" :disabled="updateBusy" @click="applyChatUpdate">Confirm update</button>
          <button class="control" type="button" :disabled="updateBusy" @click="closeUpdateConfirm">Cancel</button>
        </div>
      </section>
    </div>


    <section v-if="compressing || compressionStatus" class="panel chat-compress-progress" role="status">
      <span class="chat-btw-spinner" aria-hidden="true"></span>
      <span>{{ compressionStatus || "Updating conversation history…" }}</span>
    </section>

    <section v-if="updateBusy || updateActionName || updateActionError" class="panel chat-update-progress" aria-live="polite">
      <header>
        <strong>Hermes update</strong>
        <span class="muted">{{ updateBusy ? "Running" : updateActionLog?.exit_code === 0 ? "Completed" : "Stopped" }}</span>
      </header>
      <p v-if="updateActionName" class="muted">Action: {{ updateActionName }}</p>
      <p v-if="updateActionError" class="chat-error" role="alert">{{ updateActionError }}</p>
      <pre v-if="updateActionLog?.lines?.length">{{ updateActionLog.lines.slice(-80).join("\n") }}</pre>
    </section>

    <div v-if="btwOpen" class="chat-modal-backdrop" role="presentation" @click.self="dismissBtw">
      <section class="chat-model-dialog chat-btw-dialog panel" role="dialog" aria-modal="true" aria-labelledby="chat-btw-title">
        <header class="chat-model-dialog-header">
          <div>
            <h2 id="chat-btw-title">Side question</h2>
            <p class="muted">Answered from a conversation snapshot. This does not add messages to the chat transcript.</p>
          </div>
          <button class="control" type="button" @click="dismissBtw">Close</button>
        </header>
        <div class="chat-btw-question">
          <strong>Question</strong>
          <p>{{ btwQuestion }}</p>
        </div>
        <div v-if="btwLoading" class="chat-btw-loading" role="status">
          <span class="chat-btw-spinner" aria-hidden="true"></span>
          <span>Answering from conversation snapshot…</span>
        </div>
        <p v-if="btwError" class="chat-error" role="alert">{{ btwError }}</p>
        <div v-if="btwAnswer" class="chat-btw-answer">
          <header><strong>Answer</strong><button class="control" type="button" @click="copyBtwAnswer">Copy</button></header>
          <p>{{ btwAnswer }}</p>
        </div>
      </section>
    </div>

    <div v-if="modelPickerOpen" class="chat-modal-backdrop" role="presentation" @click.self="closeModelPicker">
      <section class="chat-model-dialog panel" role="dialog" aria-modal="true" aria-labelledby="chat-model-title">
        <header class="chat-model-dialog-header">
          <div>
            <h2 id="chat-model-title">Choose session model</h2>
            <p class="muted">Switch this conversation through the gateway model configuration.</p>
          </div>
          <button class="control" type="button" :disabled="modelPickerBusy" @click="closeModelPicker">Close</button>
        </header>
        <p v-if="modelPickerError" class="chat-error" role="alert">{{ modelPickerError }}</p>
        <p v-if="modelPickerLoading" class="muted">Loading configured providers and models…</p>
        <template v-else>
          <label for="chat-model-search">Search models</label>
          <input id="chat-model-search" v-model="modelPickerQuery" class="field-input" type="search" placeholder="Filter models or providers…" :disabled="modelPickerBusy" />
          <div class="chat-model-list">
            <section v-if="filteredPinnedModels.length" class="chat-model-pinned" aria-label="Pinned models">
              <h3>Pinned</h3>
              <div v-for="pin in filteredPinnedModels" :key="'pinned:' + pin.providerSlug + '/' + pin.modelName" class="chat-model-entry">
                <div class="chat-model-choice">
                  <button class="chat-model-option" type="button" :disabled="modelPickerBusy" @click="chooseChatModel(pin.modelName, pin.providerSlug)">
                    <span class="chat-model-option-label">
                      <strong>{{ pin.modelName }}</strong>
                      <small class="chat-model-provider">{{ pinnedProviderLabel(pin) }}</small>
                      <small v-if="modelCapabilitySummary(pin.providerSlug, pin.modelName)" class="chat-model-capabilities">{{ modelCapabilitySummary(pin.providerSlug, pin.modelName) }}</small>
                    </span>
                    <small v-if="modelPickerCurrent?.toLowerCase() === (pin.providerSlug + '/' + pin.modelName).toLowerCase()">Current</small>
                  </button>
                  <button class="control chat-model-pin" type="button" :disabled="modelPickerBusy" :aria-label="'Unpin ' + pin.providerSlug + '/' + pin.modelName" @click="toggleModelPin(pin.providerSlug, pin.modelName)">Unpin</button>
                </div>
                <label v-if="modelSupportsDaybreak(pin.providerSlug, pin.modelName)" class="chat-daybreak-toggle">
                  <span><strong>Daybreak</strong><small>Profile-wide</small></span>
                  <input type="checkbox" :checked="daybreakEnabled" :disabled="daybreakPending" @change="setDaybreakFromInput" />
                </label>
              </div>
            </section>
            <section v-for="entry in filteredProvidersWithModels" :key="entry.provider.slug" class="chat-model-provider-group">
              <button
                class="chat-model-provider-header"
                type="button"
                :disabled="modelPickerBusy"
                :aria-expanded="expandedModelProvider === entry.provider.slug"
                @click="toggleModelProvider(entry.provider.slug)"
              >
                <span class="chat-model-provider-heading">
                  <strong>{{ entry.provider.name }}</strong>
                  <small>{{ entry.models.length }} models{{ entry.provider.is_current ? " · current provider" : "" }}</small>
                  <small
                    v-if="entry.usageLabel"
                    class="chat-provider-usage"
                    :class="{ 'chat-provider-usage-critical': entry.usage?.kind === 'low-quota' && entry.usage.critical }"
                    role="status"
                  >{{ entry.usageLabel }}</small>
                </span>
                <span class="chat-model-provider-chevron" aria-hidden="true">{{ expandedModelProvider === entry.provider.slug ? "−" : "+" }}</span>
              </button>
              <div v-if="expandedModelProvider === entry.provider.slug" class="chat-model-provider-options">
                <div v-for="model in entry.models" :key="entry.provider.slug + '/' + model" class="chat-model-entry">
                  <div class="chat-model-choice">
                    <button class="chat-model-option" type="button" :disabled="modelPickerBusy" @click="chooseChatModel(model, entry.provider.slug)">
                      <span class="chat-model-option-label">
                        <strong>{{ model }}</strong>
                        <small v-if="modelCapabilitySummary(entry.provider.slug, model)" class="chat-model-capabilities">{{ modelCapabilitySummary(entry.provider.slug, model) }}</small>
                      </span>
                      <small v-if="modelPickerCurrent?.toLowerCase() === (entry.provider.slug + '/' + model).toLowerCase()">Current</small>
                    </button>
                    <button class="control chat-model-pin" type="button" :disabled="modelPickerBusy" :aria-label="(isModelPinned(pinnedModels, entry.provider.slug, model) ? 'Unpin ' : 'Pin ') + entry.provider.slug + '/' + model" @click="toggleModelPin(entry.provider.slug, model)">
                      {{ isModelPinned(pinnedModels, entry.provider.slug, model) ? "Unpin" : "Pin" }}
                    </button>
                  </div>
                  <label v-if="modelSupportsDaybreak(entry.provider.slug, model)" class="chat-daybreak-toggle">
                    <span><strong>Daybreak</strong><small>Profile-wide</small></span>
                    <input type="checkbox" :checked="daybreakEnabled" :disabled="daybreakPending" @change="setDaybreakFromInput" />
                  </label>
                </div>
              </div>
            </section>
            <p v-if="!filteredProvidersWithModels.length && !filteredPinnedModels.length" class="muted">No models match this search.</p>
          </div>
          <button class="control" type="button" :disabled="modelPickerBusy || !runtimeSessionId" @click="resetChatModel">
            Reset session override
          </button>
        </template>
        <p v-if="modelPickerBusy" class="muted" aria-live="polite">Applying model configuration…</p>
      </section>
    </div>

    <div v-if="pendingExpensiveModel" class="chat-modal-backdrop" role="presentation">
      <section class="chat-model-dialog panel" role="alertdialog" aria-modal="true" aria-labelledby="chat-model-confirm-title">
        <h2 id="chat-model-confirm-title">Confirm model switch</h2>
        <p>{{ pendingExpensiveModel.message }}</p>
        <p class="muted">Requested model: {{ pendingExpensiveModel.spec }}</p>
        <p v-if="modelPickerError" class="chat-error" role="alert">{{ modelPickerError }}</p>
        <div class="chat-model-actions">
          <button class="primary-button" type="button" :disabled="modelPickerBusy" @click="confirmExpensiveModelSwitch">Confirm switch</button>
          <button class="control" type="button" :disabled="modelPickerBusy" @click="pendingExpensiveModel = null">Cancel</button>
        </div>
      </section>
    </div>

    <p v-if="error" class="chat-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="chat-notice" aria-live="polite">{{ notice }}</p>
    <p v-if="!localProjectionStore.durable" class="chat-local-storage-note" role="status">
      This browser context cannot retain local chat notices after a reload.
    </p>
    <section v-if="replyFailure" class="chat-reply-failure" role="alert" aria-label="Assistant response failed">
      <header><strong>Response failed</strong><button class="control" type="button" @click="replyFailure = null">Dismiss</button></header>
      <pre>{{ replyFailure.details }}</pre>
    </section>
    <p v-if="gatewayCompressing" class="chat-compression-status" role="status" aria-live="polite">{{ gatewayCompressionStatus }}</p>
    <p v-if="hasUncertainReceipt" class="chat-error" role="status">
      A previous prompt has uncertain delivery. Refresh the transcript to reconcile its exact receipt before sending another prompt in this session.
    </p>

    <section v-if="pendingSends.length" class="panel chat-outbox">
      <header>
        <strong>Pending send receipts</strong>
        <span class="muted">{{ outboxDurable ? "IndexedDB · this browser profile" : "Memory only · this tab" }}</span>
      </header>
      <article v-for="receipt in pendingSends" :key="receipt.id" class="chat-outbox-row">
        <div>
          <strong>{{ receipt.state }}</strong>
          <span class="muted">{{ receipt.mode }} · {{ new Date(receipt.createdAt).toLocaleString() }}</span>
        </div>
        <p>{{ receipt.text }}</p>
        <ul v-if="receipt.attachments.length" class="chat-outbox-attachments">
          <li v-for="attachment in receipt.attachments" :key="attachment.uri">
            {{ attachment.name }} · {{ formatFileSize(attachment.size) }}
          </li>
        </ul>
        <small v-if="receipt.state === 'UNKNOWN'">
          Delivery is uncertain. No automatic retry is allowed.
          <template v-if="receipt.userOrderingReleased">
            You acknowledged the uncertainty; this is not proof of delivery.
          </template>
        </small>
        <small v-else-if="receipt.state === 'ACCEPTED'">
          Gateway accepted this prompt; waiting for an exact REST row receipt.
        </small>
        <small v-else-if="receipt.state === 'REJECTED'">
          The gateway rejected this prompt or its previous attachment requires recovery.
        </small>
        <small v-if="receipt.requiresAttachmentRecovery">
          The original file bytes were not retained. Reattach these files manually; automatic retry is disabled.
        </small>
        <small v-else-if="receipt.attachments.length && receipt.state === 'REJECTED'">
          Original file bytes are saved in this browser profile. Restore them to the composer or explicitly send this receipt again.
        </small>
        <small v-else-if="receipt.attachments.length">
          Original file bytes are saved in IndexedDB until the exact transcript row confirms delivery. No automatic retry occurs; manual retries are explicit.
        </small>
        <small v-else-if="receipt.state === 'SENDING'">
          Submission is in progress. A reload will conservatively recover it as UNKNOWN.
        </small>
        <small v-else>
          This send is waiting for an explicit queue/recovery workflow. It will not be sent automatically by this web port.
        </small>
        <div class="chat-outbox-actions">
          <button
            v-if="receipt.state === 'REJECTED' && receipt.attachments.length > 0 && !receipt.requiresAttachmentRecovery"
            class="control"
            type="button"
            :disabled="sending"
            @click="restoreRejectedAttachments(receipt.id)"
          >
            Restore attachments
          </button>
          <button
            v-if="receipt.state !== 'SENDING' && !receipt.requiresAttachmentRecovery"
            class="primary-button"
            type="button"
            :disabled="!runtimeSessionId || gateway.status !== 'ready' || serverRunning || sending || hasPendingSubmission"
            @click="sendQueuedNow(receipt.id)"
          >
            {{ receipt.state === 'QUEUED' || receipt.state === 'PARKED'
              ? (receipt.attachments.length ? "Send with attachments" : "Send now")
              : (receipt.attachments.length ? "Send again with attachments" : "Send again") }}
          </button>
          <button
            v-if="receipt.state === 'UNKNOWN' && !receipt.userOrderingReleased"
            class="control"
            type="button"
            :disabled="!runtimeSessionId || gateway.status !== 'ready' || serverRunning || sending || hasPendingSubmission"
            @click="acknowledgePendingSend(receipt.id)"
          >
            Continue despite uncertainty
          </button>
          <button
            v-else-if="receipt.state === 'UNKNOWN' && receipt.userOrderingReleased"
            class="control"
            type="button"
            @click="removeAcknowledgedPendingSend(receipt)"
          >
            Remove local receipt
          </button>
          <button
            v-else-if="receipt.state !== 'SENDING' && receipt.state !== 'UNKNOWN'"
            class="control"
            type="button"
            @click="discardPendingSend(receipt.id)"
          >
            Discard receipt
          </button>
        </div>
      </article>
    </section>


      <section v-if="clarifyPrompt" class="chat-clarify-prompt panel" aria-label="Clarification required">
        <header class="chat-clarify-header">
          <div>
            <strong>Hermes needs your input</strong>
            <span class="muted">{{ clarifyPrompt.questions.length > 1 ? "Answer the questions below to continue." : "Choose an option or write a response." }}</span>
          </div>
          <span class="chat-clarify-count">{{ clarifyPrompt.questions.length > 1 ? clarifyPrompt.questions.length + " questions" : "Clarification" }}</span>
        </header>
        <p v-if="clarifyError" class="chat-error" role="alert">{{ clarifyError }}</p>
        <div v-for="(question, index) in activeClarifyQuestions" :key="question.qid" class="chat-clarify-question">
          <p dir="auto"><strong v-if="clarifyPrompt.questions.length > 1">{{ index + 1 }}. </strong>{{ question.question }}</p>
          <p v-if="clarifyPrompt.lockedAnswers[question.qid] !== undefined" class="chat-clarify-locked">
            <span class="muted">Already accepted</span>
            <strong dir="auto">{{ clarifyPrompt.lockedAnswers[question.qid] || "(Skipped)" }}</strong>
          </p>
          <template v-else>
            <div v-if="question.choices.length" class="chat-clarify-choices">
              <button
                v-for="choice in question.choices"
                :key="choice"
                class="chat-clarify-choice"
                :class="{ 'chat-clarify-choice-selected': clarifyAnswers[question.qid]?.selected.includes(choice) }"
                type="button"
                :disabled="clarifyBusy"
                :aria-pressed="clarifyAnswers[question.qid]?.selected.includes(choice) ?? false"
                @click="toggleClarifyChoice(question.qid, choice, question.multiSelect)"
              >{{ choice }}</button>
            </div>
            <label class="chat-clarify-custom">
              <span>{{ question.choices.length ? "Other (optional)" : "Your response" }}</span>
              <input
                :value="clarifyAnswers[question.qid]?.custom ?? ''"
                @input="setClarifyCustom(question.qid, $event)"
                class="field-input"
                type="text"
                :disabled="clarifyBusy"
                :placeholder="question.choices.length ? 'Write a custom answer…' : 'Type your answer…'"
                dir="auto"
              />
            </label>
          </template>
        </div>
        <footer class="chat-clarify-actions">
          <button class="control" type="button" :disabled="clarifyBusy" @click="dismissClarifyPrompt">Dismiss</button>
          <button class="primary-button" type="button" :disabled="clarifyBusy || !canSubmitClarify" @click="submitClarifyResponse">
            {{ clarifyBusy ? "Submitting…" : clarifyPrompt.questions.length > 1 ? "Submit all" : "Send" }}
          </button>
        </footer>
      </section>

      <section v-for="prompt in approvalPrompts" :key="prompt.key" class="chat-approval-prompt" aria-label="Approval required">
        <header><strong>{{ prompt.kind === 'access' ? 'Folder access approval' : prompt.kind === 'network' ? 'Network access approval' : 'Approval required' }}</strong><span class="muted">Hermes security request</span></header>
        <p>{{ prompt.description || prompt.command || prompt.path || prompt.host || 'The agent requested permission to continue.' }}</p>
        <p v-if="prompt.kind === 'access'" class="muted">{{ prompt.path }} · {{ prompt.access === 'read' ? 'Read access' : 'Read/write access' }}</p>
        <p v-if="prompt.kind === 'network'" class="muted">{{ prompt.label || prompt.host }}</p>
        <p v-if="prompt.risk" class="muted">{{ prompt.risk }}</p>
        <label v-if="prompt.kind !== 'command' && prompt.choices.includes('deny')" class="chat-approval-reason"><span>Reason for denial (optional)</span><input v-model="approvalDenyReason" class="field-input" placeholder="Explain why this request is denied" /></label>
        <div class="chat-vault-actions">
          <button v-if="prompt.choices.includes('deny')" class="control" type="button" :disabled="!!approvalBusyKey" @click="respondToApproval(prompt, 'deny', approvalDenyReason)">Deny</button>
          <button v-if="prompt.choices.includes('always')" class="control" type="button" :disabled="!!approvalBusyKey" @click="requestAlwaysApproval(prompt)">Always allow</button>
          <button v-if="prompt.choices.includes('session')" class="control" type="button" :disabled="!!approvalBusyKey" @click="respondToApproval(prompt, 'session')">Allow this session</button>
          <button v-if="prompt.choices.includes('once')" class="primary-button" type="button" :disabled="!!approvalBusyKey" @click="respondToApproval(prompt, 'once')">Allow once</button>
        </div>
      </section>
      <div v-if="approvalAlwaysConfirmKey" class="chat-modal-backdrop" role="presentation">
        <section class="panel chat-model-dialog" role="dialog" aria-modal="true" aria-label="Confirm permanent approval">
          <h2>Always allow this request?</h2>
          <p>This grants ongoing permission for the requested command, folder or site. Only continue if you trust the target.</p>
          <div class="chat-model-actions"><button class="control" type="button" @click="approvalAlwaysConfirmKey = null">Cancel</button><button class="primary-button" type="button" @click="confirmAlwaysApproval">Confirm always allow</button></div>
        </section>
      </div>
      <section v-if="sudoPrompt" class="chat-vault-prompt" aria-label="Sudo password request">
        <header><strong>Administrator password required</strong><span class="muted">Secure credential request</span></header>
        <p class="muted">Hermes is waiting for a sudo password to continue. The password is sent to the connected gateway and is not stored by this web application.</p>
        <form @submit.prevent="submitSudo">
          <label for="sudo-password">Password</label>
          <input id="sudo-password" v-model="sudoPassword" class="field-input" type="password" autocomplete="current-password" :disabled="credentialPromptBusy" />
          <div class="chat-vault-actions"><button class="control" type="button" :disabled="credentialPromptBusy" @click="dismissSudo">Dismiss</button><button class="primary-button" type="submit" :disabled="credentialPromptBusy || !sudoPassword.trim()">Send</button></div>
        </form>
      </section>

      <section v-if="secretPrompt" class="chat-vault-prompt" aria-label="Secret value request">
        <header><strong>{{ secretPrompt.envVar || "Secret required" }}</strong><span class="muted">Secure credential request</span></header>
        <p class="muted">{{ secretPrompt.prompt || "Hermes needs a secret value to continue. The value is sent to the connected gateway and is not stored by this web application." }}</p>
        <form @submit.prevent="submitSecret">
          <label for="secret-value">{{ secretPrompt.envVar || "Secret value" }}</label>
          <input id="secret-value" v-model="secretValue" class="field-input" type="password" autocomplete="off" :disabled="credentialPromptBusy" />
          <div class="chat-vault-actions"><button class="control" type="button" :disabled="credentialPromptBusy" @click="dismissSecret">Dismiss</button><button class="primary-button" type="submit" :disabled="credentialPromptBusy || !secretValue.trim()">Send</button></div>
        </form>
      </section>

      <section v-if="vaultUnlockPrompt" class="chat-vault-prompt" aria-label="Credential vault unlock request">
        <header><strong>Unlock {{ vaultUnlockPrompt.displayName || vaultUnlockPrompt.backend || "password manager" }}</strong><span class="muted">Credential vault</span></header>
        <p class="muted">Hermes needs permission to unlock this password manager for the current task. Your password is sent to the connected gateway and is not saved in this web application.</p>
        <form @submit.prevent="submitVaultUnlock">
          <label for="vault-unlock-password">Password</label>
          <input id="vault-unlock-password" v-model="vaultUnlockPassword" class="field-input" type="password" autocomplete="current-password" :disabled="vaultPromptBusy" />
          <div class="chat-vault-actions"><button class="control" type="button" :disabled="vaultPromptBusy" @click="dismissVaultUnlock">Dismiss</button><button class="primary-button" type="submit" :disabled="vaultPromptBusy || !vaultUnlockPassword.trim()">Unlock</button></div>
        </form>
      </section>

      <section v-if="vaultSaveLoginPrompt" class="chat-vault-prompt" aria-label="Save login to credential vault">
        <header><strong>Save login to credential vault?</strong><span class="muted">{{ vaultSaveLoginPrompt.site || vaultSaveLoginPrompt.origin || "Website" }}</span></header>
        <p class="muted">Hermes captured login details. Save them to the credential vault only if you recognize this site and want these credentials stored.</p>
        <form @submit.prevent="submitVaultSaveLogin">
          <label for="vault-save-identifier">Username or email</label>
          <input id="vault-save-identifier" v-model="vaultSaveIdentifier" class="field-input" autocomplete="username" :disabled="vaultPromptBusy" />
          <label for="vault-save-password">Password</label>
          <input id="vault-save-password" v-model="vaultSavePassword" class="field-input" type="password" autocomplete="new-password" :disabled="vaultPromptBusy" />
          <div class="chat-vault-actions"><button class="control" type="button" :disabled="vaultPromptBusy" @click="dismissVaultSaveLogin">Don't save</button><button class="primary-button" type="submit" :disabled="vaultPromptBusy || !vaultSaveIdentifier.trim() || !vaultSavePassword">Save login</button></div>
        </form>
      </section>

      <section v-if="vaultCodePrompt" class="chat-vault-prompt" aria-label="Verification code request">
        <header><strong>Verification code</strong><span class="muted">{{ vaultCodePrompt.site || "Website" }}</span></header>
        <p class="muted">{{ vaultCodePrompt.hint || "The website requested a two-factor authentication code." }}</p>
        <form @submit.prevent="submitVaultCode">
          <label for="vault-code-value">One-time code</label>
          <input id="vault-code-value" v-model="vaultCodeValue" class="field-input" inputmode="numeric" autocomplete="one-time-code" :disabled="vaultPromptBusy" />
          <div class="chat-vault-actions"><button class="control" type="button" :disabled="vaultPromptBusy" @click="dismissVaultCode">Skip</button><button class="primary-button" type="submit" :disabled="vaultPromptBusy || !vaultCodeValue.trim()">Submit code</button></div>
        </form>
      </section>

    <section v-if="auxiliary.todos.length" class="panel chat-auxiliary-panel" aria-label="Agent todo list">
      <header><strong>Agent plan</strong><span class="muted" v-if="auxiliary.todoRevision !== null">Revision {{ auxiliary.todoRevision }}</span></header>
      <ul class="chat-todo-list">
        <li v-for="todo in auxiliary.todos" :key="todo.id" :class="'chat-todo-' + todo.status">
          <span aria-hidden="true">{{ todo.status === 'completed' || todo.status === 'done' ? '✓' : todo.status === 'in_progress' ? '◉' : '○' }}</span>
          <span>{{ todo.content }}</span><small>{{ todo.status }}</small>
        </li>
      </ul>
    </section>
    <section v-if="auxiliary.subagents.length" class="panel chat-auxiliary-panel" aria-label="Subagent activity">
      <header><strong>Delegated work</strong><span class="muted">{{ auxiliary.subagents.length }} task(s)</span></header>
      <article v-for="(agent, index) in auxiliary.subagents" :key="agent.subagentId || agent.goal || index" class="chat-subagent-row">
        <div><strong>{{ agent.goal || 'Subagent task' }}</strong><span class="muted">{{ agent.status }}<template v-if="agent.model"> · {{ agent.model }}</template></span></div>
        <p v-if="agent.summary">{{ agent.summary }}</p><p v-else-if="agent.text">{{ agent.text }}</p>
        <details v-if="agent.logs.length"><summary>Activity log ({{ agent.logs.length }})</summary>
          <p v-for="(line, lineIndex) in agent.logs" :key="lineIndex" :class="{ 'chat-subagent-error': line.isError, 'chat-subagent-summary': line.isSummary }">{{ line.text }}</p>
        </details>
      </article>
    </section>
    <section v-if="Object.keys(auxiliary.usage).length" class="panel chat-usage-summary" aria-label="Session usage">
      <strong>Session usage</strong><span v-if="auxiliary.usage.model">{{ auxiliary.usage.model }}</span>
      <span v-if="typeof auxiliary.usage.context_used === 'number'">Context {{ auxiliary.usage.context_used.toLocaleString() }}<template v-if="typeof auxiliary.usage.context_max === 'number'"> / {{ auxiliary.usage.context_max.toLocaleString() }}</template></span>
      <span v-if="typeof auxiliary.usage.avg_tps === 'number'">{{ auxiliary.usage.avg_tps.toFixed(1) }} tok/s</span>
      <span v-if="typeof auxiliary.usage.total_tokens === 'number'">{{ auxiliary.usage.total_tokens.toLocaleString() }} tokens</span>
    </section>

    <section class="panel chat-transcript">
      <div v-if="!selectedSessionId" class="chat-placeholder">
        <h2>Select a session</h2>
        <p class="muted">Choose an existing session above or create a new one. The full Android send-recovery workflow is not ported yet.</p>
      </div>
      <div v-else-if="resuming || transcriptLoading" class="chat-placeholder">Loading session…</div>
      <div v-else-if="!transcript.length && !liveRows.length && !streamingText" class="chat-placeholder">
        <h2>{{ selectedSession?.title || "Empty session" }}</h2>
        <p class="muted">No transcript messages are currently available.</p>
      </div>
      <div v-else class="chat-message-list">
        <article
          v-for="message in renderedTranscript"
          :key="message.key"
          class="chat-message"
          :class="'chat-message-' + (message.source.role || 'unknown')"
        >
          <header>
            <strong>{{ message.source.role || "Message" }}</strong>
            <span class="muted">{{ formatTimestamp(message.source.timestamp) }}</span>
          </header>
          <template v-for="segment in message.segments" :key="segment.key">
            <p v-if="segment.kind === 'text'">{{ segment.text }}</p>
            <figure v-else-if="segment.attachment.kind === 'image'" class="chat-attachment-image">
              <a :href="segment.attachment.url" target="_blank" rel="noopener noreferrer">
                <img :src="segment.attachment.url" :alt="segment.attachment.name" loading="lazy" crossorigin="use-credentials" />
              </a>
              <figcaption>{{ segment.attachment.name }}</figcaption>
            </figure>
            <div v-else-if="segment.attachment.kind === 'audio'" class="chat-attachment-media">
              <strong>{{ segment.attachment.name }}</strong>
              <audio :src="segment.attachment.url" controls preload="metadata" crossorigin="use-credentials"></audio>
            </div>
            <div v-else-if="segment.attachment.kind === 'video'" class="chat-attachment-media">
              <strong>{{ segment.attachment.name }}</strong>
              <video :src="segment.attachment.url" controls preload="metadata" crossorigin="use-credentials"></video>
            </div>
            <a v-else class="chat-attachment-file" :href="segment.attachment.url" target="_blank" rel="noopener noreferrer" :download="segment.attachment.name">
              <span aria-hidden="true">📎</span>
              <span>{{ segment.attachment.name }}</span>
              <small>{{ segment.attachment.mimeType }}</small>
            </a>
          </template>
          <p v-if="!message.text && !message.attachments.length">{{ message.source.type || "Non-text content" }}</p>
          <details v-if="sessionMessageDisplayReasoningText(message.source)">
            <summary>Reasoning</summary>
            <p>{{ sessionMessageDisplayReasoningText(message.source) }}</p>
          </details>
          <div v-if="message.reactions.length" class="chat-message-reactions" aria-label="Message reactions"><span v-for="reaction in message.reactions" :key="reaction.emoji + reaction.author">{{ reaction.emoji }} <small>{{ reaction.author }}</small></span></div>
        </article>

        <article
          v-for="row in renderedLiveRows"
          :key="row.source.id"
          class="chat-message"
          :class="row.source.role === 'tool' ? 'chat-message-tool' : row.source.role === 'system' ? 'chat-message-system' : 'chat-message-assistant'"
        >
          <header>
            <strong>{{ row.source.role === "tool" ? row.source.toolName : row.source.role === "system" ? (row.source.pluginCard ? "Plugin · " + row.source.pluginCard.pluginId : "Hermes notice") : "Assistant" }}</strong>
            <span v-if="row.source.status" class="muted">{{ row.source.status }}</span>
            <span v-else class="muted">Live segment</span>
          </header>
          <span
            v-if="row.source.role === 'tool' && (row.source.risk === 'medium' || row.source.risk === 'high' || row.source.redacted)"
            class="chat-tool-risk"
            :class="'chat-tool-risk-' + (row.source.risk === 'high' ? 'high' : row.source.risk === 'medium' ? 'medium' : 'redacted')"
            role="status"
          >
            {{ row.source.risk === 'high' ? 'Risky output' : row.source.risk === 'medium' ? 'Caution' : 'Redacted' }}
            <template v-if="row.source.redacted && (row.source.risk === 'high' || row.source.risk === 'medium')"> · Redacted</template>
          </span>
          <pre v-if="row.source.role === 'tool'">{{ row.text }}</pre>
          <small v-if="row.source.role === 'tool' && row.source.progressPreview" class="chat-tool-progress">{{ row.source.progressPreview }}</small>
          <div v-else-if="row.source.role === 'system' && row.source.pluginCard" class="chat-plugin-card"><p>{{ row.source.content }}</p><small v-if="row.source.pluginCardSummary">{{ row.source.pluginCardSummary }}</small></div>
          <p v-else-if="row.source.role === 'system'">{{ row.source.content }}</p>
          <template v-else-if="row.source.role === 'assistant'" v-for="segment in row.segments" :key="segment.key">
            <p v-if="segment.kind === 'text'">{{ segment.text }}</p>
            <figure v-else-if="segment.attachment.kind === 'image'" class="chat-attachment-image">
              <a :href="segment.attachment.url" target="_blank" rel="noopener noreferrer">
                <img :src="segment.attachment.url" :alt="segment.attachment.name" loading="lazy" />
              </a>
              <figcaption>{{ segment.attachment.name }}</figcaption>
            </figure>
            <div v-else-if="segment.attachment.kind === 'audio'" class="chat-attachment-media">
              <strong>{{ segment.attachment.name }}</strong>
              <audio :src="segment.attachment.url" controls preload="metadata"></audio>
            </div>
            <div v-else-if="segment.attachment.kind === 'video'" class="chat-attachment-media">
              <strong>{{ segment.attachment.name }}</strong>
              <video :src="segment.attachment.url" controls preload="metadata"></video>
            </div>
            <a v-else class="chat-attachment-file" :href="segment.attachment.url" target="_blank" rel="noopener noreferrer" :download="segment.attachment.name">
              <span aria-hidden="true">📎</span>
              <span>{{ segment.attachment.name }}</span>
              <small>{{ segment.attachment.mimeType }}</small>
            </a>
          </template>
          <details v-if="row.source.reasoning">
            <summary>Reasoning</summary>
            <p>{{ row.source.reasoning }}</p>
          </details>
        </article>

        <article v-if="streamingText || reasoningText || thinkingText" class="chat-message chat-message-assistant chat-message-streaming">
          <header><strong>Assistant</strong><span class="muted">Streaming</span></header>
          <p v-if="thinkingText" class="chat-thinking">{{ thinkingText }}</p>
          <p>{{ streamingText }}</p>
          <details v-if="reasoningText" open>
            <summary>Reasoning</summary>
            <p>{{ reasoningText }}</p>
          </details>
        </article>
      </div>
    </section>

    <p v-if="voiceError || dictationError" class="chat-error" role="alert">{{ voiceError || dictationError }}</p>
    <p v-if="voiceNotice" class="chat-notice" role="status">{{ voiceNotice }}<span v-if="voiceRecording"> · {{ Math.floor(voiceElapsedSeconds / 60) }}:{{ String(voiceElapsedSeconds % 60).padStart(2, "0") }}</span></p>
    <div v-if="voiceRecording" class="voice-recording-panel" role="status" aria-label="Voice note recording">
      <span class="voice-recording-dot" aria-hidden="true"></span>
      <span class="voice-hold-hint" :style="{ opacity: voiceHoldProgress }">{{ voiceHoldHint || "Recording…" }}</span>
      <strong>{{ Math.floor(voiceElapsedSeconds / 60) }}:{{ String(voiceElapsedSeconds % 60).padStart(2, "0") }}</strong>
      <div class="voice-level-meter" role="img" aria-label="Live microphone level">
        <span v-for="(level, index) in voiceLevels" :key="index" :style="{ height: (4 + level * 18) + 'px' }"></span>
      </div>
    </div>
    <form class="panel chat-composer" @submit.prevent="send">
      <label for="chat-prompt">Message</label>
      <div v-if="visiblePromptSuggestion" class="chat-prompt-suggestion" role="status">
        <span class="chat-prompt-suggestion-icon" aria-hidden="true">✦</span>
        <button class="chat-prompt-suggestion-accept" type="button" dir="auto" @click="acceptPromptSuggestion">{{ promptSuggestion }}</button>
        <button class="control chat-prompt-suggestion-dismiss" type="button" aria-label="Dismiss prompt suggestion" @click="dismissPromptSuggestion">Dismiss</button>
      </div>
      <textarea
        id="chat-prompt"
        v-model="draft"
        class="field-input"
        rows="3"
        placeholder="Message Hermes…"
        :disabled="!runtimeSessionId || gateway.status !== 'ready' || sending"
      />
      <input
        ref="fileInput"
        id="chat-attachments"
        type="file"
        multiple
        class="chat-file-input"
        aria-label="Choose chat attachments"
        @change="addSelectedFiles"
      />
      <div v-if="pendingAttachments.length" class="chat-pending-attachments">
        <div v-for="(file, index) in pendingAttachments" :key="`${file.name}-${file.size}-${index}`">
          <span>{{ file.name }} · {{ formatFileSize(file.size) }}</span>
          <button
            v-if="canOptimizeImage(file)"
            class="control"
            type="button"
            :aria-pressed="sendOriginalFor(file)"
            :disabled="sending"
            @click="setSendOriginal(file, !sendOriginalFor(file))"
          >
            {{ sendOriginalFor(file) ? "Original selected" : "Send original" }}
          </button>
          <button class="control" type="button" :disabled="sending" @click="removePendingFile(index)">Remove</button>
        </div>
      </div>
      <div class="chat-composer-footer">
        <span class="muted">
          {{ serverRunning ? "Assistant turn is active; choose how this message should be applied" : replyPaused ? "The gateway paused this turn; new messages will wait in the local queue" : hasPendingSubmission || acceptedTurnPending ? "A previous send is waiting for its turn to start" : runtimeSessionId ? "Connected to runtime session" : "Resume a session to enable chat" }}
        </span>
        <button class="control" type="button" :disabled="sending || voiceRecording || voiceTranscribing || dictating || gateway.status !== 'ready' || !runtimeSessionId" @click="startDictation">
          Dictate
        </button>
        <button v-if="dictating" class="primary-button" type="button" @click="stopDictation(false)">Stop dictation</button>
        <button v-if="dictating" class="control" type="button" @click="stopDictation(true)">Cancel dictation</button>
        <button class="control chat-voice-record-button" type="button" :disabled="sending || voiceTranscribing || dictating || !audioService || gateway.status !== 'ready' || !runtimeSessionId" @pointerdown="beginVoiceHold" @pointermove="moveVoiceHold" @pointerup="endVoiceHold" @pointercancel="cancelVoiceHold" @lostpointercapture="cancelVoiceHold" @click="handleVoiceButtonClick">
          {{ voiceTranscribing ? "Transcribing…" : voiceRecording ? (voiceHoldLocked ? "Recording locked" : "Recording…") : "Hold to record · tap to dictate" }}
        </button>
        <button v-if="voiceRecording" class="control" type="button" @click="stopVoiceRecording(true)">Cancel recording</button>
        <button v-if="voiceRecording" class="primary-button" type="button" @click="stopVoiceRecording()">Stop & transcribe</button>
        <button class="control" type="button" :disabled="sending || gateway.status !== 'ready' || !runtimeSessionId" @click="fileInput?.click()">
          Attach files
        </button>
        <label v-if="serverRunning || replyPaused || hasPendingSubmission || acceptedTurnPending" class="chat-busy-mode-control">
          <span>When busy</span>
          <select v-model="busySendMode" class="field-input" :disabled="sending || stopRequested">
            <option value="CORRECT">Replace current direction</option>
            <option value="GUIDE">Guide current turn</option>
            <option value="QUEUE">Queue after current turn</option>
            <option value="INTERRUPT">Interrupt then replace</option>
          </select>
        </label>
        <button v-if="serverRunning || replyPaused" class="control" type="button" :disabled="stopRequested || gateway.status !== 'ready'" @click="stopCurrentTurn">
          {{ stopRequested ? "Stopping…" : "Stop" }}
        </button>
        <button v-if="serverRunning || replyPaused || hasPendingSubmission || acceptedTurnPending" class="control" type="button" :disabled="!canQueue && !canSubmitSlashCommand" @click="queuePrompt">
          {{ sending ? "Queueing…" : "Queue" }}
        </button>
        <button class="primary-button" type="submit" :disabled="!canSend && !canSubmitSlashCommand">
          {{ sending ? "Sending…" : (serverRunning || replyPaused || acceptedTurnPending || hasPendingSubmission) && (replyPaused || busySendMode === "QUEUE") ? "Queue locally" : serverRunning && busySendMode === "INTERRUPT" ? "Interrupt & replace" : serverRunning && busySendMode === "GUIDE" ? "Guide" : serverRunning && busySendMode === "CORRECT" ? "Replace" : acceptedTurnPending || hasPendingSubmission ? "Queue locally" : "Send" }}
        </button>
      </div>
    </form>
  </section>
</template>

<style scoped>
.chat-page { display: grid; gap: 16px; min-width: 0; }
.chat-prompt-suggestion { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; padding: 8px 10px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: 12px; background: color-mix(in srgb, var(--md-sys-color-surface-variant) 48%, transparent); }
.chat-prompt-suggestion-icon { flex: 0 0 auto; color: var(--md-sys-color-primary); }
.chat-prompt-suggestion-accept { flex: 1 1 auto; min-width: 0; padding: 5px 0; border: 0; background: transparent; color: var(--md-sys-color-on-surface-variant); text-align: start; overflow-wrap: anywhere; cursor: pointer; }
.chat-prompt-suggestion-accept:focus-visible { outline: 2px solid var(--md-sys-color-primary); outline-offset: 3px; border-radius: 4px; }
.chat-prompt-suggestion-dismiss { flex: 0 0 auto; }
.chat-modal-backdrop { position: fixed; inset: 0; z-index: 1000; display: grid; place-items: center; padding: 18px; background: rgb(0 0 0 / 48%); }
.chat-model-dialog { width: min(560px, 100%); max-height: min(82vh, 760px); overflow: auto; display: grid; gap: 12px; box-shadow: 0 18px 54px rgb(0 0 0 / 24%); }
.chat-model-dialog h2, .chat-model-dialog p { margin: 0; }
.chat-model-dialog-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.chat-model-dialog-header p { margin-top: 5px; }
.chat-model-list { display: grid; gap: 5px; max-height: 36vh; overflow: auto; }
.chat-model-option { display: flex; align-items: center; justify-content: space-between; gap: 12px; text-align: start; padding: 11px 12px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-medium); color: var(--md-sys-color-on-surface); background: var(--md-sys-color-surface-container-low); cursor: pointer; }
.chat-model-option:disabled { opacity: .55; cursor: wait; }
.chat-model-option small { color: var(--md-sys-color-primary); }
.chat-model-choice { display: flex; align-items: stretch; gap: 6px; }
.chat-model-choice .chat-model-option { flex: 1; min-width: 0; }
.chat-model-option-label { display: grid; gap: 3px; min-width: 0; }
.chat-model-provider { color: var(--md-sys-color-on-surface-variant) !important; font-size: 12px; }
.chat-model-capabilities { color: var(--md-sys-color-on-surface-variant); font-size: 11px; line-height: 1.35; font-weight: 400; }
.chat-provider-usage { margin: 8px 0; padding: 5px 9px; border-radius: var(--hermes-shape-small); background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: 12px; }
.chat-provider-usage-critical { background: var(--md-sys-color-error-container); color: var(--md-sys-color-on-error-container); }
.chat-model-provider-group { border-bottom: 1px solid var(--md-sys-color-outline-variant); }
.chat-model-provider-header { display: flex; width: 100%; align-items: center; justify-content: space-between; gap: 12px; padding: 10px 12px; border: 0; border-radius: var(--hermes-shape-medium); color: var(--md-sys-color-on-surface); background: var(--md-sys-color-surface-container-low); text-align: start; cursor: pointer; }
.chat-model-provider-header:disabled { opacity: .55; cursor: wait; }
.chat-model-provider-heading { display: grid; gap: 4px; min-width: 0; }
.chat-model-provider-heading > small { color: var(--md-sys-color-on-surface-variant); font-size: 11px; font-weight: 400; }
.chat-model-provider-heading .chat-provider-usage { width: fit-content; margin: 2px 0; padding: 3px 7px; }
.chat-model-provider-chevron { flex: 0 0 auto; color: var(--md-sys-color-primary); font-size: 20px; }
.chat-model-provider-options { display: grid; gap: 6px; padding: 8px 0 12px; }
.chat-model-entry { display: grid; gap: 5px; }
.chat-daybreak-toggle { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 5px 10px 7px 12px; margin-inline-start: 8px; border-inline-start: 2px solid var(--md-sys-color-primary); color: var(--md-sys-color-on-surface); font-size: 12px; }
.chat-daybreak-toggle span { display: grid; gap: 2px; }
.chat-daybreak-toggle small { color: var(--md-sys-color-on-surface-variant); font-size: 11px; }
.chat-daybreak-toggle input { width: 34px; height: 20px; accent-color: var(--md-sys-color-primary); }
.chat-model-pin { flex: 0 0 auto; min-width: 64px; }
.chat-model-pinned { display: grid; gap: 6px; padding-bottom: 10px; margin-bottom: 5px; border-bottom: 1px solid var(--md-sys-color-outline-variant); }
.chat-model-pinned h3 { margin: 0; color: var(--md-sys-color-on-surface-variant); font-size: 13px; font-weight: 600; }
.chat-model-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }
.chat-btw-dialog { width: min(620px, 100%); }
.chat-update-progress { display: grid; gap: 8px; }
.chat-compress-progress { display: flex; align-items: center; gap: 10px; color: var(--md-sys-color-on-surface-variant); font-size: 12px; }
.chat-update-progress header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.chat-update-progress p { margin: 0; }
.chat-update-progress pre { max-height: 260px; overflow: auto; margin: 0; padding: 10px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-low); white-space: pre-wrap; overflow-wrap: anywhere; font: 11px/1.5 var(--hermes-font-mono); }
.chat-btw-question, .chat-btw-answer { padding: 12px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-low); }
.chat-btw-question strong, .chat-btw-answer strong { color: var(--md-sys-color-primary); font-size: 12px; }
.chat-btw-question p, .chat-btw-answer p { margin: 7px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 13px; line-height: 1.55; }
.chat-btw-answer header { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.chat-btw-loading { display: flex; align-items: center; gap: 10px; color: var(--md-sys-color-on-surface-variant); font-size: 12px; }
.chat-btw-spinner { width: 18px; height: 18px; border: 2px solid var(--md-sys-color-outline-variant); border-top-color: var(--md-sys-color-primary); border-radius: 50%; animation: chat-btw-spin .8s linear infinite; }
@keyframes chat-btw-spin { to { transform: rotate(360deg); } }
.chat-heading, .chat-toolbar, .chat-composer-footer { display: flex; align-items: center; gap: 10px; }
.chat-heading { justify-content: space-between; }
.chat-heading h1, .chat-heading p { margin: 0; }
.chat-heading p { margin-top: 5px; }
.chat-connection { border: 1px solid var(--md-sys-color-outline); border-radius: 999px; padding: 5px 10px; color: var(--md-sys-color-on-surface-variant); font-size: 11px; text-transform: uppercase; }
.chat-connected { border-color: var(--hermes-status-success); color: var(--hermes-status-success); }
.chat-toolbar { flex-wrap: wrap; }
.chat-toolbar label { font-size: 12px; font-weight: 600; }
.chat-toolbar select { flex: 1; min-width: 180px; }
.chat-error { color: var(--md-sys-color-error); font-size: 12px; }
.chat-notice { color: var(--md-sys-color-on-surface-variant); font-size: 12px; }
.chat-transcript { min-height: 300px; }
.chat-approval-prompt { display: grid; gap: 10px; padding: 14px; border: 1px solid var(--md-sys-color-outline-variant); border-inline-start: 3px solid var(--md-sys-color-tertiary); border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container-low); }
.chat-clarify-prompt { display: grid; gap: 12px; padding: 16px; border: 1px solid var(--md-sys-color-outline-variant); border-inline-start: 3px solid var(--md-sys-color-primary); border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container-low); }
.chat-clarify-header { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; flex-wrap: wrap; }
.chat-clarify-header > div { display: grid; gap: 3px; }
.chat-clarify-header .muted, .chat-clarify-count { font-size: 12px; color: var(--md-sys-color-on-surface-variant); }
.chat-clarify-count { padding: 4px 9px; border-radius: 999px; background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.chat-clarify-question { display: grid; gap: 9px; padding-top: 10px; border-top: 1px solid var(--md-sys-color-outline-variant); }
.chat-clarify-question > p { margin: 0; line-height: 1.55; white-space: pre-wrap; overflow-wrap: anywhere; }
.chat-clarify-choices { display: flex; flex-wrap: wrap; gap: 7px; }
.chat-clarify-choice { min-height: 36px; padding: 7px 12px; border: 1px solid var(--md-sys-color-outline); border-radius: 999px; background: var(--md-sys-color-surface-container); color: var(--md-sys-color-on-surface); cursor: pointer; }
.chat-clarify-choice-selected { border-color: var(--md-sys-color-primary); background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.chat-clarify-choice:disabled { opacity: .55; cursor: wait; }
.chat-clarify-custom { display: grid; gap: 5px; font-size: 12px; color: var(--md-sys-color-on-surface-variant); }
.chat-clarify-locked { display: grid; gap: 4px; padding: 10px 12px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.chat-clarify-actions { display: flex; justify-content: flex-end; gap: 8px; flex-wrap: wrap; }

.chat-approval-prompt header { display: flex; justify-content: space-between; align-items: center; gap: 10px; flex-wrap: wrap; }
.chat-approval-prompt p { margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; line-height: 1.5; }
.chat-approval-reason { display: grid; gap: 5px; font-size: 12px; }
.chat-vault-prompt { display: grid; gap: 10px; padding: 14px; border: 1px solid var(--md-sys-color-outline-variant); border-inline-start: 3px solid var(--md-sys-color-primary); border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container-low); }
.chat-vault-prompt header, .chat-vault-actions { display: flex; align-items: center; justify-content: space-between; gap: 10px; flex-wrap: wrap; }
.chat-vault-prompt form { display: grid; gap: 8px; }
.chat-vault-prompt p { margin: 0; font-size: 12px; line-height: 1.5; }
.chat-vault-prompt label { font-size: 12px; font-weight: 600; }
.chat-outbox { display: grid; gap: 10px; }
.chat-outbox > header, .chat-outbox-row > div { display: flex; align-items: center; justify-content: space-between; gap: 10px; font-size: 11px; }
.chat-outbox-row { padding: 10px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-low); }
.chat-outbox-row p { margin: 7px 0; white-space: pre-wrap; overflow-wrap: anywhere; font-size: 12px; }
.chat-outbox-row small { color: var(--md-sys-color-on-surface-variant); }
.chat-outbox-attachments { margin: 6px 0; padding-inline-start: 18px; color: var(--md-sys-color-on-surface-variant); font-size: 11px; }
.chat-file-input { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
.chat-pending-attachments { display: grid; gap: 6px; }
.chat-pending-attachments > div { display: flex; align-items: center; justify-content: space-between; gap: 10px; padding: 8px 10px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-low); font-size: 11px; }
.chat-outbox-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; margin-top: 10px; }
.chat-message-list { display: grid; gap: 10px; max-height: 60vh; overflow: auto; }
.chat-placeholder { padding: 44px 14px; text-align: center; color: var(--md-sys-color-on-surface-variant); }
.chat-placeholder h2 { margin: 0 0 8px; }
.chat-message { min-width: 0; padding: 13px; border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container-low); }
.chat-message-user { background: var(--md-sys-color-surface-container-high); }
.chat-message-tool { border-inline-start: 3px solid var(--md-sys-color-tertiary); }
.chat-tool-risk { display: inline-flex; align-items: center; width: fit-content; margin-top: 8px; font-size: 11px; font-weight: 600; }
.chat-tool-risk-high { color: var(--md-sys-color-error); }
.chat-tool-risk-medium, .chat-tool-risk-redacted { color: var(--md-sys-color-tertiary); }
.chat-tool-progress { display: block; margin-top: 6px; color: var(--md-sys-color-on-surface-variant); font-size: 11px; line-height: 1.45; white-space: pre-wrap; overflow-wrap: anywhere; }
.chat-message header { display: flex; align-items: center; gap: 8px; font-size: 11px; }
.chat-message header .muted { margin-inline-start: auto; }
.chat-message p, .chat-message pre { margin: 9px 0 0; white-space: pre-wrap; overflow-wrap: anywhere; font: inherit; font-size: 13px; line-height: 1.55; }
.chat-message pre { font-family: var(--hermes-font-mono); font-size: 11px; }
.chat-message details { margin-top: 8px; font-size: 11px; color: var(--md-sys-color-on-surface-variant); }
.chat-message details summary { cursor: pointer; }
.chat-thinking { color: var(--md-sys-color-on-surface-variant); font-style: italic; }
.chat-message-streaming { border: 1px dashed var(--md-sys-color-primary); }
.chat-voice-record-button { touch-action:none; user-select:none; -webkit-user-select:none; }.voice-recording-panel { display:flex; align-items:center; gap:10px; min-height:34px; padding:6px 10px; border-radius:12px; background:var(--md-sys-color-surface-container); }.voice-hold-hint { flex:1; min-width:0; font-size:12px; color:var(--md-sys-color-on-surface-variant); }.voice-recording-dot { width:10px; height:10px; flex:0 0 10px; border-radius:50%; background:var(--md-sys-color-error); animation:voice-record-pulse 1.2s ease-in-out infinite alternate; }.voice-level-meter { display:flex; align-items:center; gap:2px; height:22px; min-width:0; overflow:hidden; }.voice-level-meter span { width:3px; min-height:4px; border-radius:2px; background:var(--md-sys-color-primary); }@keyframes voice-record-pulse { from{opacity:1}to{opacity:.35} }.chat-composer { display: grid; gap: 10px; }
.chat-composer label { font-size: 12px; font-weight: 600; }
.chat-composer textarea { width: 100%; resize: vertical; }
.chat-composer-footer { justify-content: space-between; }
.chat-busy-mode-control { display: inline-flex; align-items: center; gap: 7px; font-size: 11px; color: var(--md-sys-color-on-surface-variant); }
.chat-busy-mode-control .field-input { width: auto; min-width: 180px; max-width: min(48vw, 280px); padding: 7px 10px; font-size: 11px; }
@media (max-width: 600px) {
  .chat-toolbar { align-items: stretch; }
  .chat-toolbar label { flex-basis: 100%; }
  .chat-toolbar select { flex-basis: 100%; }
  .chat-heading { align-items: flex-start; }
}

.chat-attachment-image {
  display: grid;
  justify-items: start;
  gap: 5px;
  max-width: min(100%, 520px);
  margin: 10px 0 4px;
}
.chat-attachment-image a { display: block; max-width: 100%; }
.chat-attachment-image img {
  display: block;
  max-width: 100%;
  max-height: 420px;
  width: auto;
  height: auto;
  object-fit: contain;
  border-radius: var(--hermes-shape-medium, 14px);
  background: var(--md-sys-color-surface-container-high);
}
.chat-attachment-image figcaption,
.chat-attachment-media strong,
.chat-attachment-file small {
  color: var(--md-sys-color-on-surface-variant);
  font-size: 11px;
  overflow-wrap: anywhere;
}
.chat-attachment-media {
  display: grid;
  gap: 7px;
  width: min(100%, 520px);
  margin: 10px 0 4px;
}
.chat-attachment-media audio,
.chat-attachment-media video { width: 100%; max-width: 100%; }
.chat-attachment-file {
  display: flex;
  align-items: center;
  gap: 9px;
  width: fit-content;
  max-width: 100%;
  margin: 9px 0 4px;
  padding: 9px 12px;
  border: 1px solid var(--md-sys-color-outline-variant);
  border-radius: var(--hermes-shape-medium, 14px);
  color: var(--md-sys-color-on-surface);
  text-decoration: none;
  overflow-wrap: anywhere;
}
.chat-attachment-file:hover { background: var(--md-sys-color-surface-container-high); }
.chat-attachment-file small { margin-inline-start: auto; }
</style>
