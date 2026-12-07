<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { OAuthProvider, OAuthStartResponse } from "@hermes-web/shared/types";
import { getCachedProviders, HermesProvidersService, setCachedProviders } from "../../services/providers/providersService";
import { HermesApiError } from "../../services/http/httpClient";

type FlowPhase = "idle" | "starting" | "waiting_code" | "polling" | "done" | "error" | "show_cli";
const props = defineProps<{ service: HermesProvidersService }>();
const providers = ref<OAuthProvider[]>([]);
const loading = ref(false);
const error = ref("");
const toast = ref("");
const actingId = ref<string | null>(null);
const flowPhase = ref<FlowPhase>("idle");
const flowProvider = ref<OAuthProvider | null>(null);
const flowStart = ref<OAuthStartResponse | null>(null);
const flowSessionId = ref("");
const flowCodeInput = ref("");
const flowStatus = ref("pending");
const flowErrorMessage = ref("");
const flowExpiresIn = ref("");
const flowActive = computed(() => flowPhase.value !== "idle" && flowPhase.value !== "done");
const safeAuthUrl = computed(() => safeExternalUrl(flowStart.value?.auth_url));
const safeVerificationUrl = computed(() => safeExternalUrl(flowStart.value?.verification_url));
let alive = true;
let loadGeneration = 0;
let flowGeneration = 0;
let pollController: AbortController | null = null;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

function safeExternalUrl(value?: string | null): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    return url.protocol === "https:" || url.protocol === "http:" ? url.toString() : null;
  } catch {
    return null;
  }
}

function notify(message: string): void {
  toast.value = message;
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.value = ""; toastTimer = null; }, 3500);
}

function messageOf(cause: unknown): string {
  return cause instanceof Error ? cause.message : "Unknown provider error";
}

async function load(force = false): Promise<void> {
  const generation = ++loadGeneration;
  const cached = force ? null : getCachedProviders(props.service);
  if (cached) {
    providers.value = cached.providers;
    loading.value = false;
  } else if (providers.value.length === 0) {
    loading.value = true;
  }
  error.value = "";
  try {
    const result = await props.service.getProviders();
    if (!alive || generation !== loadGeneration) return;
    providers.value = result.providers;
    setCachedProviders(props.service, result);
  } catch (cause) {
    if (!alive || generation !== loadGeneration) return;
    error.value = "Failed to load providers: " + messageOf(cause);
  } finally {
    if (alive && generation === loadGeneration) loading.value = false;
  }
}

async function disconnectProvider(providerId: string): Promise<void> {
  if (actingId.value) return;
  actingId.value = providerId;
  try {
    await props.service.disconnectProvider(providerId);
    notify("Disconnected");
    await load(true);
  } catch (cause) {
    notify("Disconnect failed: " + messageOf(cause));
  } finally {
    actingId.value = null;
  }
}

function resetFlow(): void {
  flowPhase.value = "idle";
  flowProvider.value = null;
  flowStart.value = null;
  flowSessionId.value = "";
  flowCodeInput.value = "";
  flowStatus.value = "pending";
  flowErrorMessage.value = "";
  flowExpiresIn.value = "";
}

function startFlow(provider: OAuthProvider): void {
  if (provider.flow === "external") {
    flowProvider.value = provider;
    flowPhase.value = "show_cli";
    flowStart.value = null;
    flowSessionId.value = "";
    flowCodeInput.value = "";
    flowStatus.value = "pending";
    flowErrorMessage.value = "";
    return;
  }
  if (["starting", "waiting_code", "polling"].includes(flowPhase.value)) return;
  const generation = ++flowGeneration;
  flowProvider.value = provider;
  flowPhase.value = "starting";
  flowStart.value = null;
  flowSessionId.value = "";
  flowCodeInput.value = "";
  flowStatus.value = "pending";
  flowErrorMessage.value = "";
  void (async () => {
    try {
      const start = await props.service.startOAuthFlow(provider.id);
      if (!alive || generation !== flowGeneration) return;
      flowStart.value = start;
      flowSessionId.value = start.session_id;
      flowExpiresIn.value = formatExpiry(start.expires_in);
      if (start.flow === "pkce") flowPhase.value = "waiting_code";
      else if (start.flow === "device_code") {
        flowPhase.value = "polling";
        void pollSession(provider.id, start.session_id, generation);
      } else {
        flowPhase.value = "error";
        flowErrorMessage.value = "The server returned an unsupported OAuth flow.";
      }
    } catch (cause) {
      if (!alive || generation !== flowGeneration) return;
      flowPhase.value = "error";
      flowErrorMessage.value = messageOf(cause);
    }
  })();
}

function formatExpiry(seconds?: number | null): string {
  if (seconds == null) return "";
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return minutes > 0 ? minutes + " min " + remainder + "s" : remainder + "s";
}

function delay(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    if (signal.aborted) { reject(new DOMException("Aborted", "AbortError")); return; }
    const onAbort = () => {
      clearTimeout(timer);
      reject(new DOMException("Aborted", "AbortError"));
    };
    const timer = setTimeout(() => {
      signal.removeEventListener("abort", onAbort);
      resolve();
    }, ms);
    signal.addEventListener("abort", onAbort, { once: true });
  });
}

async function pollSession(providerId: string, sessionId: string, generation: number): Promise<void> {
  pollController?.abort();
  const controller = new AbortController();
  pollController = controller;
  const interval = Math.max(1, flowStart.value?.poll_interval ?? 5) * 1000;
  try {
    while (alive && generation === flowGeneration && flowPhase.value === "polling") {
      await delay(interval, controller.signal);
      try {
        const poll = await props.service.pollOAuthSession(providerId, sessionId, controller.signal);
        if (!alive || generation !== flowGeneration) return;
        flowStatus.value = poll.status || "pending";
        if (flowStatus.value === "approved") {
          finishFlow("approved");
          return;
        }
        if (["denied", "expired", "error"].includes(flowStatus.value)) {
          flowPhase.value = "error";
          flowErrorMessage.value = poll.error_message || "OAuth flow ended (" + flowStatus.value + ")";
          return;
        }
      } catch (cause) {
        if (controller.signal.aborted || (cause instanceof DOMException && cause.name === "AbortError")) return;
        const status = cause instanceof HermesApiError ? cause.status : -1;
        if (status >= 400 && status < 500) {
          flowPhase.value = "error";
          flowErrorMessage.value = messageOf(cause);
          return;
        }
        // Transient network/server failures do not terminate the device-code flow.
      }
    }
  } catch (cause) {
    if (!(cause instanceof DOMException && cause.name === "AbortError")) {
      flowPhase.value = "error";
      flowErrorMessage.value = messageOf(cause);
    }
  } finally {
    if (pollController === controller) pollController = null;
  }
}

async function submitCode(): Promise<void> {
  const code = flowCodeInput.value.trim();
  if (!code) {
    flowErrorMessage.value = "Paste the authorization code first.";
    return;
  }
  if (!flowProvider.value || !flowSessionId.value) return;
  flowStatus.value = "pending";
  flowErrorMessage.value = "";
  try {
    const result = await props.service.submitOAuthCode(flowProvider.value.id, flowSessionId.value, code);
    if (result.ok) finishFlow("approved");
    else {
      flowStatus.value = result.status || "error";
      flowErrorMessage.value = result.message || "Submission rejected";
    }
  } catch (cause) {
    flowStatus.value = "error";
    flowErrorMessage.value = messageOf(cause);
  }
}

function finishFlow(status: string): void {
  pollController?.abort();
  flowPhase.value = "done";
  flowStatus.value = status;
  flowErrorMessage.value = "";
  notify("OAuth connected");
  void load(true);
}

function dismissFlow(): void {
  flowGeneration++;
  pollController?.abort();
  resetFlow();
}

function cancelFlow(): void {
  const sessionId = flowSessionId.value;
  flowGeneration++;
  pollController?.abort();
  resetFlow();
  if (sessionId) void props.service.cancelOAuthSession(sessionId).catch(() => undefined);
}

function statusLabel(provider: OAuthProvider): string {
  if (provider.status.logged_in) return "Connected";
  if (provider.flow === "external") return "External — connect via CLI";
  return "Not connected";
}

watch(() => props.service, () => {
  flowGeneration++;
  pollController?.abort();
  resetFlow();
  providers.value = [];
  void load();
});

onMounted(() => void load());
onUnmounted(() => {
  alive = false;
  loadGeneration++;
  flowGeneration++;
  pollController?.abort();
  if (toastTimer !== null) clearTimeout(toastTimer);
});
</script>

<template>
  <section class="providers-page">
    <header class="providers-heading">
      <div><h1>OAuth providers</h1><p class="muted">Connect and manage provider credentials on the active profile.</p></div>
      <button class="control" type="button" :disabled="loading" @click="load(true)">Refresh</button>
    </header>
    <p v-if="toast" class="providers-toast" role="status">{{ toast }}</p>
    <div v-if="loading && providers.length === 0" class="panel providers-state">Loading providers…</div>
    <div v-else-if="error && providers.length === 0" class="panel providers-state">
      <p>{{ error }}</p><button class="control" type="button" @click="load()">Retry</button>
    </div>
    <div v-else-if="providers.length === 0" class="panel providers-state">
      <h2>No OAuth providers</h2><p class="muted">The dashboard returned an empty provider catalog.</p>
    </div>
    <div v-else class="providers-list">
      <article v-for="provider in providers" :key="provider.id" class="panel provider-card">
        <div class="provider-status-icon" :class="provider.status.logged_in ? 'connected' : 'disconnected'">{{ provider.status.logged_in ? "✓" : provider.flow === "external" ? "↗" : "!" }}</div>
        <div class="provider-content">
          <h2>{{ provider.name }}</h2>
          <p class="muted">{{ statusLabel(provider) }}</p>
          <p v-if="provider.status.source_label" class="provider-source">Via {{ provider.status.source_label }}</p>
          <div class="provider-actions">
            <button v-if="flowActive" class="control" type="button" disabled>Authentication in progress</button>
            <button v-else-if="provider.status.logged_in && provider.disconnectable" class="control" type="button" :disabled="actingId === provider.id" @click="disconnectProvider(provider.id)">
              {{ actingId === provider.id ? "Disconnecting…" : "Disconnect" }}
            </button>
            <span v-else-if="provider.status.logged_in && provider.disconnect_hint" class="muted">{{ provider.disconnect_hint }}</span>
            <button v-else-if="!provider.status.logged_in" class="primary-button" type="button" :disabled="actingId === provider.id" @click="startFlow(provider)">
              {{ provider.flow === "external" ? "How to connect" : "Connect" }}
            </button>
          </div>
        </div>
      </article>
    </div>

    <div v-if="flowPhase !== 'idle' && flowProvider" class="providers-backdrop" role="presentation" @click.self="cancelFlow">
      <section class="panel providers-dialog" role="dialog" aria-modal="true" :aria-labelledby="'oauth-title'">
        <h2 id="oauth-title">{{ flowProvider.name }}</h2>
        <template v-if="flowPhase === 'show_cli'">
          <p>Connect this external provider using the CLI command below.</p>
          <pre v-if="flowProvider.cli_command">{{ flowProvider.cli_command }}</pre>
        </template>
        <template v-else-if="flowPhase === 'starting'">
          <p class="muted">Starting authentication…</p>
        </template>
        <template v-else-if="flowPhase === 'waiting_code'">
          <a v-if="safeAuthUrl" :href="safeAuthUrl" target="_blank" rel="noopener noreferrer">Open authorization page ↗</a>
          <p class="muted">After authorizing in your browser, paste the callback code here.</p>
          <label for="oauth-code">Authorization code</label>
          <input id="oauth-code" v-model="flowCodeInput" class="field" autocomplete="off" spellcheck="false">
          <p v-if="flowErrorMessage" class="provider-error">{{ flowErrorMessage }}</p>
        </template>
        <template v-else-if="flowPhase === 'polling'">
          <p>Complete authorization using the device code.</p>
          <code v-if="flowStart?.user_code" class="device-code">{{ flowStart.user_code }}</code>
          <a v-if="safeVerificationUrl" :href="safeVerificationUrl" target="_blank" rel="noopener noreferrer">{{ safeVerificationUrl }}</a>
          <p v-if="flowExpiresIn" class="muted">Expires in {{ flowExpiresIn }}</p>
          <p class="muted">{{ flowStatus === "pending" ? "Waiting for authorization…" : flowStatus }}</p>
          <p v-if="flowErrorMessage" class="provider-error">{{ flowErrorMessage }}</p>
        </template>
        <template v-else-if="flowPhase === 'done'">
          <p>Provider connected successfully.</p>
        </template>
        <template v-else-if="flowPhase === 'error'">
          <p class="provider-error">{{ flowErrorMessage || "Authentication failed." }}</p>
        </template>
        <div class="provider-dialog-actions">
          <button v-if="flowPhase === 'waiting_code'" class="primary-button" type="button" :disabled="!flowCodeInput.trim()" @click="submitCode">Submit code</button>
          <button v-else-if="flowPhase === 'done' || flowPhase === 'error' || flowPhase === 'show_cli'" class="primary-button" type="button" @click="dismissFlow">{{ flowPhase === 'done' ? "Done" : "Close" }}</button>
          <button v-else class="control" type="button" @click="cancelFlow">Cancel</button>
          <button v-if="flowPhase === 'waiting_code'" class="control" type="button" @click="cancelFlow">Cancel</button>
        </div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.providers-page, .providers-list { display: grid; gap: 12px; }
.providers-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.providers-heading h1, .providers-heading p { margin: 0; }
.providers-heading p { margin-top: 6px; }
.provider-card { display: flex; align-items: flex-start; gap: 12px; padding: 14px; }
.provider-status-icon { width: 24px; height: 24px; display: grid; place-items: center; border-radius: 50%; font-weight: 700; }
.provider-status-icon.connected { color: var(--hermes-status-success); background: color-mix(in srgb, var(--hermes-status-success) 14%, transparent); }
.provider-status-icon.disconnected { color: var(--hermes-status-warning); background: color-mix(in srgb, var(--hermes-status-warning) 14%, transparent); }
.provider-content { min-width: 0; flex: 1; }
.provider-content h2 { margin: 0; font-size: var(--md-sys-typescale-title-medium-font-size); }
.provider-content p { margin: 4px 0 0; }
.provider-source { color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-small-font-size); opacity: .7; }
.provider-actions { margin-top: 10px; display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
.providers-state { padding: 28px; display: grid; justify-items: center; gap: 8px; text-align: center; }
.providers-state h2, .providers-state p { margin: 0; }
.providers-toast { color: var(--hermes-status-success); margin: 0; }
.providers-backdrop { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 44%); }
.providers-dialog { width: min(100%, 480px); padding: 20px; display: grid; gap: 12px; box-shadow: 0 18px 48px rgb(0 0 0 / 24%); }
.providers-dialog h2, .providers-dialog p { margin: 0; }
.providers-dialog a { color: var(--md-sys-color-primary); overflow-wrap: anywhere; }
.providers-dialog label { color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-medium-font-size); }
.providers-dialog pre { white-space: pre-wrap; overflow-wrap: anywhere; padding: 12px; border-radius: 8px; background: var(--md-sys-color-surface-container-low); }
.device-code { display: block; font-size: 1.5rem; font-weight: 700; letter-spacing: .08em; text-align: center; padding: 12px; background: var(--md-sys-color-surface-container); border-radius: 8px; }
.provider-dialog-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
.provider-error { color: var(--md-sys-color-error); }
@media (max-width: 560px) { .providers-heading { flex-direction: column; } }
</style>
