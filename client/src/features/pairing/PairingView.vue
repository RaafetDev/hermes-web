<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import {
  formatPairingAge,
  pairingItemKey,
  type PairingItem,
  type PairingResponse
} from "@hermes-web/shared/types";
import {
  getCachedPairing,
  HermesPairingService,
  setCachedPairing
} from "../../services/pairing/pairingService";

const props = defineProps<{ service: HermesPairingService; refreshKey: number }>();
const pairing = ref<PairingResponse | null>(null);
const loading = ref(true);
const error = ref("");
const actionKey = ref<string | null>(null);
const toast = ref("");
let alive = true;
let loadGeneration = 0;
let actionGeneration = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const pending = computed(() => pairing.value?.pending ?? []);
const approved = computed(() => pairing.value?.approved ?? []);

function showToast(message: string): void {
  toast.value = message;
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.value = ""; toastTimer = null; }, 3000);
}

async function loadPairing(forceRefresh = false): Promise<void> {
  const generation = ++loadGeneration;
  const cached = forceRefresh ? null : getCachedPairing(props.service);
  if (cached) {
    pairing.value = cached;
    loading.value = false;
  } else if (!pairing.value) {
    loading.value = true;
  }
  error.value = "";
  try {
    const result = await props.service.getPairing();
    if (!alive || generation !== loadGeneration) return;
    pairing.value = result;
    setCachedPairing(props.service, result);
    loading.value = false;
  } catch (cause) {
    if (!alive || generation !== loadGeneration) return;
    loading.value = false;
    error.value = "Failed to load pairing: " + (cause instanceof Error ? cause.message : "Unknown error");
  }
}

async function runAction(key: string, action: () => Promise<void>, successMessage: string): Promise<void> {
  if (actionKey.value !== null) return;
  const generation = ++actionGeneration;
  actionKey.value = key;
  try {
    await action();
    if (!alive || generation !== actionGeneration) return;
    actionKey.value = null;
    showToast(successMessage);
    await loadPairing(true);
  } catch (cause) {
    if (!alive || generation !== actionGeneration) return;
    actionKey.value = null;
    showToast("Action failed: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    if (alive && generation === actionGeneration) actionKey.value = null;
  }
}

function approve(item: PairingItem): void {
  if (!item.request_id) return;
  void runAction("approve:" + item.request_id, () => props.service.approvePairing(item.platform, item.request_id!), "Pairing request approved");
}

function revoke(item: PairingItem): void {
  if (!item.user_id) return;
  void runAction("revoke:" + item.platform + ":" + item.user_id, () => props.service.revokePairing(item.platform, item.user_id!), "Access revoked for " + item.user_id);
}

function clearPending(): void {
  void runAction("clear", () => props.service.clearPendingPairing(), "Pending requests cleared");
}

function ageLabel(value?: number | null): string {
  return value == null ? "" : formatPairingAge(value);
}

watch(() => props.refreshKey, () => void loadPairing(true));

onMounted(() => void loadPairing());
onUnmounted(() => {
  alive = false;
  loadGeneration++;
  actionGeneration++;
  if (toastTimer !== null) clearTimeout(toastTimer);
});
</script>

<template>
  <section class="pairing-page">
    <header class="pairing-heading">
      <div>
        <h1>Pairing</h1>
        <p class="muted">Manage pending requests and approved direct-message users.</p>
      </div>
      <button class="control" type="button" :disabled="loading" @click="loadPairing(true)">Refresh</button>
    </header>

    <p v-if="toast" class="pairing-toast" role="status">{{ toast }}</p>
    <p v-if="error && pairing" class="pairing-warning" role="status">{{ error }}. Showing the last available snapshot.</p>

    <div v-if="loading && !pairing" class="panel pairing-state">Loading pairing requests…</div>
    <div v-else-if="error && !pairing" class="panel pairing-state">
      <p>{{ error }}</p>
      <button class="control" type="button" @click="loadPairing()">Retry</button>
    </div>
    <div v-else-if="!pairing || (!pending.length && !approved.length)" class="panel pairing-state">
      <h2>No pairing requests</h2>
      <p class="muted">There are no pending requests or approved users for this profile.</p>
    </div>
    <div v-else class="pairing-content">
      <section v-if="pending.length" class="pairing-section">
        <header class="pairing-section-heading">
          <h2>Pending requests <span>{{ pending.length }}</span></h2>
          <button class="control pairing-clear" type="button" :disabled="actionKey !== null" @click="clearPending">
            {{ actionKey === "clear" ? "Clearing…" : "Clear all" }}
          </button>
        </header>
        <article v-for="item in pending" :key="pairingItemKey(item)" class="panel pairing-card pairing-pending">
          <div class="pairing-item-main">
            <strong>{{ item.platform.toUpperCase() }}</strong>
            <span v-if="item.user_name">{{ item.user_name }}</span>
            <small>{{ item.user_id || "Unknown user" }}</small>
            <small v-if="item.age_minutes != null" class="muted">{{ ageLabel(item.age_minutes) }}</small>
          </div>
          <button class="primary-button" type="button" :disabled="!item.request_id || actionKey !== null" @click="approve(item)">
            {{ actionKey === "approve:" + item.request_id ? "Approving…" : "Approve" }}
          </button>
        </article>
      </section>

      <section class="pairing-section">
        <header class="pairing-section-heading">
          <h2>Approved users <span>{{ approved.length }}</span></h2>
        </header>
        <div v-if="!approved.length" class="panel pairing-empty-approved">No approved users.</div>
        <article v-for="item in approved" :key="pairingItemKey(item)" class="panel pairing-card">
          <div class="pairing-item-main">
            <strong>{{ item.platform.toUpperCase() }}</strong>
            <span v-if="item.user_name">{{ item.user_name }}</span>
            <small>{{ item.user_id || "Unknown user" }}</small>
          </div>
          <button class="control pairing-revoke" type="button" :disabled="!item.user_id || actionKey !== null" @click="revoke(item)">
            {{ actionKey === "revoke:" + item.platform + ":" + item.user_id ? "Revoking…" : "Revoke" }}
          </button>
        </article>
      </section>
    </div>
  </section>
</template>

<style scoped>
.pairing-page { display: grid; gap: 14px; }
.pairing-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; }
.pairing-heading h1 { margin: 0 0 6px; }
.pairing-heading p { margin: 0; }
.pairing-content, .pairing-section { display: grid; gap: 10px; }
.pairing-section-heading { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.pairing-section-heading h2 { margin: 0; font-size: var(--md-sys-typescale-title-medium-font-size); }
.pairing-section-heading h2 span { margin-inline-start: 6px; color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-medium-font-size); }
.pairing-card { display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 12px; }
.pairing-pending { background: color-mix(in srgb, var(--hermes-status-error) 8%, var(--md-sys-color-surface-container)); }
.pairing-item-main { min-width: 0; display: grid; gap: 4px; }
.pairing-item-main strong { font-size: var(--md-sys-typescale-title-small-font-size); }
.pairing-item-main span, .pairing-item-main small { overflow-wrap: anywhere; }
.pairing-item-main small { color: var(--md-sys-color-on-surface-variant); }
.pairing-clear, .pairing-revoke { color: var(--hermes-status-error); }
.pairing-empty-approved { padding: 22px; text-align: center; color: var(--md-sys-color-on-surface-variant); }
.pairing-state { display: grid; justify-items: center; gap: 8px; padding: 28px; text-align: center; }
.pairing-state h2, .pairing-state p { margin: 0; }
.pairing-toast { margin: 0; color: var(--hermes-status-success); }
.pairing-warning { margin: 0; color: var(--hermes-status-warning); font-size: var(--md-sys-typescale-body-small-font-size); }
@media (max-width: 560px) {
  .pairing-heading { flex-direction: column; }
  .pairing-card { align-items: flex-start; flex-direction: column; }
}
</style>
