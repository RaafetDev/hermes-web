<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import type { WebhookSubscription, WebhooksResponse } from "@hermes-web/shared/types";
import { HermesWebhookService } from "../../services/webhooks/webhookService";

const props = withDefaults(defineProps<{ service: HermesWebhookService; profile?: string }>(), { profile: "default" });

interface WebhookSnapshot {
  enabled: boolean;
  baseUrl: string | null;
  subscriptions: WebhookSubscription[];
}
const cache = new Map<string, WebhookSnapshot>();
const enabled = ref(false);
const baseUrl = ref<string | null>(null);
const subscriptions = ref<WebhookSubscription[]>([]);
const hasSnapshot = ref(false);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const noticeIsError = ref(false);
const isActionRunning = ref(false);
const togglingNames = ref<Set<string>>(new Set());
const deleteTarget = ref<WebhookSubscription | null>(null);
const isDeleting = ref(false);
const selected = ref<WebhookSubscription | null>(null);
const query = ref("");
const showCreateDialog = ref(false);
const createFormName = ref("");
const createFormDescription = ref("");
const createFormEvents = ref("");
const createFormDeliver = ref("log");
const createFormSecret = ref("");
const createFormError = ref<string | null>(null);
let loadGeneration = 0;
let actionGeneration = 0;

const filteredSubscriptions = computed(() => {
  const value = query.value.trim().toLocaleLowerCase();
  if (!value) return subscriptions.value;
  return subscriptions.value.filter(sub =>
    sub.name.toLocaleLowerCase().includes(value)
    || (sub.description ?? "").toLocaleLowerCase().includes(value)
    || (sub.events ?? []).some(event => event.toLocaleLowerCase().includes(value))
  );
});

function applySnapshot(snapshot: WebhookSnapshot): void {
  hasSnapshot.value = true;
  enabled.value = snapshot.enabled;
  baseUrl.value = snapshot.baseUrl;
  subscriptions.value = snapshot.subscriptions;
}

function snapshotFromResponse(response: WebhooksResponse): WebhookSnapshot {
  return {
    enabled: response.enabled,
    baseUrl: response.base_url ?? null,
    subscriptions: response.subscriptions ?? []
  };
}

function setNotice(message: string, isError = false): void {
  notice.value = message;
  noticeIsError.value = isError;
}

async function load(forceRefresh = false): Promise<void> {
  const profile = props.profile;
  const generation = ++loadGeneration;
  const cached = cache.get(profile);
  if (cached) applySnapshot(cached);
  loading.value = !cached;
  error.value = "";
  try {
    const response = await props.service.getWebhooks();
    if (generation !== loadGeneration || profile !== props.profile) return;
    const snapshot = snapshotFromResponse(response);
    cache.set(profile, snapshot);
    applySnapshot(snapshot);
  } catch (cause) {
    if (generation !== loadGeneration || profile !== props.profile) return;
    error.value = cause instanceof Error ? cause.message : "Failed to load webhooks.";
  } finally {
    if (generation === loadGeneration) loading.value = false;
  }
  void forceRefresh;
}

function resetScope(): void {
  loadGeneration++;
  actionGeneration++;
  enabled.value = false;
  baseUrl.value = null;
  subscriptions.value = [];
  hasSnapshot.value = false;
  loading.value = false;
  error.value = "";
  notice.value = "";
  noticeIsError.value = false;
  isActionRunning.value = false;
  isDeleting.value = false;
  showCreateDialog.value = false;
  createFormName.value = "";
  createFormDescription.value = "";
  createFormEvents.value = "";
  createFormDeliver.value = "log";
  createFormSecret.value = "";
  createFormError.value = null;
  togglingNames.value = new Set();
  deleteTarget.value = null;
  selected.value = null;
  void load();
}

watch(() => props.profile, resetScope);
onMounted(() => void load());

async function toggleGlobal(targetEnabled: boolean): Promise<void> {
  if (isActionRunning.value) return;
  const originalEnabled = enabled.value;
  const profile = props.profile;
  const generation = ++actionGeneration;
  enabled.value = targetEnabled;
  isActionRunning.value = true;
  setNotice("");
  try {
    const result = await props.service.configureWebhookPlatform(targetEnabled, profile);
    if (generation !== actionGeneration || profile !== props.profile) return;
    if (!result.ok) {
      enabled.value = originalEnabled;
      setNotice("Failed to toggle webhooks: Gateway refused update", true);
      return;
    }
    setNotice(`Webhooks global status ${targetEnabled ? "enabled" : "disabled"}`);
    await load(true);
  } catch (cause) {
    if (generation !== actionGeneration || profile !== props.profile) return;
    enabled.value = originalEnabled;
    setNotice(`Failed to toggle webhooks: ${cause instanceof Error ? cause.message : "Request failed"}`, true);
  } finally {
    if (generation === actionGeneration && profile === props.profile) isActionRunning.value = false;
  }
}

function isSubscriptionBusy(name: string): boolean {
  return togglingNames.value.has(name);
}

async function toggleSubscription(name: string, targetEnabled: boolean): Promise<void> {
  const profile = props.profile;
  const next = new Set(togglingNames.value);
  next.add(name);
  togglingNames.value = next;
  setNotice("");
  try {
    await props.service.setWebhookEnabled(name, targetEnabled);
    if (profile !== props.profile) return;
    setNotice(`Subscription "${name}" ${targetEnabled ? "enabled" : "disabled"}`);
    await load(true);
  } catch (cause) {
    if (profile !== props.profile) return;
    setNotice(`Failed to toggle "${name}": ${cause instanceof Error ? cause.message : "Request failed"}`, true);
  } finally {
    if (profile === props.profile) {
      const updated = new Set(togglingNames.value);
      updated.delete(name);
      togglingNames.value = updated;
    }
  }
}

function openCreateDialog(): void {
  createFormName.value = "";
  createFormDescription.value = "";
  createFormEvents.value = "";
  createFormDeliver.value = "log";
  createFormSecret.value = "";
  createFormError.value = null;
  showCreateDialog.value = true;
}

function dismissCreateDialog(): void {
  if (isActionRunning.value) return;
  showCreateDialog.value = false;
  createFormError.value = null;
}

async function createSubscription(): Promise<void> {
  if (isActionRunning.value) return;
  const name = createFormName.value.trim();
  if (!name) {
    createFormError.value = "Name is required";
    return;
  }
  const profile = props.profile;
  const events = createFormEvents.value.split(",").map(value => value.trim()).filter(Boolean);
  isActionRunning.value = true;
  createFormError.value = null;
  try {
    await props.service.createWebhook({
      name,
      description: createFormDescription.value.trim() || null,
      events: events.length ? events : null,
      deliver: createFormDeliver.value.trim() || null,
      secret: createFormSecret.value.trim() || null
    });
    if (profile !== props.profile) return;
    showCreateDialog.value = false;
    createFormSecret.value = "";
    setNotice(`Subscription "${name}" created`);
    await load(true);
  } catch (cause) {
    if (profile === props.profile) {
      createFormError.value = cause instanceof Error ? cause.message : "Could not create the subscription.";
    }
  } finally {
    if (profile === props.profile) isActionRunning.value = false;
  }
}

async function confirmDelete(): Promise<void> {
  const target = deleteTarget.value;
  if (!target || isDeleting.value) return;
  const profile = props.profile;
  isDeleting.value = true;
  setNotice("");
  try {
    await props.service.deleteWebhook(target.name);
    if (profile !== props.profile) return;
    deleteTarget.value = null;
    if (selected.value?.name === target.name) selected.value = null;
    setNotice(`Subscription "${target.name}" deleted`);
    await load(true);
  } catch (cause) {
    if (profile === props.profile) setNotice(`Failed to delete "${target.name}": ${cause instanceof Error ? cause.message : "Request failed"}`, true);
  } finally {
    if (profile === props.profile) isDeleting.value = false;
  }
}

function displayName(name: string): string {
  return name ? name[0]!.toLocaleUpperCase() + name.slice(1) : name;
}
</script>

<template>
  <section class="webhooks-page">
    <header class="webhooks-heading">
      <div>
        <h1>Webhooks</h1>
        <p class="muted">Manage incoming webhook subscriptions and their delivery settings.</p>
      </div>
      <div class="webhooks-heading-actions">
        <button class="control" type="button" :disabled="loading" @click="load(true)">{{ loading ? "Refreshing…" : "Refresh" }}</button>
        <button class="primary-button" type="button" @click="openCreateDialog">Add subscription</button>
      </div>
    </header>

    <p v-if="notice" :class="noticeIsError ? 'webhooks-error' : 'webhooks-notice'" role="status">{{ notice }}</p>
    <p v-if="error" class="webhooks-error" role="alert">{{ error }}</p>

    <div v-if="loading && !hasSnapshot" class="panel webhooks-empty">Loading webhooks…</div>
    <div v-else-if="error && !hasSnapshot" class="panel webhooks-empty">
      <p>Webhook settings could not be loaded.</p>
      <button class="control" type="button" @click="load(true)">Retry</button>
    </div>
    <template v-else>
      <section class="panel webhooks-global" :data-enabled="enabled">
        <div>
          <h2>Global webhook status</h2>
          <p v-if="baseUrl" class="muted webhooks-base-url" :title="baseUrl">{{ baseUrl }}</p>
          <p v-else class="muted">Receiver URL not provided by the dashboard.</p>
        </div>
        <label class="webhooks-switch">
          <span>{{ enabled ? "Enabled" : "Disabled" }}</span>
          <input type="checkbox" :checked="enabled" :disabled="isActionRunning" @change="toggleGlobal(($event.target as HTMLInputElement).checked)" />
        </label>
      </section>

      <section class="webhooks-subscriptions">
        <header class="webhooks-subheading">
          <h2>Subscriptions <span class="muted">({{ subscriptions.length }})</span></h2>
          <input v-model="query" class="field-input webhooks-search" type="search" placeholder="Search subscriptions…" aria-label="Search webhook subscriptions" />
        </header>

        <div v-if="!filteredSubscriptions.length" class="panel webhooks-empty">
          <h3>{{ subscriptions.length ? "No matching subscriptions" : "No webhook subscriptions" }}</h3>
          <p class="muted">{{ subscriptions.length ? "Try another search." : "Create a subscription to receive selected Hermes events." }}</p>
          <button v-if="!subscriptions.length" class="primary-button" type="button" @click="openCreateDialog">Add subscription</button>
        </div>

        <div v-else class="webhooks-list">
          <article v-for="sub in filteredSubscriptions" :key="sub.name" class="panel webhook-card" :data-disabled="sub.enabled === false">
            <div class="webhook-card-top">
              <button class="webhook-title" type="button" @click="selected = sub">{{ displayName(sub.name) }}</button>
              <span v-if="sub.secret_set" class="webhook-secret">Secret configured</span>
              <span v-if="sub.deliver && sub.deliver !== 'log'" class="webhook-deliver">{{ sub.deliver }}</span>
              <div class="webhook-card-actions">
                <label class="webhooks-switch compact">
                  <input type="checkbox" :checked="sub.enabled ?? true" :disabled="isSubscriptionBusy(sub.name)" @change="toggleSubscription(sub.name, ($event.target as HTMLInputElement).checked)" />
                  <span>{{ isSubscriptionBusy(sub.name) ? "Updating…" : (sub.enabled === false ? "Disabled" : "Enabled") }}</span>
                </label>
                <button class="control webhook-delete" type="button" :disabled="isSubscriptionBusy(sub.name)" @click="deleteTarget = sub">Delete</button>
              </div>
            </div>
            <p v-if="sub.description" class="webhook-description">{{ sub.description }}</p>
            <div v-if="sub.events?.length" class="webhook-events">
              <span v-for="event in sub.events" :key="event" class="webhook-event">{{ event }}</span>
            </div>
            <code class="webhook-url" :title="sub.url">{{ sub.url }}</code>
          </article>
        </div>
      </section>
    </template>

    <div v-if="showCreateDialog" class="webhook-scrim" role="presentation" @click.self="dismissCreateDialog" @keydown.esc="dismissCreateDialog" tabindex="-1">
      <section class="webhook-dialog" role="dialog" aria-modal="true" aria-labelledby="webhook-create-title">
        <h2 id="webhook-create-title">Create webhook subscription</h2>
        <form class="webhook-form" @submit.prevent="createSubscription">
          <label class="field">
            <span class="field-label">Name</span>
            <input v-model="createFormName" class="field-input" type="text" autocomplete="off" required />
          </label>
          <label class="field">
            <span class="field-label">Description</span>
            <input v-model="createFormDescription" class="field-input" type="text" />
          </label>
          <label class="field">
            <span class="field-label">Events (comma-separated)</span>
            <input v-model="createFormEvents" class="field-input" type="text" placeholder="session.completed, task.failed" />
          </label>
          <label class="field">
            <span class="field-label">Deliver</span>
            <input v-model="createFormDeliver" class="field-input" type="text" placeholder="log" />
          </label>
          <label class="field">
            <span class="field-label">Secret</span>
            <input v-model="createFormSecret" class="field-input" type="password" autocomplete="new-password" />
          </label>
          <p v-if="createFormError" class="webhooks-error" role="alert">{{ createFormError }}</p>
          <footer class="webhook-dialog-actions">
            <button class="control" type="button" :disabled="isActionRunning" @click="dismissCreateDialog">Cancel</button>
            <button class="primary-button" type="submit" :disabled="isActionRunning">{{ isActionRunning ? "Creating…" : "Create" }}</button>
          </footer>
        </form>
      </section>
    </div>

    <div v-if="deleteTarget" class="webhook-scrim" role="presentation" @click.self="!isDeleting && (deleteTarget = null)">
      <section class="webhook-dialog webhook-confirm" role="alertdialog" aria-modal="true" aria-labelledby="webhook-delete-title">
        <h2 id="webhook-delete-title">Delete subscription?</h2>
        <p>Delete “{{ deleteTarget.name }}”? This action cannot be undone.</p>
        <footer class="webhook-dialog-actions">
          <button class="control" type="button" :disabled="isDeleting" @click="deleteTarget = null">Cancel</button>
          <button class="primary-button webhook-danger" type="button" :disabled="isDeleting" @click="confirmDelete">{{ isDeleting ? "Deleting…" : "Delete" }}</button>
        </footer>
      </section>
    </div>

    <div v-if="selected" class="webhook-scrim" role="presentation" @click.self="selected = null">
      <section class="webhook-dialog" role="dialog" aria-modal="true" aria-labelledby="webhook-detail-title">
        <h2 id="webhook-detail-title">{{ selected.name }}</h2>
        <dl class="webhook-details">
          <dt>Description</dt><dd>{{ selected.description || "—" }}</dd>
          <dt>Events</dt><dd>{{ selected.events?.join(", ") || "All/default events" }}</dd>
          <dt>Delivery</dt><dd>{{ selected.deliver || "—" }}</dd>
          <dt>Deliver only</dt><dd>{{ selected.deliver_only == null ? "—" : selected.deliver_only ? "Yes" : "No" }}</dd>
          <dt>Secret</dt><dd>{{ selected.secret_set ? "Configured" : "Not configured" }}</dd>
          <dt>Enabled</dt><dd>{{ selected.enabled === false ? "No" : "Yes" }}</dd>
          <dt>Created</dt><dd>{{ selected.created_at || "—" }}</dd>
          <dt>URL</dt><dd><code>{{ selected.url }}</code></dd>
          <dt v-if="selected.prompt">Prompt</dt><dd v-if="selected.prompt">{{ selected.prompt }}</dd>
          <dt v-if="selected.skills?.length">Skills</dt><dd v-if="selected.skills?.length">{{ selected.skills.join(", ") }}</dd>
        </dl>
        <footer class="webhook-dialog-actions">
          <button class="primary-button" type="button" @click="selected = null">Close</button>
        </footer>
      </section>
    </div>
  </section>
</template>

<style scoped>
.webhooks-page { display: grid; gap: 18px; }
.webhooks-heading { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
.webhooks-heading h1 { margin: 0 0 6px; }
.webhooks-heading p { margin: 0; }
.webhooks-heading-actions { display: flex; gap: 8px; flex-wrap: wrap; }
.webhooks-global { display: flex; align-items: center; justify-content: space-between; gap: 16px; border-color: color-mix(in srgb, var(--md-sys-color-primary) 28%, var(--md-sys-color-outline-variant)); }
.webhooks-global[data-enabled="true"] { background: var(--md-sys-color-surface-container); }
.webhooks-global h2, .webhooks-subheading h2 { margin: 0; }
.webhooks-base-url { max-width: min(68vw, 720px); overflow: hidden; text-overflow: ellipsis; white-space: nowrap; margin: 6px 0 0; }
.webhooks-switch { display: inline-flex; align-items: center; gap: 8px; white-space: nowrap; }
.webhooks-switch input { width: 42px; height: 22px; accent-color: var(--md-sys-color-primary); }
.webhooks-switch.compact input { width: 34px; height: 18px; }
.webhooks-subscriptions { display: grid; gap: 12px; }
.webhooks-subheading { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.webhooks-search { width: min(100%, 320px); }
.webhooks-list { display: grid; gap: 12px; }
.webhook-card { display: grid; gap: 10px; }
.webhook-card[data-disabled="true"] { opacity: .75; }
.webhook-card-top { display: flex; align-items: center; flex-wrap: wrap; gap: 8px 12px; }
.webhook-title { padding: 0; border: 0; background: transparent; color: var(--md-sys-color-on-surface); font: inherit; font-weight: 650; text-align: start; cursor: pointer; }
.webhook-secret, .webhook-deliver, .webhook-event { border-radius: 999px; padding: 3px 8px; background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); font-size: var(--md-sys-typescale-label-small-font-size); }
.webhook-card-actions { display: flex; align-items: center; gap: 8px; margin-inline-start: auto; }
.webhook-delete, .webhook-danger { color: var(--hermes-status-error); }
.webhook-description { margin: 0; color: var(--md-sys-color-on-surface-variant); }
.webhook-events { display: flex; flex-wrap: wrap; gap: 6px; }
.webhook-event { background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); }
.webhook-url { display: block; max-width: 100%; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--md-sys-color-on-surface-variant); }
.webhooks-empty { display: grid; justify-items: center; gap: 10px; padding: 28px; text-align: center; }
.webhooks-empty h3, .webhooks-empty p { margin: 0; }
.webhooks-error { color: var(--hermes-status-error); }
.webhooks-notice { color: var(--hermes-status-success); }
.webhook-scrim { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; padding: 16px; background: #0008; }
.webhook-dialog { width: min(600px, 100%); max-height: min(90vh, 820px); overflow: auto; display: grid; gap: 16px; padding: 22px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container); color: var(--md-sys-color-on-surface); box-shadow: 0 18px 48px #0005; }
.webhook-dialog h2 { margin: 0; }
.webhook-form { display: grid; gap: 12px; }
.webhook-form .field { display: grid; gap: 6px; }
.webhook-dialog-actions { display: flex; justify-content: flex-end; gap: 8px; }
.webhook-details { display: grid; grid-template-columns: minmax(110px, auto) minmax(0, 1fr); gap: 8px 12px; margin: 0; }
.webhook-details dt { color: var(--md-sys-color-on-surface-variant); }
.webhook-details dd { margin: 0; min-width: 0; overflow-wrap: anywhere; }
.webhook-details code { overflow-wrap: anywhere; }
@media (max-width: 640px) {
  .webhooks-heading, .webhooks-subheading { align-items: stretch; flex-direction: column; }
  .webhooks-global { align-items: flex-start; flex-direction: column; }
  .webhooks-search { width: 100%; }
  .webhook-card-actions { width: 100%; justify-content: flex-end; }
}
</style>
