<script setup lang="ts">
import { computed, defineAsyncComponent, nextTick, onMounted, onUnmounted, ref, shallowRef, watch } from "vue";
import { applyTheme } from "./themes/applyTheme";
import { themeOptions, resolveMode, type ThemeName, type ThemeMode } from "./themes/registry";
import {
  connectWithPassword,
  connectWithToken,
  deriveAuthMode,
  mintWebSocketTicket,
  probeGatewayAuth,
  type AuthenticatedGatewayCredential,
  type GatewayAuthInfo
} from "./features/auth/authService";
import { DEFAULT_BASE_URL, ServerEndpoint } from "./services/network/serverEndpoint";
import { HermesGatewaySocket, type GatewayConnectionStatus } from "./services/gateway/gatewaySocket";
import { GatewayReconnectPolicy } from "./services/gateway/reconnectPolicy";
import { gatewayNotificationCopy, shouldDeliverGatewayNotification, type GatewayNotificationPermission } from "./services/notifications/browserNotifications";
import { HermesApiError } from "./services/http/httpClient";
import type { IncomingGatewayFrame } from "./services/gateway/jsonRpc";
import { HermesSessionService } from "./services/sessions/sessionService";
const SessionHistoryView = defineAsyncComponent(() => import("./features/sessions/SessionHistoryView.vue"));
const ChatView = defineAsyncComponent(() => import("./features/chat/ChatView.vue"));
import { deriveOutboxScope } from "./features/chat/outboxScope";
const CronJobsView = defineAsyncComponent(() => import("./features/cron/CronJobsView.vue"));
import { HermesCronService } from "./services/cron/cronService";
const WebhooksView = defineAsyncComponent(() => import("./features/webhooks/WebhooksView.vue"));
import { HermesWebhookService } from "./services/webhooks/webhookService";
const ProfilesView = defineAsyncComponent(() => import("./features/profiles/ProfilesView.vue"));
import { HermesProfileService } from "./services/profiles/profileService";
const BotsView = defineAsyncComponent(() => import("./features/bots/BotsView.vue"));
import { HermesBotRosterService } from "./services/bots/botRosterService";
const AnalyticsView = defineAsyncComponent(() => import("./features/analytics/AnalyticsView.vue"));
import { HermesAnalyticsService } from "./services/analytics/analyticsService";
const AchievementsView = defineAsyncComponent(() => import("./features/achievements/AchievementsView.vue"));
import { HermesAchievementsService } from "./services/achievements/achievementsService";
const LogsView = defineAsyncComponent(() => import("./features/logs/LogsView.vue"));
import { HermesLogsService } from "./services/logs/logsService";
const PairingView = defineAsyncComponent(() => import("./features/pairing/PairingView.vue"));
import { HermesPairingService } from "./services/pairing/pairingService";
const KeysView = defineAsyncComponent(() => import("./features/keys/KeysView.vue"));
import { HermesKeysService } from "./services/keys/keysService";
const BillingView = defineAsyncComponent(() => import("./features/billing/BillingView.vue"));
import { HermesBillingService } from "./services/billing/billingService";
const ProvidersView = defineAsyncComponent(() => import("./features/providers/ProvidersView.vue"));
import { HermesProvidersService } from "./services/providers/providersService";
const LocalModelsView = defineAsyncComponent(() => import("./features/localModels/LocalModelsView.vue"));
import { HermesLocalModelsService } from "./services/localModels/localModelsService";
const MemoryView = defineAsyncComponent(() => import("./features/memory/MemoryView.vue"));
import { HermesMemoryService } from "./services/memory/memoryService";
const SkillsView = defineAsyncComponent(() => import("./features/skills/SkillsView.vue"));
import { HermesSkillsService } from "./services/skills/skillsService";
const ModelsView = defineAsyncComponent(() => import("./features/models/ModelsView.vue"));
import { HermesModelService } from "./services/models/modelService";
const SystemView = defineAsyncComponent(() => import("./features/system/SystemView.vue"));
import { HermesSystemService } from "./services/system/systemService";
const McpServersView = defineAsyncComponent(() => import("./features/mcp/McpServersView.vue"));
import { HermesMcpService } from "./services/mcp/mcpService";
const ToolsetsView = defineAsyncComponent(() => import("./features/toolsets/ToolsetsView.vue"));
import { HermesToolsetsService } from "./services/toolsets/toolsetsService";
const PluginsView = defineAsyncComponent(() => import("./features/plugins/PluginsView.vue"));
import { HermesPluginsService } from "./services/plugins/pluginsService";
const FilesView = defineAsyncComponent(() => import("./features/files/FilesView.vue"));
import { HermesFilesService } from "./services/files/filesService";
const ProjectsView = defineAsyncComponent(() => import("./features/projects/ProjectsView.vue"));
import { HermesProjectsService } from "./services/projects/projectsService";
const KanbanView = defineAsyncComponent(() => import("./features/kanban/KanbanView.vue"));
import { HermesKanbanService } from "./services/kanban/kanbanService";
const MessagingChannelsView = defineAsyncComponent(() => import("./features/integrations/MessagingChannelsView.vue"));
import { HermesMessagingService } from "./services/messaging/messagingService";
const AccountConnectorsView = defineAsyncComponent(() => import("./features/integrations/AccountConnectorsView.vue"));
import { AccountConnectorsService } from "./services/connectors/accountConnectorsService";
const VaultView = defineAsyncComponent(() => import("./features/vault/VaultView.vue"));
import { HermesVaultService } from "./services/vault/vaultService";
import { HermesAudioService } from "./services/audio/audioService";
const ConfigView = defineAsyncComponent(() => import("./features/config/ConfigView.vue"));
import { HermesConfigService } from "./services/config/configService";
const ConnectionsView = defineAsyncComponent(() => import("./features/connections/ConnectionsView.vue"));
import type { SavedConnectionProfile } from "@hermes-web/shared/types";
import {
  loadSavedConnections,
  persistSavedConnections,
  removeSavedConnection,
  upsertSavedConnection
} from "./services/connections/connectionProfiles";
const HostedRoomsView = defineAsyncComponent(() => import("./features/hostedRooms/HostedRoomsView.vue"));
import { HermesHostedRoomsService } from "./services/hostedRooms/hostedRoomsService";
import { parseWebLaunchIntent } from "./features/share/sharePayload";
import { cleanupExpiredSharedInbox, readSharedInbox, writeSharedInbox, type SharedInboxRecord } from "./features/share/sharedInboxStore";
const ProfileLockPanel = defineAsyncComponent(() => import("./features/profiles/ProfileLockPanel.vue"));
import { isProfileLockDestinationAllowed, isProfileLockProfileAllowed, profileLockPolicyState, refreshProfileLockPolicy } from "./services/profiles/profileLockRuntime";
import { PROFILE_LOCK_STORAGE_KEY } from "./services/profiles/profileLockStore";
import { getShellMessage, getShellViewTitle, type ShellLocale } from "./i18n/shellLocale";

const storedTheme = localStorage.getItem("hermes-theme");
const storedMode = localStorage.getItem("hermes-mode");
const storedDirection = localStorage.getItem("hermes-direction");
const storedLocale = localStorage.getItem("hermes-locale");
const theme = ref<ThemeName>(themeOptions.some((item) => item.id === storedTheme) ? storedTheme as ThemeName : "default");
const mode = ref<ThemeMode>(storedMode === "light" || storedMode === "dark" ? storedMode : "system");
const direction = ref<"ltr" | "rtl">(storedDirection === "rtl" ? "rtl" : "ltr");
const locale = ref<ShellLocale>(storedLocale === "ar" ? "ar" : "en");
function shellText(key: Parameters<typeof getShellMessage>[1]): string { return getShellMessage(locale.value, key); }
const activeViewTitle = computed(() => getShellViewTitle(locale.value, activeView.value));
const systemDark = ref(window.matchMedia("(prefers-color-scheme: dark)").matches);
const resolvedMode = computed(() => resolveMode(mode.value, systemDark.value));
const currentThemeLabel = computed(() => themeOptions.find((item) => item.id === theme.value)?.label ?? "Default / Slate");
const media = window.matchMedia("(prefers-color-scheme: dark)");
const browserNotificationsSupported = typeof Notification !== "undefined";
const browserNotificationPermission = ref<GatewayNotificationPermission>(
  browserNotificationsSupported ? Notification.permission : "unsupported"
);
const browserNotificationsEnabled = ref(false);
function restoreBrowserNotificationPreference(): void {
  if (!browserNotificationsSupported) return;
  browserNotificationPermission.value = Notification.permission;
  try {
    browserNotificationsEnabled.value = Notification.permission === "granted" &&
      localStorage.getItem("hermes-browser-notifications") === "true";
  } catch {
    browserNotificationsEnabled.value = false;
  }
}
async function toggleBrowserNotifications(): Promise<void> {
  if (!browserNotificationsSupported) return;
  if (browserNotificationsEnabled.value) {
    browserNotificationsEnabled.value = false;
    try { localStorage.setItem("hermes-browser-notifications", "false"); } catch { /* preference remains session-local */ }
    return;
  }
  try {
    const permission = Notification.permission === "granted" ? "granted" : await Notification.requestPermission();
    browserNotificationPermission.value = permission;
    browserNotificationsEnabled.value = permission === "granted";
    try { localStorage.setItem("hermes-browser-notifications", String(permission === "granted")); } catch { /* preference remains session-local */ }
  } catch {
    browserNotificationPermission.value = Notification.permission;
    browserNotificationsEnabled.value = false;
  }
}
function notifyForGatewayActivity(kind: "notification" | "server-request", eventType = ""): void {
  if (!browserNotificationsSupported ||
      !shouldDeliverGatewayNotification(browserNotificationsEnabled.value, document.hidden, browserNotificationPermission.value)) return;
  const copy = gatewayNotificationCopy(kind, eventType);
  try {
    const notification = new Notification(copy.title, { body: copy.body, tag: copy.tag, silent: true });
    notification.onclick = () => {
      window.focus();
      notification.close();
    };
  } catch {
    // Browser/OS notification surfaces can reject delivery after permission was granted.
  }
}
const updateSystemMode = (event: MediaQueryListEvent) => { systemDark.value = event.matches; };

const savedConnections = ref<SavedConnectionProfile[]>(loadSavedConnections());
const storedConnectionId = localStorage.getItem("hermes-active-connection")?.trim() || "";
const initialConnection = profileLockPolicyState.value.enabled ? undefined : savedConnections.value.find(profile => profile.id === storedConnectionId);
const activeConnectionId = ref(initialConnection?.id ?? "");
const lockedEndpoint = profileLockPolicyState.value.enabled ? profileLockPolicyState.value.target?.connectionEndpoint : null;
const serverUrl = ref(lockedEndpoint ?? initialConnection?.baseUrl ?? DEFAULT_BASE_URL);
const outboxScope = ref("");
const activeProfileId = ref(localStorage.getItem("hermes-active-profile")?.trim() || "default");
const switchingProfileId = ref<string | null>(null);
const authInfo = ref<GatewayAuthInfo | null>(null);
const selectedProvider = ref("");
const token = ref("");
const proxyManagedAuth = computed(() => typeof window !== "undefined" && window.__HERMES_WEB_CONFIG__?.proxyManagedAuth === true);
const username = ref("");
const password = ref("");
const authMessage = ref("");
const authError = ref("");
const transportWarning = ref("");
const authState = ref<"idle" | "probing" | "ready" | "connecting" | "authenticated" | "error">("idle");
const gatewayCredential = ref<AuthenticatedGatewayCredential | null>(null);
const sessionService = shallowRef<HermesSessionService | null>(null);
const cronService = shallowRef<HermesCronService | null>(null);
const webhookService = shallowRef<HermesWebhookService | null>(null);
const profileService = shallowRef<HermesProfileService | null>(null);
const botRosterService = shallowRef<HermesBotRosterService | null>(null);
const analyticsService = shallowRef<HermesAnalyticsService | null>(null);
const achievementsService = shallowRef<HermesAchievementsService | null>(null);
const logsService = shallowRef<HermesLogsService | null>(null);
const pairingService = shallowRef<HermesPairingService | null>(null);
const keysService = shallowRef<HermesKeysService | null>(null);
const billingService = shallowRef<HermesBillingService | null>(null);
const providersService = shallowRef<HermesProvidersService | null>(null);
const localModelsService = shallowRef<HermesLocalModelsService | null>(null);
const memoryService = shallowRef<HermesMemoryService | null>(null);
const skillsService = shallowRef<HermesSkillsService | null>(null);
const modelService = shallowRef<HermesModelService | null>(null);
const systemService = shallowRef<HermesSystemService | null>(null);
const mcpService = shallowRef<HermesMcpService | null>(null);
const toolsetsService = shallowRef<HermesToolsetsService | null>(null);
const pluginsService = shallowRef<HermesPluginsService | null>(null);
const filesService = shallowRef<HermesFilesService | null>(null);
const projectsService = shallowRef<HermesProjectsService | null>(null);
const kanbanService = shallowRef<HermesKanbanService | null>(null);
const messagingService = shallowRef<HermesMessagingService | null>(null);
const accountConnectorsService = shallowRef<AccountConnectorsService | null>(null);
const vaultService = shallowRef<HermesVaultService | null>(null);
const audioService = shallowRef<HermesAudioService | null>(null);
const configService = shallowRef<HermesConfigService | null>(null);
const hostedRoomsService = shallowRef<HermesHostedRoomsService | null>(null);
const pairingRefreshKey = ref(0);
const messagingRefreshKey = ref(0);
const projectsRefreshKey = ref(0);
const cronRefreshKey = ref(0);
const activeView = ref<"overview" | "connections" | "config" | "sessions" | "chat" | "localModels" | "memory" | "skills" | "models" | "cron" | "webhooks" | "profiles" | "bots" | "analytics" | "achievements" | "logs" | "pairing" | "keys" | "billing" | "providers" | "system" | "mcp" | "toolsets" | "plugins" | "files" | "kanban" | "messaging" | "accountConnectors" | "vault" | "projects" | "hostedRooms">("overview");
const launchIntent = parseWebLaunchIntent(new URL(window.location.href));
const sharedDraft = ref<string | null>(launchIntent.sharedDraft);
const sharedFiles = ref<File[]>([]);
const sharedFileFailures = ref<string[]>([]);
const shareInboxRecord = shallowRef<SharedInboxRecord | null>(null);
const shareInboxError = ref(launchIntent.shareInboxError);
const launchShortcut = ref(launchIntent.shortcut);
const startNewChat = ref(false);
if (launchIntent.cleanUrl !== window.location.href) {
  window.history.replaceState(window.history.state, "", launchIntent.cleanUrl);
}
const gatewayStatus = ref<GatewayConnectionStatus>("disconnected");
const gatewayEventCount = ref(0);
const serverRequestCount = ref(0);
const lastGatewayEvent = ref("");
let gatewaySocket: HermesGatewaySocket | null = null;
const reconnectPolicy = new GatewayReconnectPolicy();
const GATEWAY_READY_TIMEOUT_MS = 15_000;
let reconnectRequested = false;
let reconnectInFlight = false;
let reconnectTimer: number | null = null;
let readyTimer: number | null = null;
let reconnectGeneration = 0;
let gatewayAttachGeneration = 0;
let revertingLockedEndpoint = false;
let pendingLockedProfile: string | null = null;

const authMode = computed(() => authInfo.value ? deriveAuthMode(authInfo.value, selectedProvider.value) : null);

watch([gatewayStatus, authState, sharedDraft, () => sharedFiles.value.length], ([status, auth]) => {
  if (auth !== "authenticated") return;
  if (launchShortcut.value === "history") {
    activeView.value = "sessions";
    launchShortcut.value = null;
    return;
  }
  if (status === "ready" && (sharedDraft.value !== null || sharedFiles.value.length > 0 || launchShortcut.value === "new-chat")) {
    activeView.value = "chat";
    if (launchShortcut.value === "new-chat") startNewChat.value = true;
    launchShortcut.value = null;
  }
});
async function persistShareInbox(): Promise<void> {
  const previous = shareInboxRecord.value;
  const record: SharedInboxRecord = {
    text: previous?.text ?? null,
    files: sharedFiles.value,
    failed: sharedFileFailures.value,
    createdAt: previous?.createdAt ?? Date.now()
  };
  try {
    await writeSharedInbox(record);
    shareInboxRecord.value = record.text || record.files.length || record.failed.length ? record : null;
  } catch {
    shareInboxError.value = true;
  }
}
function clearSharedDraft(): void {
  sharedDraft.value = null;
  if (shareInboxRecord.value) {
    shareInboxRecord.value = { ...shareInboxRecord.value, text: null };
    void persistShareInbox();
  }
}
function removeSharedFiles(removed: readonly File[]): void {
  if (!removed.length) return;
  const keys = new Set(removed);
  sharedFiles.value = sharedFiles.value.filter(file => !keys.has(file));
  if (shareInboxRecord.value) {
    shareInboxRecord.value = { ...shareInboxRecord.value, files: sharedFiles.value };
    void persistShareInbox();
  }
}

watch([activeView, profileLockPolicyState], ([destination, policy]) => {
  if (policy.enabled && !isProfileLockDestinationAllowed(destination)) {
    activeView.value = "overview";
  }
}, { flush: "sync" });
const canValidateCredentials = computed(() => {
  if (authState.value !== "ready") return false;
  if (authMode.value === "token") return token.value.trim().length > 0;
  if (authMode.value === "password") return username.value.trim().length > 0 && password.value.length > 0;
  return false;
});
const connectionLabel = computed(() => {
  if (gatewayStatus.value === "ready") return "Gateway ready";
  if (gatewayStatus.value === "open") return "WebSocket open";
  if (gatewayStatus.value === "connecting") return "Opening gateway";
  if (gatewayStatus.value === "error") return "Gateway error";
  if (gatewayStatus.value === "auth-expired") return "Gateway authentication expired";
  if (gatewayStatus.value === "closed") return "Gateway closed";
  return ({
    idle: "Not connected",
    probing: "Checking dashboard",
    ready: "Ready to authenticate",
    connecting: "Authenticating",
    authenticated: "Authenticated",
    error: "Connection error"
  })[authState.value];
});

watch([theme, resolvedMode], ([nextTheme, nextMode]) => {
  applyTheme(nextTheme, nextMode);
  localStorage.setItem("hermes-theme", nextTheme);
  localStorage.setItem("hermes-mode", mode.value);
}, { immediate: true });
watch(direction, (value) => {
  document.documentElement.dir = value;
  localStorage.setItem("hermes-direction", value);
}, { immediate: true });
watch(locale, (value) => {
  document.documentElement.lang = value;
  localStorage.setItem("hermes-locale", value);
}, { immediate: true });
function clearReconnectTimer(): void {
  if (reconnectTimer !== null) window.clearTimeout(reconnectTimer);
  reconnectTimer = null;
}

function clearGatewayReadyTimer(): void {
  if (readyTimer !== null) window.clearTimeout(readyTimer);
  readyTimer = null;
}

function stopGatewayReconnect(): void {
  reconnectRequested = false;
  reconnectGeneration += 1;
  gatewayAttachGeneration += 1;
  reconnectInFlight = false;
  clearReconnectTimer();
  clearGatewayReadyTimer();
  reconnectPolicy.reset();
}

function isTerminalGatewayAuthFailure(cause: unknown): boolean {
  return cause instanceof HermesApiError && (cause.status === 401 || cause.status === 403);
}

function isGatewayServerNotReady(cause: unknown): boolean {
  return cause instanceof HermesApiError && cause.status >= 500;
}

function handleGatewayAuthExpired(): void {
  stopGatewayReconnect();
  gatewayCredential.value = null;
  authState.value = authInfo.value ? "ready" : "error";
  authMessage.value = "";
  authError.value = "Gateway authentication expired. Re-enter your credentials to reconnect.";
}

function scheduleGatewayReconnect(serverNotReady = false): void {
  if (!reconnectRequested || reconnectTimer !== null || reconnectInFlight ||
    gatewayStatus.value === "ready" || !navigator.onLine || document.visibilityState === "hidden") return;
  const delay = reconnectPolicy.nextDelayMs();
  reconnectPolicy.advance(serverNotReady);
  const generation = reconnectGeneration;
  authMessage.value = `Gateway disconnected. Retrying in ${Math.max(1, Math.ceil(delay / 1000))}s…`;
  reconnectTimer = window.setTimeout(() => {
    reconnectTimer = null;
    if (generation === reconnectGeneration) void reconnectGateway();
  }, delay);
}

async function reconnectGateway(): Promise<void> {
  if (!reconnectRequested || reconnectInFlight || gatewayStatus.value === "ready" ||
    !navigator.onLine || document.visibilityState === "hidden") return;
  const generation = reconnectGeneration;
  reconnectInFlight = true;
  let failure: unknown = null;
  try {
    await attachGateway(true);
  } catch (cause) {
    failure = cause;
  } finally {
    if (generation !== reconnectGeneration) return;
    reconnectInFlight = false;
  }
  if (generation !== reconnectGeneration || !failure) return;
  if (isTerminalGatewayAuthFailure(failure)) {
    handleGatewayAuthExpired();
    return;
  }
  authError.value = failure instanceof Error ? failure.message : "Gateway reconnect failed.";
  scheduleGatewayReconnect(isGatewayServerNotReady(failure));
}

function handleNetworkOnline(): void {
  if (!reconnectRequested || gatewayStatus.value === "ready") return;
  clearReconnectTimer();
  reconnectPolicy.reset();
  void reconnectGateway();
}

function handleNetworkOffline(): void {
  clearReconnectTimer();
  if (reconnectRequested) authMessage.value = "Network unavailable. Reconnection will resume when the network returns.";
}

function handleVisibilityChange(): void {
  if (document.visibilityState === "visible" && reconnectRequested && gatewayStatus.value !== "ready") {
    clearReconnectTimer();
    void reconnectGateway();
  }
}

function closeGatewaySocket(): void {
  clearGatewayReadyTimer();
  const previous = gatewaySocket;
  gatewaySocket = null;
  if (previous) {
    previous.onStatus = undefined;
    previous.onFrame = undefined;
    previous.onEvent = undefined;
    previous.disconnect();
  }
  gatewayStatus.value = "disconnected";
}

watch(serverUrl, (nextEndpoint) => {
  if (revertingLockedEndpoint) {
    revertingLockedEndpoint = false;
    return;
  }
  if (profileLockPolicyState.value.enabled) {
    const lockedEndpoint = profileLockPolicyState.value.target?.connectionEndpoint ?? DEFAULT_BASE_URL;
    if (nextEndpoint !== lockedEndpoint) {
      revertingLockedEndpoint = true;
      serverUrl.value = lockedEndpoint;
      authError.value = "Changing the dashboard connection is disabled while the profile lock is active.";
      return;
    }
  }
  const normalizedEndpoint = normalizedConnectionUrl(nextEndpoint);
  const matchingConnection = savedConnections.value.find(profile => profile.baseUrl === normalizedEndpoint);
  activeConnectionId.value = matchingConnection?.id ?? "";
  if (matchingConnection) localStorage.setItem("hermes-active-connection", matchingConnection.id);
  else localStorage.removeItem("hermes-active-connection");
  stopGatewayReconnect();
  closeGatewaySocket();
  authInfo.value = null;
  gatewayCredential.value = null;
  token.value = "";
  username.value = "";
  password.value = "";
  selectedProvider.value = "";
  outboxScope.value = "";
  sessionService.value = null;
  audioService.value = null;
  configService.value = null;
  cronService.value = null;
  webhookService.value = null;
  profileService.value = null;
  analyticsService.value = null;
  achievementsService.value = null;
  logsService.value = null;
  pairingService.value = null;
  keysService.value = null;
  billingService.value = null;
  providersService.value = null;
  localModelsService.value = null;
  memoryService.value = null;
  skillsService.value = null;
  modelService.value = null;
  filesService.value = null;
  projectsService.value = null;
  kanbanService.value = null;
  messagingService.value = null;
  accountConnectorsService.value = null;
  vaultService.value = null;
  hostedRoomsService.value = null;
  botRosterService.value = null;
  activeProfileId.value = "default";
  localStorage.setItem("hermes-active-profile", "default");
  activeView.value = "overview";
  authState.value = "idle";
  authMessage.value = "";
  authError.value = "";
  transportWarning.value = "";
});

async function probeServer(): Promise<void> {
  stopGatewayReconnect();
  closeGatewaySocket();
  gatewayEventCount.value = 0;
  serverRequestCount.value = 0;
  lastGatewayEvent.value = "";
  authState.value = "probing";
  authInfo.value = null;
  gatewayCredential.value = null;
  sessionService.value = null;
  audioService.value = null;
  configService.value = null;
  cronService.value = null;
  webhookService.value = null;
  profileService.value = null;
  analyticsService.value = null;
  achievementsService.value = null;
  logsService.value = null;
  pairingService.value = null;
  keysService.value = null;
  billingService.value = null;
  providersService.value = null;
  localModelsService.value = null;
  memoryService.value = null;
  skillsService.value = null;
  modelService.value = null;
  filesService.value = null;
  projectsService.value = null;
  kanbanService.value = null;
  messagingService.value = null;
  accountConnectorsService.value = null;
  vaultService.value = null;
  hostedRoomsService.value = null;
  botRosterService.value = null;
  activeView.value = "overview";
  authMessage.value = "";
  authError.value = "";
  transportWarning.value = "";
  try {
    const endpoint = ServerEndpoint.parseForBuild(serverUrl.value);
    transportWarning.value = endpoint.securityWarning ?? "";
    const info = await probeGatewayAuth({ endpoint });
    if (!info) throw new Error("The dashboard did not return a supported authentication status.");
    authInfo.value = info;
    selectedProvider.value = info.providers[0]?.name ?? "";
    token.value = proxyManagedAuth.value ? "proxy-managed" : info.extractedToken ?? "";
    authState.value = "ready";
    authMessage.value = info.authRequired
      ? "Dashboard authentication is required. Choose one of the methods advertised by the server."
      : proxyManagedAuth.value
        ? "A protected server-side gateway credential is in use. No Hermes token is exposed to this browser."
        : "Dashboard is reachable without an authentication gate. Enter the session token if it was not detected automatically.";
  } catch (error) {
    authState.value = "error";
    authError.value = error instanceof Error ? error.message : "Could not reach the Hermes dashboard.";
  }
}

async function attachGateway(refreshTicket: boolean): Promise<void> {
  if (!gatewayCredential.value) throw new Error("No authenticated gateway credential is available.");
  const attachGeneration = ++gatewayAttachGeneration;
  clearReconnectTimer();
  clearGatewayReadyTimer();
  const endpoint = ServerEndpoint.parseForBuild(serverUrl.value);
  let credential = gatewayCredential.value;

  if (refreshTicket && credential.mode === "password") {
    const ticket = await mintWebSocketTicket(endpoint);
    if (attachGeneration !== gatewayAttachGeneration) return;
    credential = {
      ...credential,
      credential: ticket.ticket,
      ...(ticket.ttlSeconds === undefined ? {} : { ticketTtlSeconds: ticket.ttlSeconds })
    };
    gatewayCredential.value = credential;
  }

  if (attachGeneration !== gatewayAttachGeneration) return;
  closeGatewaySocket();
  const socket = new HermesGatewaySocket();
  gatewaySocket = socket;
  gatewayStatus.value = "connecting";
  socket.onStatus = (status) => {
    if (gatewaySocket !== socket) return;
    gatewayStatus.value = status;
    if (status === "ready") {
      clearGatewayReadyTimer();
      reconnectPolicy.reset();
      authError.value = "";
      authMessage.value = "Gateway ready. Automatic reconnect and event replay are active.";
    } else if (status === "open") {
      clearGatewayReadyTimer();
      readyTimer = window.setTimeout(() => {
        if (gatewaySocket === socket && gatewayStatus.value === "open") {
          authMessage.value = "Gateway did not complete its ready handshake. Reconnecting…";
          socket.disconnect();
        }
      }, GATEWAY_READY_TIMEOUT_MS);
    } else if (status === "closed" || status === "error") {
      clearGatewayReadyTimer();
      scheduleGatewayReconnect();
    } else if (status === "auth-expired") {
      handleGatewayAuthExpired();
    }
  };
  socket.onEvent = (event) => {
    if (event.type === "pairing.changed") pairingRefreshKey.value += 1;
    if (event.type === "platforms.changed") messagingRefreshKey.value += 1;
    if (event.type === "projects.changed") projectsRefreshKey.value += 1;
    if (event.type === "cron.changed") cronRefreshKey.value += 1;
    hostedRoomsService.value?.handleGatewayEvent(event);
  };
  socket.onFrame = (frame: IncomingGatewayFrame) => {
    if (frame.kind === "notification") {
      gatewayEventCount.value += 1;
      if (frame.method === "event" && typeof frame.params.type === "string") {
        lastGatewayEvent.value = frame.params.type;
        notifyForGatewayActivity("notification", frame.params.type);
      }
    } else if (frame.kind === "server-request") {
      serverRequestCount.value += 1;
      notifyForGatewayActivity("server-request");
    }
  };

  await socket.connect(endpoint, credential.authParameter, credential.credential, activeProfileId.value);
  if (attachGeneration !== gatewayAttachGeneration && gatewaySocket === socket) {
    closeGatewaySocket();
  }
}

async function retryGateway(): Promise<void> {
  reconnectRequested = true;
  reconnectGeneration += 1;
  reconnectPolicy.reset();
  clearReconnectTimer();
  reconnectInFlight = true;
  const generation = reconnectGeneration;
  authError.value = "";
  let failure: unknown = null;
  try {
    await attachGateway(true);
  } catch (cause) {
    failure = cause;
  } finally {
    if (generation !== reconnectGeneration) return;
    reconnectInFlight = false;
  }
  if (generation !== reconnectGeneration || !failure) return;
  if (isTerminalGatewayAuthFailure(failure)) {
    handleGatewayAuthExpired();
    return;
  }
  gatewayStatus.value = "error";
  authError.value = failure instanceof Error ? failure.message : "Could not reopen the gateway socket.";
  scheduleGatewayReconnect(isGatewayServerNotReady(failure));
}

function disconnectGateway(): void {
  stopGatewayReconnect();
  gatewaySocket?.disconnect();
}

function normalizedConnectionUrl(value: string): string {
  try { return ServerEndpoint.parseForBuild(value).baseUrl.toString(); }
  catch { return ""; }
}

function saveConnectionProfile(profile: SavedConnectionProfile): void {
  const wasActive = activeConnectionId.value === profile.id;
  savedConnections.value = upsertSavedConnection(savedConnections.value, profile);
  if (!persistSavedConnections(savedConnections.value)) {
    authError.value = "Browser storage is unavailable; this connection was not saved permanently.";
    return;
  }
  if (profile.baseUrl === normalizedConnectionUrl(serverUrl.value) || wasActive) {
    activeConnectionId.value = profile.id;
    localStorage.setItem("hermes-active-connection", profile.id);
    if (wasActive && profile.baseUrl !== serverUrl.value) serverUrl.value = profile.baseUrl;
  }
}

function deleteConnectionProfile(id: string): void {
  savedConnections.value = removeSavedConnection(savedConnections.value, id);
  persistSavedConnections(savedConnections.value);
  if (activeConnectionId.value === id) {
    activeConnectionId.value = "";
    localStorage.removeItem("hermes-active-connection");
  }
}

async function selectConnectionProfile(profile: SavedConnectionProfile): Promise<void> {
  if (profileLockPolicyState.value.enabled) return;
  activeView.value = "overview";
  activeConnectionId.value = profile.id;
  localStorage.setItem("hermes-active-connection", profile.id);
  serverUrl.value = profile.baseUrl;
  await nextTick();
  if (authState.value !== "authenticated") void probeServer();
}

function createAuthenticatedServices(endpoint: ServerEndpoint, credential: AuthenticatedGatewayCredential): void {
  const authentication = credential.mode === "token"
    ? { mode: "token" as const, accessToken: credential.credential }
    : { mode: "cookie" as const };
  sessionService.value = new HermesSessionService({ endpoint, authentication, profile: activeProfileId.value });
  audioService.value = new HermesAudioService({ endpoint, authentication, profile: activeProfileId.value });
  configService.value = new HermesConfigService({ endpoint, authentication, profile: activeProfileId.value });
  cronService.value = new HermesCronService({ endpoint, authentication, profile: activeProfileId.value });
  webhookService.value = new HermesWebhookService({ endpoint, authentication, profile: activeProfileId.value });
  profileService.value = new HermesProfileService({ endpoint, authentication });
  analyticsService.value = new HermesAnalyticsService({ endpoint, authentication, profile: activeProfileId.value });
  achievementsService.value = new HermesAchievementsService({ endpoint, authentication, profile: activeProfileId.value });
  logsService.value = new HermesLogsService({ endpoint, authentication, profile: activeProfileId.value });
  pairingService.value = new HermesPairingService({ endpoint, authentication, profile: activeProfileId.value });
  keysService.value = new HermesKeysService({ endpoint, authentication, profile: activeProfileId.value });
  billingService.value = new HermesBillingService(() => gatewaySocket);
  providersService.value = new HermesProvidersService({ endpoint, authentication, profile: activeProfileId.value });
  localModelsService.value = new HermesLocalModelsService({ endpoint, authentication });
  memoryService.value = new HermesMemoryService({ endpoint, authentication, profile: activeProfileId.value });
  skillsService.value = new HermesSkillsService({ endpoint, authentication, profile: activeProfileId.value });
  const modelServiceProfile = activeProfileId.value;
  const modelServiceCredential = credential.credential;
  modelService.value = new HermesModelService({
    endpoint,
    authentication,
    profile: modelServiceProfile,
    gateway: () => activeProfileId.value === modelServiceProfile &&
      gatewayCredential.value?.credential === modelServiceCredential
      ? gatewaySocket
      : null
  });
  systemService.value = new HermesSystemService({ endpoint, authentication, profile: activeProfileId.value });
  mcpService.value = new HermesMcpService({ endpoint, authentication, profile: activeProfileId.value });
  toolsetsService.value = new HermesToolsetsService({ endpoint, authentication, profile: activeProfileId.value });
  pluginsService.value = new HermesPluginsService({ endpoint, authentication, profile: activeProfileId.value, gateway: () => gatewaySocket });
  filesService.value = new HermesFilesService({ endpoint, authentication });
  projectsService.value = new HermesProjectsService({ gateway: () => gatewaySocket });
  kanbanService.value = new HermesKanbanService({ endpoint, authentication, profile: activeProfileId.value });
  messagingService.value = new HermesMessagingService({ endpoint, authentication, profile: activeProfileId.value });
  accountConnectorsService.value = new AccountConnectorsService({ gateway: () => gatewaySocket, profile: activeProfileId.value });
  vaultService.value = new HermesVaultService(() => gatewaySocket);
  hostedRoomsService.value = new HermesHostedRoomsService(() => gatewaySocket);
  botRosterService.value = new HermesBotRosterService(() => gatewaySocket);
}

async function switchActiveProfile(name: string): Promise<void> {
  const nextProfile = name.trim() || "default";
  const credential = gatewayCredential.value;
  if (!credential || nextProfile === activeProfileId.value || switchingProfileId.value) return;
  if (!isProfileLockProfileAllowed(nextProfile)) {
    authError.value = "Profile switching is disabled while this browser is locked to another profile.";
    return;
  }
  const previousProfile = activeProfileId.value;
  reconnectRequested = true;
  reconnectGeneration += 1;
  gatewayAttachGeneration += 1;
  reconnectInFlight = false;
  clearReconnectTimer();
  switchingProfileId.value = nextProfile;
  activeView.value = "overview";
  activeProfileId.value = nextProfile;
  localStorage.setItem("hermes-active-profile", nextProfile);
  gatewayEventCount.value = 0;
  serverRequestCount.value = 0;
  lastGatewayEvent.value = "";
  try {
    const endpoint = ServerEndpoint.parseForBuild(serverUrl.value);
    createAuthenticatedServices(endpoint, credential);
    await attachGateway(true);
    authError.value = "";
    authMessage.value = `Active profile switched to "${nextProfile}". The WebSocket is open with the new profile scope; waiting for gateway.ready.`;
  } catch (cause) {
    const failure = cause instanceof Error ? cause.message : "Profile switch failed.";
    if (isTerminalGatewayAuthFailure(cause)) {
      handleGatewayAuthExpired();
      return;
    }
    activeProfileId.value = previousProfile;
    localStorage.setItem("hermes-active-profile", previousProfile);
    try {
      const endpoint = ServerEndpoint.parseForBuild(serverUrl.value);
      createAuthenticatedServices(endpoint, gatewayCredential.value ?? credential);
      await attachGateway(true);
      authError.value = `Could not switch profile: ${failure}. The previous profile socket was reopened.`;
    } catch (restoreCause) {
      if (isTerminalGatewayAuthFailure(restoreCause)) {
        handleGatewayAuthExpired();
        return;
      }
      gatewayStatus.value = "error";
      authError.value = `Profile switch failed: ${failure}. Restoring the previous profile also failed: ${restoreCause instanceof Error ? restoreCause.message : "Gateway reconnect failed"}.`;
      scheduleGatewayReconnect(isGatewayServerNotReady(restoreCause));
    }
  } finally {
    switchingProfileId.value = null;
    const pendingProfile = pendingLockedProfile;
    pendingLockedProfile = null;
    const currentLockTarget = profileLockPolicyState.value.enabled
      ? profileLockPolicyState.value.target?.profileName
      : null;
    if (pendingProfile && pendingProfile === currentLockTarget &&
      activeProfileId.value !== pendingProfile && gatewayCredential.value) {
      // A lock change can arrive while another profile switch is in flight.
      // Re-apply the locked target once the previous switch has fully settled.
      void switchActiveProfile(pendingProfile);
    }
  }
}

async function validateCredentials(): Promise<void> {
  if (!authInfo.value || !authMode.value) return;
  stopGatewayReconnect();
  closeGatewaySocket();
  sessionService.value = null;
  audioService.value = null;
  configService.value = null;
  cronService.value = null;
  webhookService.value = null;
  profileService.value = null;
  analyticsService.value = null;
  achievementsService.value = null;
  logsService.value = null;
  activeView.value = "overview";
  authState.value = "connecting";
  authError.value = "";
  authMessage.value = "";
  gatewayCredential.value = null;
  outboxScope.value = "";
  try {
    const endpoint = ServerEndpoint.parseForBuild(serverUrl.value);
    const credential = authMode.value === "token"
      ? await connectWithToken(endpoint, token.value)
      : authMode.value === "password"
        ? await connectWithPassword(endpoint, {
            username: username.value,
            password: password.value,
            provider: selectedProvider.value || "basic"
          })
        : null;

    if (!credential) {
      throw new Error("This provider requires a native loopback OAuth callback, which is not available in this browser build yet.");
    }

    gatewayCredential.value = credential;
    const lockTarget = profileLockPolicyState.value.enabled ? profileLockPolicyState.value.target : null;
    if (lockTarget && activeProfileId.value !== lockTarget.profileName) {
      activeProfileId.value = lockTarget.profileName;
      localStorage.setItem("hermes-active-profile", lockTarget.profileName);
    }
    reconnectRequested = true;
    reconnectPolicy.reset();
    const outboxIdentity = credential.mode === "token"
      ? `token:${credential.credential}`
      : `password:${username.value.trim().toLowerCase()}:${selectedProvider.value.trim().toLowerCase()}`;
    outboxScope.value = await deriveOutboxScope(endpoint.baseUrl.toString(), outboxIdentity);
    createAuthenticatedServices(endpoint, credential);
    password.value = "";
    authState.value = "authenticated";
    try {
      await attachGateway(false);
      authMessage.value = "WebSocket transport opened. Waiting for gateway.ready; automatic reconnect and sequenced event replay are enabled.";
    } catch (gatewayError) {
      gatewayStatus.value = "error";
      authMessage.value = "Dashboard authentication succeeded, but the WebSocket handshake failed.";
      if (isTerminalGatewayAuthFailure(gatewayError)) {
        handleGatewayAuthExpired();
      } else {
        authError.value = gatewayError instanceof Error ? gatewayError.message : "Gateway connection failed.";
        scheduleGatewayReconnect(isGatewayServerNotReady(gatewayError));
      }
    }
  } catch (error) {
    sessionService.value = null;
    audioService.value = null;
  configService.value = null;
    cronService.value = null;
    webhookService.value = null;
    profileService.value = null;
    analyticsService.value = null;
    achievementsService.value = null;
    logsService.value = null;
    pairingService.value = null;
  keysService.value = null;
  billingService.value = null;
  providersService.value = null;
  localModelsService.value = null;
  memoryService.value = null;
  skillsService.value = null;
  modelService.value = null;
    authState.value = "ready";
    authError.value = error instanceof Error ? error.message : "Authentication failed.";
  }
}

function handleProfileLockStorage(event: StorageEvent): void {
  if (event.storageArea !== localStorage) return;
  if (event.key !== PROFILE_LOCK_STORAGE_KEY && event.key !== null) return;
  const policy = refreshProfileLockPolicy();
  const target = policy.enabled ? policy.target : null;
  if (!target) return;

  const lockedEndpoint = target.connectionEndpoint ?? DEFAULT_BASE_URL;
  if (serverUrl.value !== lockedEndpoint) {
    // The endpoint watcher tears down the old authenticated scope; re-authentication
    // is required before the locked target can be attached.
    serverUrl.value = lockedEndpoint;
    return;
  }

  if (activeProfileId.value !== target.profileName) {
    if (gatewayCredential.value) {
      if (switchingProfileId.value) {
        pendingLockedProfile = target.profileName;
      } else {
        void switchActiveProfile(target.profileName);
      }
    } else {
      activeProfileId.value = target.profileName;
      localStorage.setItem("hermes-active-profile", target.profileName);
    }
  }
}

onMounted(async () => {
  media.addEventListener("change", updateSystemMode);
  restoreBrowserNotificationPreference();
  try {
    await cleanupExpiredSharedInbox();
  } catch {
    // Share cleanup is best-effort; it must not block application startup.
  }
  window.addEventListener("storage", handleProfileLockStorage);
  window.addEventListener("online", handleNetworkOnline);
  window.addEventListener("offline", handleNetworkOffline);
  document.addEventListener("visibilitychange", handleVisibilityChange);
  if (launchIntent.shareInboxPending) {
    try {
      const record = await readSharedInbox();
      shareInboxRecord.value = record;
      if (record?.text && !sharedDraft.value) sharedDraft.value = record.text;
      sharedFiles.value = record?.files ?? [];
      sharedFileFailures.value = record?.failed ?? [];
      if (!record) shareInboxError.value = true;
    } catch {
      shareInboxError.value = true;
    }
  }
  if (proxyManagedAuth.value) {
    await probeServer();
    if (authState.value === "ready") await validateCredentials();
  }
});
onUnmounted(() => {
  stopGatewayReconnect();
  window.removeEventListener("storage", handleProfileLockStorage);
  media.removeEventListener("change", updateSystemMode);
  window.removeEventListener("online", handleNetworkOnline);
  window.removeEventListener("offline", handleNetworkOffline);
  document.removeEventListener("visibilitychange", handleVisibilityChange);
  closeGatewaySocket();
});
</script>

<template>
  <div class="app-shell" :lang="locale" :dir="direction">
    <aside class="sidebar">
      <div class="brand"><span class="brand-mark">H</span><span>Hermes Web</span></div>
      <nav class="side-nav" :aria-label="shellText('mainNavigation')">
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'overview' }" type="button" @click="activeView = 'overview'">{{ shellText("overview") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'connections' }" type="button" :disabled="profileLockPolicyState.enabled" @click="activeView = 'connections'">{{ shellText("connections") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'config' }" type="button" :disabled="!configService" @click="activeView = 'config'">{{ shellText("config") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'system' }" type="button" :disabled="!systemService" @click="activeView = 'system'">{{ shellText("system") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'mcp' }" type="button" :disabled="!mcpService" @click="activeView = 'mcp'">{{ shellText("mcp") }}</button>
         <button class="nav-item" :class="{ 'nav-item-active': activeView === 'toolsets' }" type="button" :disabled="!toolsetsService" @click="activeView = 'toolsets'">{{ shellText("toolsets") }}</button>
         <button class="nav-item" :class="{ 'nav-item-active': activeView === 'files' }" type="button" :disabled="!filesService" @click="activeView = 'files'">{{ shellText("files") }}</button>
         <button class="nav-item" :class="{ 'nav-item-active': activeView === 'projects' }" type="button" :disabled="!projectsService || gatewayStatus !== 'ready'" @click="activeView = 'projects'">{{ shellText("projects") }}</button>
         <button class="nav-item" :class="{ 'nav-item-active': activeView === 'kanban' }" type="button" :disabled="!kanbanService" @click="activeView = 'kanban'">{{ shellText("kanban") }}</button>
         <button class="nav-item" :class="{ 'nav-item-active': activeView === 'messaging' }" type="button" :disabled="!messagingService" @click="activeView = 'messaging'">{{ shellText("messaging") }}</button>
         <button class="nav-item" :class="{ 'nav-item-active': activeView === 'accountConnectors' }" type="button" :disabled="!accountConnectorsService || gatewayStatus !== 'ready'" @click="activeView = 'accountConnectors'">{{ shellText("accountConnectors") }}</button>
         <button class="nav-item" :class="{ 'nav-item-active': activeView === 'vault' }" type="button" :disabled="!vaultService || gatewayStatus !== 'ready'" @click="activeView = 'vault'">{{ shellText("vault") }}</button>
         <button class="nav-item" :class="{ 'nav-item-active': activeView === 'hostedRooms' }" type="button" :disabled="!hostedRoomsService || gatewayStatus !== 'ready'" @click="activeView = 'hostedRooms'">{{ shellText("hostedRooms") }}</button>
         <button class="nav-item" :class="{ 'nav-item-active': activeView === 'plugins' }" type="button" :disabled="!pluginsService || gatewayStatus !== 'ready'" @click="activeView = 'plugins'">{{ shellText("plugins") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'sessions' }" type="button" :disabled="!sessionService" @click="activeView = 'sessions'">{{ shellText("sessions") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'chat' }" type="button" :disabled="!sessionService || !gatewaySocket || gatewayStatus !== 'ready'" @click="activeView = 'chat'">{{ shellText("chat") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'localModels' }" type="button" :disabled="!localModelsService" @click="activeView = 'localModels'">{{ shellText("localModels") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'memory' }" type="button" :disabled="!memoryService" @click="activeView = 'memory'">{{ shellText("memory") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'skills' }" type="button" :disabled="!skillsService" @click="activeView = 'skills'">{{ shellText("skills") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'models' }" type="button" :disabled="!modelService" @click="activeView = 'models'">{{ shellText("models") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'cron' }" type="button" :disabled="!cronService" @click="activeView = 'cron'">{{ shellText("cron") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'webhooks' }" type="button" :disabled="!webhookService" @click="activeView = 'webhooks'">{{ shellText("webhooks") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'profiles' }" type="button" :disabled="!profileService" @click="activeView = 'profiles'">{{ shellText("profiles") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'bots' }" type="button" :disabled="!profileService || !botRosterService || gatewayStatus !== 'ready'" @click="activeView = 'bots'">{{ shellText("bots") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'analytics' }" type="button" :disabled="!analyticsService" @click="activeView = 'analytics'">{{ shellText("analytics") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'achievements' }" type="button" :disabled="!achievementsService" @click="activeView = 'achievements'">{{ shellText("achievements") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'logs' }" type="button" :disabled="!logsService" @click="activeView = 'logs'">{{ shellText("logs") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'pairing' }" type="button" :disabled="!pairingService" @click="activeView = 'pairing'">{{ shellText("pairing") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'keys' }" type="button" :disabled="!keysService" @click="activeView = 'keys'">{{ shellText("keys") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'billing' }" type="button" :disabled="!billingService" @click="activeView = 'billing'">{{ shellText("billing") }}</button>
        <button class="nav-item" :class="{ 'nav-item-active': activeView === 'providers' }" type="button" :disabled="!providersService" @click="activeView = 'providers'">{{ shellText("providers") }}</button>
      </nav>
      <div class="sidebar-caption">{{ shellText("project") }}</div>
      <p class="muted sidebar-copy">{{ shellText("projectDescription") }}</p>
      <div class="sidebar-caption">{{ shellText("portStatus") }}</div>
      <p class="muted sidebar-copy">{{ shellText("portDescription") }}</p>
    </aside>

    <main class="main-area">
      <header class="topbar">
        <div class="topbar-title">{{ activeViewTitle }}</div>
        <div class="control-row">
          <span v-if="profileService" class="muted">Profile: {{ activeProfileId }}</span>
          <span class="muted"><span class="status-dot" :class="{ 'status-success': gatewayStatus === 'ready' }"></span>{{ connectionLabel }}</span>
          <button v-if="browserNotificationsSupported" class="control" type="button" :disabled="browserNotificationPermission === 'denied' || browserNotificationPermission === 'unsupported'" :aria-pressed="browserNotificationsEnabled" @click="toggleBrowserNotifications">{{ browserNotificationPermission === "denied" ? "Notifications blocked" : browserNotificationsEnabled ? "Disable notifications" : "Enable notifications" }}</button>
        </div>
      </header>

      <div class="content"><ConnectionsView
          v-if="activeView === 'connections'"
          :profiles="savedConnections"
          :active-url="serverUrl"
          :locked="profileLockPolicyState.enabled"
          :locale="locale"
          @select="selectConnectionProfile"
          @save="saveConnectionProfile"
          @remove="deleteConnectionProfile"
        />
        
        <ConfigView v-if="activeView === 'config' && configService" :service="configService" />
         <section v-else-if="activeView === 'config' && !configService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to inspect and edit the active configuration.</p></section>
         <McpServersView v-if="activeView === 'mcp' && mcpService" :service="mcpService" :gateway="gatewaySocket" :gateway-status="gatewayStatus" />
         <ToolsetsView v-else-if="activeView === 'toolsets' && toolsetsService" :service="toolsetsService" />
         <PluginsView v-else-if="activeView === 'plugins' && pluginsService" :service="pluginsService" />
         <FilesView v-else-if="activeView === 'files' && filesService" :service="filesService" />
         <ProjectsView v-else-if="activeView === 'projects' && projectsService" :service="projectsService" :refresh-key="projectsRefreshKey" />
         <KanbanView v-else-if="activeView === 'kanban' && kanbanService" :service="kanbanService" />
         <MessagingChannelsView v-else-if="activeView === 'messaging' && messagingService" :service="messagingService" :refresh-key="messagingRefreshKey" />
         <AccountConnectorsView v-else-if="activeView === 'accountConnectors' && accountConnectorsService" :service="accountConnectorsService" />
         <VaultView v-else-if="activeView === 'vault' && vaultService" :service="vaultService" />
         <HostedRoomsView v-else-if="activeView === 'hostedRooms' && hostedRoomsService" :service="hostedRoomsService" :profile="activeProfileId" />
         <section v-else-if="activeView === 'hostedRooms' && !hostedRoomsService" class="panel"><h2>Connect to Hermes Gateway first</h2><p class="muted">Hosted rooms require an active Gateway WebSocket connection.</p></section>
         <section v-else-if="activeView === 'vault' && !vaultService" class="panel"><h2>Connect to Hermes Gateway first</h2><p class="muted">The credential vault requires an active Gateway WebSocket connection.</p></section>
         <section v-else-if="activeView === 'accountConnectors' && !accountConnectorsService" class="panel"><h2>Connect to Hermes Gateway first</h2><p class="muted">Account connectors require an active Gateway WebSocket connection.</p></section>
         <section v-else-if="activeView === 'messaging' && !messagingService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to configure messaging channels.</p></section>
         <section v-else-if="activeView === 'projects' && !projectsService" class="panel"><h2>Connect to Hermes Gateway first</h2><p class="muted">Projects require an active Gateway WebSocket connection.</p></section>
         <section v-else-if="activeView === 'kanban' && !kanbanService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to manage Kanban boards and tasks.</p></section>
         <section v-else-if="activeView === 'files' && !filesService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to browse managed files.</p></section>
         <section v-else-if="activeView === 'plugins' && !pluginsService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to manage plugins.</p></section>
         <section v-else-if="activeView === 'toolsets' && !toolsetsService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to manage toolsets.</p></section>
        <section v-else-if="activeView === 'mcp' && !mcpService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to manage MCP servers.</p></section>
        <SystemView v-else-if="activeView === 'system' && systemService" :service="systemService" />
        <section v-else-if="activeView === 'system' && !systemService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to inspect host and gateway operations.</p></section>
        <ChatView v-else-if="activeView === 'chat' && sessionService && gatewaySocket" :service="sessionService" :gateway="gatewaySocket" :scope="outboxScope" :model-service="modelService ?? undefined" :system-service="systemService ?? undefined" :audio-service="audioService ?? undefined" :shared-draft="sharedDraft" :shared-files="sharedFiles" :start-new-chat="startNewChat" @shared-draft-consumed="clearSharedDraft" @shared-files-consumed="removeSharedFiles" @new-chat-shortcut-consumed="startNewChat = false" />
        <LocalModelsView v-else-if="activeView === 'localModels' && localModelsService" :service="localModelsService" />
        <MemoryView v-else-if="activeView === 'memory' && memoryService" :service="memoryService" />
        <SkillsView v-else-if="activeView === 'skills' && skillsService" :service="skillsService" />
        <ModelsView v-else-if="activeView === 'models' && modelService" :service="modelService" />
        <section v-else-if="activeView === 'models' && !modelService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to manage model assignments.</p></section>
        <section v-else-if="activeView === 'skills' && !skillsService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to manage installed skills.</p></section>
        <section v-else-if="activeView === 'memory' && !memoryService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to manage memory providers.</p></section>
        <section v-else-if="activeView === 'localModels' && !localModelsService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to inspect managed local models.</p></section>
        <SessionHistoryView v-else-if="activeView === 'sessions' && sessionService" :service="sessionService" :gateway="gatewaySocket" :projects-service="projectsService" />
        <CronJobsView v-else-if="activeView === 'cron' && cronService" :service="cronService" :refresh-key="cronRefreshKey" />
        <WebhooksView v-else-if="activeView === 'webhooks' && webhookService" :service="webhookService" :profile="activeProfileId" />
        <ProfilesView v-else-if="activeView === 'profiles' && profileService" :service="profileService" :model-service="modelService" :skills-service="skillsService" :active-profile="activeProfileId" :locale="locale" :switching-profile="switchingProfileId" @select-profile="switchActiveProfile" />
        <BotsView v-else-if="activeView === 'bots' && profileService && botRosterService" :service="profileService" :gateway="botRosterService" :active-profile="activeProfileId" :switching-profile="switchingProfileId" @select-profile="switchActiveProfile" />
        <section v-else-if="activeView === 'bots' && (!profileService || !botRosterService)" class="panel"><h2>Connect to Hermes Gateway first</h2><p class="muted">Bot identity changes require an authenticated dashboard and Gateway WebSocket connection.</p></section>
        <AnalyticsView v-else-if="activeView === 'analytics' && analyticsService" :service="analyticsService" />
        <AchievementsView v-else-if="activeView === 'achievements' && achievementsService" :service="achievementsService" />
        <LogsView v-else-if="activeView === 'logs' && logsService" :service="logsService" />
        <PairingView v-else-if="activeView === 'pairing' && pairingService" :service="pairingService" :refresh-key="pairingRefreshKey" />
        <KeysView v-else-if="activeView === 'keys' && keysService" :service="keysService" />
        <BillingView v-else-if="activeView === 'billing' && billingService" :service="billingService" />
        <ProvidersView v-else-if="activeView === 'providers' && providersService" :service="providersService" />
        <section v-else-if="activeView === 'providers' && !providersService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to manage OAuth providers.</p></section>
        <section v-else-if="activeView === 'billing' && !billingService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a gateway to view subscription and usage details.</p></section>
        <section v-else-if="activeView === 'keys' && !keysService" class="panel"><h2>Connect to Hermes first</h2><p class="muted">Authenticate with a dashboard to manage environment keys.</p></section>
        <section v-else-if="activeView === 'pairing' && !pairingService" class="panel">
          <h2>Connect to Hermes first</h2>
          <p class="muted">Authenticate with a dashboard to manage pairing requests.</p>
        </section>
        <section v-else-if="activeView === 'logs' && !logsService" class="panel">
          <h2>Connect to Hermes first</h2>
          <p class="muted">Authenticate with a dashboard to view server logs.</p>
        </section>
        <section v-else-if="activeView === 'achievements' && !achievementsService" class="panel">
          <h2>Connect to Hermes first</h2>
          <p class="muted">Authenticate with a dashboard to view achievements.</p>
        </section>
        <section v-else-if="activeView === 'analytics' && !analyticsService" class="panel">
          <h2>Connect to Hermes first</h2>
          <p class="muted">Authenticate with a dashboard to view analytics.</p>
        </section>
        <section v-else-if="activeView === 'profiles' && !profileService" class="panel">
          <h2>Connect to Hermes first</h2>
          <p class="muted">Authenticate with a dashboard to manage profiles.</p>
        </section>
        <section v-else-if="activeView === 'webhooks' && !webhookService" class="panel">
          <h2>Connect to Hermes first</h2>
          <p class="muted">Authenticate with a dashboard to manage webhook subscriptions.</p>
        </section>
        <section v-else-if="activeView === 'sessions' && !sessionService" class="panel">
          <h2>Connect to Hermes first</h2>
          <p class="muted">Authenticate with a dashboard to load session history.</p>
        </section>
        <template v-else>
        <section v-if="sharedDraft || sharedFiles.length || sharedFileFailures.length || shareInboxError" class="panel">
          <h2>Shared content ready</h2>
          <p class="muted">Shared text and files are staged for review. Hermes will not send them until you explicitly submit the chat.</p>
          <p v-if="sharedDraft">{{ sharedDraft }}</p>
          <ul v-if="sharedFiles.length">
            <li v-for="file in sharedFiles" :key="`${file.name}:${file.size}:${file.lastModified}`">{{ file.name }} · {{ (file.size / 1048576).toFixed(2) }} MB</li>
          </ul>
          <p v-if="sharedFileFailures.length" class="muted">Could not stage: {{ sharedFileFailures.join(", ") }}</p>
          <p v-if="shareInboxError" class="muted">The browser could not restore the shared files. Share them again or attach them directly in chat.</p>
          <button class="primary-button" type="button" :disabled="!sessionService || gatewayStatus !== 'ready'" @click="activeView = 'chat'">Open in chat</button>
        </section>
        <ProfileLockPanel v-if="authState === 'authenticated' || profileLockPolicyState.enabled" :active-profile="activeProfileId" :server-url="serverUrl" :locale="locale" />
        <section class="page-intro">
          <h1>Hermes Mobile, on the web.</h1>
          <div class="muted">A source-faithful web port. Features are enabled only after their real dashboard and gateway contracts are implemented.</div>
        </section>

        <section class="grid-two">
          <article class="panel">
            <h2>{{ shellText("appearance") }}</h2>
            <p class="muted">{{ shellText("appearanceDescription") }}</p>
            <div class="control-row field-spaced">
              <label for="theme-select">{{ shellText("theme") }}</label>
              <select id="theme-select" class="control" v-model="theme">
                <option v-for="item in themeOptions" :key="item.id" :value="item.id">{{ item.label }}</option>
              </select>
            </div>
            <div class="control-row field-spaced">
              <label for="mode-select">{{ shellText("colorMode") }}</label>
              <select id="mode-select" class="control" v-model="mode">
                <option value="system">{{ shellText("systemMode") }}</option>
                <option value="light">{{ shellText("light") }}</option>
                <option value="dark">{{ shellText("dark") }}</option>
              </select>
            </div>
            <div class="control-row field-spaced">
              <label for="direction-select">{{ shellText("direction") }}</label>
              <select id="direction-select" class="control" v-model="direction">
                <option value="ltr">{{ shellText("leftToRight") }}</option>
                <option value="rtl">{{ shellText("rightToLeft") }}</option>
              </select>
            </div>
            <div class="control-row field-spaced">
              <label for="locale-select">{{ shellText("language") }}</label>
              <select id="locale-select" class="control" v-model="locale">
                <option value="en">English</option>
                <option value="ar">العربية</option>
              </select>
            </div>
            <p class="muted" style="margin: 14px 0 0;">{{ shellText("active") }}: {{ currentThemeLabel }} · {{ resolvedMode }}</p>
          </article>

          <article class="panel">
            <h2>Connect to Hermes</h2>
            <p class="muted">The endpoint and login flow follow the upstream Android implementation. Credentials are kept in memory by this page; the browser manages session cookies.</p>

            <form class="auth-form" @submit.prevent="validateCredentials">
              <div class="field">
                <label class="field-label" for="server-url">Dashboard URL</label>
                <input id="server-url" v-model="serverUrl" class="field-input" type="url" autocomplete="url" spellcheck="false" required />
              </div>
              <button class="primary-button" type="button" :disabled="authState === 'probing' || authState === 'connecting'" @click="probeServer">
                {{ authState === "probing" ? "Checking…" : "Check dashboard" }}
              </button>

              <div v-if="authInfo" class="auth-details">
                <div class="auth-mode-line">
                  <span class="status-dot"></span>
                  <strong>{{ proxyManagedAuth && authMode === "token" ? "Server-managed gateway credential" : authMode === "token" ? "Session token" : authMode === "password" ? "Password sign-in" : "Browser sign-in" }}</strong>
                </div>

                <div v-if="authInfo.providers.length > 1" class="field">
                  <label class="field-label" for="provider-select">Sign-in provider</label>
                  <select id="provider-select" class="field-input" v-model="selectedProvider">
                    <option v-for="provider in authInfo.providers" :key="provider.name" :value="provider.name">{{ provider.displayName }}</option>
                  </select>
                </div>

                <p v-if="authMode === 'token' && proxyManagedAuth" class="muted">
                  The gateway token remains on the Hermes host and is injected by the private tunnel. You do not need to paste a token.
                </p>
                <div v-else-if="authMode === 'token'" class="field">
                  <label class="field-label" for="session-token">Session token</label>
                  <input id="session-token" v-model="token" class="field-input" type="password" autocomplete="off" spellcheck="false" />
                </div>

                <template v-else-if="authMode === 'password'">
                  <div class="field">
                    <label class="field-label" for="username">Username</label>
                    <input id="username" v-model="username" class="field-input" type="text" autocomplete="username" />
                  </div>
                  <div class="field">
                    <label class="field-label" for="password">Password</label>
                    <input id="password" v-model="password" class="field-input" type="password" autocomplete="current-password" />
                  </div>
                </template>

                <p v-else class="muted">
                  This provider uses native PKCE with a loopback callback. A normal browser page cannot open the required local callback listener, so this sign-in method is not available yet.
                  <span v-if="!authInfo.browserSupported"> The dashboard does not advertise the native PKCE flow.</span>
                </p>

                <button class="primary-button" type="submit" :disabled="!canValidateCredentials">
                  {{ authState === "connecting" ? "Authenticating…" : "Validate credentials" }}
                </button>
              </div>
            </form>

            <p v-if="authMessage" class="auth-message">{{ authMessage }}</p>
            <p v-if="transportWarning" class="auth-warning">{{ transportWarning }}</p>
            <p v-if="authError" class="auth-error" role="alert">{{ authError }}</p>

            <div v-if="gatewayCredential" class="gateway-details">
              <p><strong>Gateway:</strong> {{ gatewayStatus }}</p>
              <p class="muted">Notifications: {{ gatewayEventCount }} · Server requests: {{ serverRequestCount }}</p>
              <p v-if="lastGatewayEvent" class="muted">Last event: <code>{{ lastGatewayEvent }}</code></p>
              <div class="control-row">
                <button v-if="gatewayStatus === 'error' || gatewayStatus === 'closed'" class="control" type="button" @click="retryGateway">Retry gateway</button>
                <button v-if="gatewayStatus === 'open' || gatewayStatus === 'ready'" class="control" type="button" @click="disconnectGateway">Disconnect gateway</button>
              </div>
            </div>

            <p class="muted auth-footnote">Automatic reconnect with fresh WebSocket tickets, exponential backoff, network recovery and sequenced event replay are active. Some feature-specific server-request handlers remain in progress.</p>
            <p class="muted auth-footnote">Upstream baseline: <code>e08fedf5</code> · Hermes Mobile 4.5.1</p>
          </article>
        </section>

        <section class="panel progress-panel">
          <h2>Porting progress</h2>
          <p class="muted">Source inventory, 219 REST operations, the OpenRPC gateway method index, authentication probing, URL semantics, JSON-RPC frame handling and all seven theme presets are tracked against the pinned upstream revision.</p>
          <div class="control-row">
            <span class="control">Source baseline pinned</span>
            <span class="control">7 theme presets loaded</span>
            <span class="control">REST auth transport implemented</span>
            <span class="control">Gateway reconnect and replay active</span>
          </div>
        </section>
        </template>
      </div>
    </main>
  </div>
</template>
