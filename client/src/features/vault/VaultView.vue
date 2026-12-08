<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import type { VaultItem, VaultSource } from "@hermes-web/shared/types";
import { HermesVaultService } from "../../services/vault/vaultService";

const props = defineProps<{ service: HermesVaultService }>();
const sources = ref<VaultSource[]>([]);
const items = ref<VaultItem[]>([]);
const loading = ref(true), busy = ref(false);
const error = ref(""), notice = ref("");
const unlockTarget = ref<VaultSource | null>(null);
const password = ref("");
const revealPassword = ref(false);
const search = ref("");
const filteredItems = computed(() => {
  const query = search.value.trim().toLowerCase();
  if (!query) return items.value;
  return items.value.filter(item => [item.label, item.identifier, item.origin, item.backend, item.kind].some(value => value?.toLowerCase().includes(query)));
});
const unlockedExternal = computed(() => sources.value.some(source => source.name !== "local" && source.needs_unlock && source.unlocked));
async function load(): Promise<void> {
  loading.value = true; error.value = "";
  try {
    const [nextSources, nextItems] = await Promise.all([
      props.service.getSources(),
      props.service.listItems().catch(() => [])
    ]);
    sources.value = nextSources;
    items.value = nextItems;
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not load credential vault."; }
  finally { loading.value = false; }
}
async function toggleSource(source: VaultSource, enabled: boolean): Promise<void> {
  if (source.name === "local" || !source.installed || busy.value) return;
  busy.value = true; error.value = "";
  try {
    const accepted = await props.service.setSourceEnabled(source.name, enabled);
    if (!accepted) throw new Error("Vault did not confirm the source setting.");
    notice.value = `${source.display_name} ${enabled ? "enabled" : "disabled"}.`;
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not update vault source."; }
  finally { busy.value = false; }
}
function openUnlock(source: VaultSource): void {
  unlockTarget.value = source; password.value = ""; revealPassword.value = false;
}
function closeUnlock(): void {
  unlockTarget.value = null; password.value = ""; revealPassword.value = false;
}
async function unlock(): Promise<void> {
  const source = unlockTarget.value;
  const secret = password.value;
  if (!source || !secret || busy.value) return;
  password.value = "";
  busy.value = true; error.value = "";
  try {
    const success = await props.service.unlockSource(source.name, secret);
    closeUnlock();
    notice.value = success ? `${source.display_name} unlocked.` : `Could not unlock ${source.display_name}. Check the password and try again.`;
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Vault unlock failed."; }
  finally { busy.value = false; }
}
async function lockSource(name?: string): Promise<void> {
  if (busy.value) return;
  busy.value = true; error.value = "";
  try {
    const success = await props.service.lockSource(name);
    if (!success) throw new Error("Vault did not confirm the lock operation.");
    notice.value = name ? `Locked ${name}.` : "All external password managers locked.";
    await load();
  } catch (cause) { error.value = cause instanceof Error ? cause.message : "Could not lock vault source."; }
  finally { busy.value = false; }
}
function itemTitle(item: VaultItem): string { return item.label.trim() || item.origin || item.id; }
watch(() => props.service, () => { sources.value = []; items.value = []; closeUnlock(); void load(); });
onMounted(() => void load());
</script>

<template>
<section class="vault-view">
  <header class="vault-heading"><div><h2>Credential vault</h2><p class="muted">Manage password-manager access and inspect stored credential metadata.</p></div><button class="control" :disabled="loading || busy" @click="load">Refresh</button></header>
  <p v-if="error" class="error" role="alert">{{ error }}</p><p v-if="notice" class="notice" role="status">{{ notice }}</p>
  <div v-if="loading" class="panel muted">Loading vault sources…</div>
  <template v-else>
    <section class="panel vault-sources">
      <header><div><h3>Password manager sources</h3><p class="muted">Passwords are sent only to the connected gateway for unlock operations.</p></div><button v-if="unlockedExternal" class="control" :disabled="busy" @click="lockSource()">Lock all</button></header>
      <article v-for="source in sources" :key="source.name" class="vault-source-row">
        <div class="vault-source-info">
          <strong>{{ source.display_name }}</strong>
          <span class="vault-status" :data-state="source.name === 'local' || source.unlocked ? 'unlocked' : !source.installed ? 'missing' : 'locked'">
            {{ source.name === 'local' || source.unlocked ? 'Unlocked' : !source.installed ? 'Not installed' : 'Locked' }}
          </span>
          <small class="muted">{{ source.name === 'local' ? 'Built-in encrypted vault' : source.needs_unlock ? 'Requires a password to access stored credentials' : 'External password manager' }}</small>
        </div>
        <div v-if="source.name !== 'local' && source.installed" class="vault-source-actions">
          <button v-if="source.needs_unlock && source.unlocked" class="control" :disabled="busy" @click="lockSource(source.name)">Lock</button>
          <button v-else-if="source.needs_unlock" class="primary-button" :disabled="busy || !source.enabled" @click="openUnlock(source)">Unlock</button>
          <label class="vault-toggle"><input type="checkbox" :checked="source.enabled" :disabled="busy" @change="toggleSource(source, ($event.target as HTMLInputElement).checked)" /> Enabled</label>
        </div>
        <span v-else-if="source.name !== 'local'" class="muted">Install this password manager on the Hermes host to enable it.</span>
      </article>
      <p v-if="!sources.length" class="muted">No vault sources are available.</p>
    </section>

    <section class="panel vault-items">
      <header><div><h3>Stored credential metadata <span class="vault-item-count">{{ items.length }}</span></h3><p class="muted">Secret values are not returned or displayed here.</p></div></header>
      <input v-model="search" class="field-input vault-search" type="search" placeholder="Search labels, identifiers or sources" />
      <div v-if="!filteredItems.length" class="muted vault-empty">{{ items.length ? "No credentials match your search." : "No credential metadata is currently available. Unlock a source if needed." }}</div>
      <article v-for="item in filteredItems" :key="item.id" class="vault-item-row">
        <div class="vault-item-icon"><span aria-hidden="true">⌑</span></div>
        <div class="vault-item-info"><strong>{{ itemTitle(item) }}</strong><small v-if="item.identifier || item.origin" class="muted">{{ item.identifier || item.origin }}</small><small class="muted">{{ item.kind }}</small></div>
        <div class="vault-item-badges"><span>{{ item.backend }}</span><span v-if="item.has_otp">OTP</span></div>
      </article>
    </section>
  </template>
  <div v-if="unlockTarget" class="vault-dialog-backdrop" role="presentation" @click.self="closeUnlock">
    <form class="panel vault-dialog" role="dialog" aria-modal="true" :aria-label="'Unlock ' + unlockTarget.display_name" @submit.prevent="unlock">
      <h3>Unlock {{ unlockTarget.display_name }}</h3>
      <p class="muted">Enter the password for this password manager. It will not be saved in the web application.</p>
      <div class="vault-password-field"><input v-model="password" class="field-input" :type="revealPassword ? 'text' : 'password'" autocomplete="current-password" autofocus placeholder="Password" /><button class="control" type="button" @click="revealPassword = !revealPassword">{{ revealPassword ? "Hide" : "Show" }}</button></div>
      <div class="vault-dialog-actions"><button class="primary-button" :disabled="busy || !password">Unlock</button><button class="control" type="button" :disabled="busy" @click="closeUnlock">Cancel</button></div>
    </form>
  </div>
</section>
</template>

<style scoped>
.vault-view{display:grid;gap:16px;min-width:0}.vault-heading,.vault-sources>header,.vault-items>header,.vault-source-row,.vault-source-actions,.vault-item-row,.vault-item-badges,.vault-dialog-actions,.vault-password-field{display:flex;align-items:center;gap:10px;flex-wrap:wrap}.vault-heading,.vault-sources>header,.vault-items>header,.vault-source-row,.vault-item-row{justify-content:space-between}.vault-heading h2,.vault-sources h3,.vault-items h3{margin:0}.vault-heading p,.vault-sources header p,.vault-items header p{margin:5px 0 0}.vault-sources,.vault-items{display:grid;gap:12px}.vault-source-row,.vault-item-row{padding:12px 0;border-top:1px solid var(--md-sys-color-outline-variant)}.vault-source-info,.vault-item-info{display:grid;gap:4px;min-width:0}.vault-source-info small,.vault-item-info small{font-size:.8rem}.vault-status,.vault-item-badges span,.vault-item-count{border-radius:999px;padding:3px 9px;background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container);font-size:.76rem}.vault-status[data-state="unlocked"]{background:var(--md-sys-color-tertiary-container);color:var(--md-sys-color-on-tertiary-container)}.vault-status[data-state="locked"]{background:var(--md-sys-color-error-container);color:var(--md-sys-color-on-error-container)}.vault-toggle{display:flex;align-items:center;gap:6px}.vault-search{width:100%;max-width:480px}.vault-item-icon{width:34px;height:34px;border-radius:10px;background:var(--md-sys-color-secondary-container);display:grid;place-items:center;color:var(--md-sys-color-on-secondary-container);font-size:1.2rem}.vault-item-info{flex:1;overflow-wrap:anywhere}.vault-item-badges{justify-content:flex-end}.vault-empty{padding:18px 0}.vault-dialog-backdrop{position:fixed;inset:0;z-index:1000;display:grid;place-items:center;padding:18px;background:#0008}.vault-dialog{width:min(480px,100%);display:grid;gap:14px;box-shadow:0 16px 48px #0004}.vault-dialog h3,.vault-dialog p{margin:0}.vault-password-field>*:first-child{flex:1;min-width:0}.vault-dialog-actions{justify-content:flex-end}@media(max-width:640px){.vault-source-row{align-items:flex-start}.vault-source-actions{width:100%;justify-content:space-between}.vault-item-badges{width:100%;justify-content:flex-start}}
</style>
