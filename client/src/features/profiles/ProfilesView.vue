<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from "vue";
import {
  profileEffectiveDescription,
  profileEffectiveTitle,
  profileIsHidden,
  validateProfileName,
  type CreateProfileRequest,
  type ProfileInfo
} from "@hermes-web/shared/types";
import { HermesProfileService } from "../../services/profiles/profileService";
import type { HermesModelService } from "../../services/models/modelService";
import type { HermesSkillsService } from "../../services/skills/skillsService";

const ProfileBuilderView = defineAsyncComponent(() => import("./ProfileBuilderView.vue"));

const props = withDefaults(defineProps<{
  service: HermesProfileService;
  activeProfile: string;
  switchingProfile?: string | null;
  modelService?: HermesModelService | null;
  skillsService?: HermesSkillsService | null;
}>(), { switchingProfile: null, modelService: null, skillsService: null });
const emit = defineEmits<{ selectProfile: [name: string] }>();

const profiles = ref<ProfileInfo[]>([]);
const loading = ref(true);
const error = ref("");
const notice = ref("");
const search = ref("");
const showHidden = ref(localStorage.getItem("hermes-show-hidden") === "true");
const hiddenProfiles = ref<Set<string>>(new Set(readHiddenProfiles()));
const dialog = ref<"create" | "clone" | "rename" | "description" | "model" | "soul" | "delete" | "setup" | null>(null);
const target = ref<ProfileInfo | null>(null);
const busy = ref(false);
const builderOpen = ref(false);
const dialogError = ref("");
const nameValue = ref("");
const descriptionValue = ref("");
const providerValue = ref("");
const modelValue = ref("");
const soulValue = ref("");
const setupCommand = ref("");
const soulLoading = ref(false);
const setupLoading = ref(false);
const profileNameError = computed(() => nameValue.value.trim() ? validateProfileName(nameValue.value.trim()) : null);
const filteredProfiles = computed(() => {
  const query = search.value.trim().toLocaleLowerCase();
  return profiles.value.filter(profile => {
    const hidden = hiddenProfiles.value.has(profile.name) || profileIsHidden(profile);
    if (hidden && !showHidden.value) return false;
    if (!query) return true;
    return profile.name.toLocaleLowerCase().includes(query)
      || profileEffectiveTitle(profile).toLocaleLowerCase().includes(query)
      || profileEffectiveDescription(profile).toLocaleLowerCase().includes(query)
      || (profile.provider ?? "").toLocaleLowerCase().includes(query)
      || (profile.model ?? "").toLocaleLowerCase().includes(query);
  });
});

function readHiddenProfiles(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem("hermes-hidden-profiles") ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function persistHiddenProfiles(): void {
  localStorage.setItem("hermes-hidden-profiles", JSON.stringify([...hiddenProfiles.value]));
}

async function load(): Promise<void> {
  loading.value = true;
  error.value = "";
  try {
    const response = await props.service.getProfiles();
    profiles.value = response.profiles ?? [];
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Failed to load profiles.";
  } finally {
    loading.value = false;
  }
}

onMounted(() => void load());

function openBuilder(): void {
  dialog.value = null;
  target.value = null;
  dialogError.value = "";
  builderOpen.value = true;
}
async function handleBuilderCreated(name: string): Promise<void> {
  builderOpen.value = false;
  notice.value = "Profile \"" + name + "\" created";
  await load();
}

function openDialog(kind: NonNullable<typeof dialog.value>, profile: ProfileInfo | null = null): void {
  target.value = profile;
  dialogError.value = "";
  nameValue.value = "";
  descriptionValue.value = "";
  providerValue.value = profile?.provider ?? "";
  modelValue.value = profile?.model ?? "";
  soulValue.value = "";
  setupCommand.value = "";
  dialog.value = kind;
  if (kind === "rename" && profile) nameValue.value = profile.name;
  if (kind === "description" && profile) descriptionValue.value = profile.description ?? "";
  if (kind === "soul" && profile) void loadSoul(profile.name);
  if (kind === "setup" && profile) void loadSetupCommand(profile.name);
}

function closeDialog(): void {
  if (busy.value) return;
  dialog.value = null;
  target.value = null;
  dialogError.value = "";
}

function toggleHidden(name: string): void {
  const next = new Set(hiddenProfiles.value);
  if (next.has(name)) next.delete(name); else next.add(name);
  hiddenProfiles.value = next;
  persistHiddenProfiles();
}

function toggleShowHidden(): void {
  showHidden.value = !showHidden.value;
  localStorage.setItem("hermes-show-hidden", String(showHidden.value));
}

function selectProfile(name: string): void {
  if (name === props.activeProfile || props.switchingProfile) return;
  emit("selectProfile", name);
}

async function saveCreate(): Promise<void> {
  const name = nameValue.value.trim();
  if (!name) { dialogError.value = "Profile name is required"; return; }
  if (validateProfileName(name)) { dialogError.value = validateProfileName(name) ?? ""; return; }
  const body: CreateProfileRequest = {
    name,
    description: descriptionValue.value.trim() || null,
    provider: providerValue.value.trim() || null,
    model: modelValue.value.trim() || null
  };
  await perform(async () => props.service.createProfile(body), `Profile "${name}" created`);
}

async function saveClone(): Promise<void> {
  const name = nameValue.value.trim();
  if (!target.value) return;
  if (!name) { dialogError.value = "Profile name is required"; return; }
  if (validateProfileName(name)) { dialogError.value = validateProfileName(name) ?? ""; return; }
  await perform(
    async () => props.service.createProfile({ name, clone_from: target.value!.name }),
    `Profile "${target.value.name}" cloned to "${name}"`
  );
}

async function saveRename(): Promise<void> {
  if (!target.value) return;
  const name = nameValue.value.trim();
  if (!name) { dialogError.value = "Profile name is required"; return; }
  if (validateProfileName(name)) { dialogError.value = validateProfileName(name) ?? ""; return; }
  if (name === target.value.name) { closeDialog(); return; }
  const oldName = target.value.name;
  await perform(async () => props.service.renameProfile(oldName, { new_name: name }), `Profile renamed to "${name}"`, () => {
    if (props.activeProfile === oldName) emit("selectProfile", name);
  });
}

async function saveDescription(): Promise<void> {
  if (!target.value) return;
  const name = target.value.name;
  await perform(
    async () => props.service.updateProfileDescription(name, { description: descriptionValue.value }),
    `Description updated for "${name}"`
  );
}

async function saveModel(): Promise<void> {
  if (!target.value) return;
  if (!providerValue.value.trim() || !modelValue.value.trim()) {
    dialogError.value = "Provider and model are required.";
    return;
  }
  const name = target.value.name;
  await perform(
    async () => props.service.updateProfileModel(name, { provider: providerValue.value.trim(), model: modelValue.value.trim() }),
    `Model settings updated for "${name}"`
  );
}

async function loadSoul(name: string): Promise<void> {
  soulLoading.value = true;
  try {
    const response = await props.service.getProfileSoul(name);
    soulValue.value = response.content;
  } catch (cause) {
    dialogError.value = cause instanceof Error ? cause.message : "Failed to load profile soul.";
  } finally {
    soulLoading.value = false;
  }
}

async function saveSoul(): Promise<void> {
  if (!target.value) return;
  const name = target.value.name;
  await perform(
    async () => props.service.updateProfileSoul(name, { content: soulValue.value }),
    `Soul updated for "${name}"`
  );
}

async function loadSetupCommand(name: string): Promise<void> {
  setupLoading.value = true;
  try {
    const response = await props.service.getProfileSetupCommand(name);
    setupCommand.value = response.command;
  } catch (cause) {
    dialogError.value = cause instanceof Error ? cause.message : "Failed to load setup command.";
  } finally {
    setupLoading.value = false;
  }
}

async function copySetupCommand(): Promise<void> {
  try {
    await navigator.clipboard.writeText(setupCommand.value);
    notice.value = "Setup command copied.";
  } catch {
    dialogError.value = "Clipboard access is unavailable in this browser.";
  }
}

async function autoDescribe(profile: ProfileInfo): Promise<void> {
  busy.value = true;
  notice.value = "";
  error.value = "";
  try {
    const result = await props.service.describeProfileAuto(profile.name, { overwrite: true });
    if (!result.ok) {
      notice.value = `Auto-description failed: ${result.reason ?? "unknown reason"}`;
    } else {
      notice.value = `Profile "${profile.name}" auto-described.`;
      await load();
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Auto-description failed.";
  } finally {
    busy.value = false;
  }
}

async function deleteProfile(): Promise<void> {
  if (!target.value) return;
  const name = target.value.name;
  await perform(async () => props.service.deleteProfile(name), `Profile "${name}" deleted`, () => {
    if (props.activeProfile === name) emit("selectProfile", "default");
  });
}

async function perform(action: () => Promise<unknown>, successMessage: string, after?: () => void): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  dialogError.value = "";
  try {
    await action();
    notice.value = successMessage;
    dialog.value = null;
    target.value = null;
    after?.();
    await load();
  } catch (cause) {
    dialogError.value = cause instanceof Error ? cause.message : "The profile operation failed.";
  } finally {
    busy.value = false;
  }
}

function profileHidden(profile: ProfileInfo): boolean {
  return hiddenProfiles.value.has(profile.name) || profileIsHidden(profile);
}

function startClone(profile: ProfileInfo): void {
  openDialog("clone", profile);
}
</script>

<template>
  <section class="profiles-page">
    <header class="profiles-heading">
      <div>
        <h1>Profiles</h1>
        <p class="muted">Manage Hermes profiles and switch the active data scope.</p>
      </div>
      <div class="profiles-heading-actions">
        <button class="control" type="button" :disabled="loading" @click="load">Refresh</button>
        <button class="control" type="button" @click="toggleShowHidden">{{ showHidden ? "Hide hidden" : "Show hidden" }}</button>
        <button class="primary-button" type="button" @click="openBuilder">Create profile</button>
      </div>
    </header>

    <p v-if="notice" class="profiles-notice" role="status">{{ notice }}</p>
    <p v-if="error" class="profiles-error" role="alert">{{ error }}</p>

    <div class="profiles-search-row">
      <input v-model="search" class="field-input" type="search" placeholder="Search profiles…" aria-label="Search profiles" />
      <span class="muted">{{ filteredProfiles.length }} / {{ profiles.length }}</span>
    </div>

    <div v-if="loading && !profiles.length" class="panel profiles-empty">Loading profiles…</div>
    <div v-else-if="error && !profiles.length" class="panel profiles-empty">
      <p>Profiles could not be loaded.</p>
      <button class="control" type="button" @click="load">Retry</button>
    </div>
    <div v-else-if="!filteredProfiles.length" class="panel profiles-empty">
      <h2>{{ profiles.length ? "No matching profiles" : "No profiles found" }}</h2>
      <p class="muted">{{ profiles.length ? "Try another search or show hidden profiles." : "Create a profile to get started." }}</p>
    </div>
    <div v-else class="profiles-list">
      <article v-for="profile in filteredProfiles" :key="profile.name" class="panel profile-card" :data-active="profile.name === activeProfile">
        <div class="profile-card-main">
          <div class="profile-card-title-row">
            <h2>{{ profileEffectiveTitle(profile) }}</h2>
            <span v-if="profile.name === activeProfile" class="profile-badge" data-kind="active">Active</span>
            <span v-if="profile.is_default" class="profile-badge">Default</span>
            <span v-if="profileHidden(profile)" class="profile-badge">Hidden</span>
            <span v-if="profile.description_auto" class="profile-badge" data-kind="auto">Auto description</span>
          </div>
          <p class="profile-description" :data-placeholder="!profileEffectiveDescription(profile)">
            {{ profileEffectiveDescription(profile) || "No description provided." }}
          </p>
          <div class="profile-meta">
            <span v-if="profile.provider">{{ profile.provider }}</span>
            <span v-if="profile.model">{{ profile.model }}</span>
            <span v-if="profile.skill_count !== null && profile.skill_count !== undefined">{{ profile.skill_count }} skills</span>
            <span v-if="profile.has_env">Environment configured</span>
            <span v-if="profile.gateway_running">Gateway running</span>
          </div>
        </div>
        <div class="profile-card-actions">
          <button class="primary-button" type="button" :disabled="profile.name === activeProfile || !!switchingProfile" @click="selectProfile(profile.name)">
            {{ switchingProfile === profile.name ? "Switching…" : profile.name === activeProfile ? "Active" : "Use profile" }}
          </button>
          <details class="profile-more">
            <summary class="control">More</summary>
            <div class="profile-menu">
              <button type="button" @click="startClone(profile)">Clone</button>
              <button type="button" @click="openDialog('description', profile)">Edit description</button>
              <button type="button" @click="openDialog('model', profile)">Set model</button>
              <button type="button" @click="openDialog('soul', profile)">Edit soul</button>
              <button type="button" @click="autoDescribe(profile)" :disabled="busy">Auto-describe</button>
              <button type="button" @click="openDialog('setup', profile)">Setup command</button>
              <button type="button" @click="toggleHidden(profile.name)">{{ profileHidden(profile) ? "Unhide locally" : "Hide locally" }}</button>
              <button v-if="!profile.is_default" type="button" @click="openDialog('rename', profile)">Rename</button>
              <button v-if="!profile.is_default" type="button" class="profile-danger" @click="openDialog('delete', profile)">Delete</button>
            </div>
          </details>
        </div>
      </article>
    </div>

    <div v-if="builderOpen" class="profile-builder-scrim">
      <ProfileBuilderView :service="service" :model-service="modelService" :skills-service="skillsService" @cancel="builderOpen = false" @created="handleBuilderCreated" />
    </div>

    <div v-if="dialog" class="profile-scrim" role="presentation" @click.self="closeDialog" @keydown.esc="closeDialog" tabindex="-1">
      <section class="profile-dialog" role="dialog" aria-modal="true" :aria-label="dialog">
        <template v-if="dialog === 'create'">
          <h2>Create profile</h2>
          <form class="profile-form" @submit.prevent="saveCreate">
            <label class="field"><span class="field-label">Name</span><input v-model="nameValue" class="field-input" type="text" placeholder="my-agent-profile" required /></label>
            <small v-if="profileNameError" class="profiles-error">{{ profileNameError }}</small>
            <label class="field"><span class="field-label">Description</span><textarea v-model="descriptionValue" class="field-input profile-textarea"></textarea></label>
            <label class="field"><span class="field-label">Provider slug</span><input v-model="providerValue" class="field-input" type="text" /></label>
            <label class="field"><span class="field-label">Model</span><input v-model="modelValue" class="field-input" type="text" /></label>
            <p class="muted">The Android five-step builder (skills, Hub skills and MCP server configuration) is not yet ported; this form sends the supported basic create fields.</p>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy || !!profileNameError">{{ busy ? "Creating…" : "Create" }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'clone'">
          <h2>Clone profile</h2>
          <p class="muted">Clone from “{{ target?.name }}”.</p>
          <form class="profile-form" @submit.prevent="saveClone">
            <label class="field"><span class="field-label">New profile name</span><input v-model="nameValue" class="field-input" type="text" required /></label>
            <small v-if="profileNameError" class="profiles-error">{{ profileNameError }}</small>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy || !!profileNameError">{{ busy ? "Cloning…" : "Clone" }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'rename'">
          <h2>Rename profile</h2>
          <form class="profile-form" @submit.prevent="saveRename">
            <label class="field"><span class="field-label">New name</span><input v-model="nameValue" class="field-input" type="text" required /></label>
            <small v-if="profileNameError" class="profiles-error">{{ profileNameError }}</small>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy || !!profileNameError">{{ busy ? "Renaming…" : "Rename" }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'description'">
          <h2>Edit description</h2>
          <form class="profile-form" @submit.prevent="saveDescription">
            <textarea v-model="descriptionValue" class="field-input profile-textarea" rows="5"></textarea>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy">{{ busy ? "Saving…" : "Save" }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'model'">
          <h2>Set model</h2>
          <form class="profile-form" @submit.prevent="saveModel">
            <label class="field"><span class="field-label">Provider slug</span><input v-model="providerValue" class="field-input" type="text" required /></label>
            <label class="field"><span class="field-label">Model</span><input v-model="modelValue" class="field-input" type="text" required /></label>
            <p class="muted">This uses the exact profile model endpoint. Provider/model picker integration is still pending.</p>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy">{{ busy ? "Saving…" : "Save" }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'soul'">
          <h2>Edit soul — {{ target?.name }}</h2>
          <div v-if="soulLoading" class="profile-loading">Loading profile soul…</div>
          <form v-else class="profile-form" @submit.prevent="saveSoul">
            <textarea v-model="soulValue" class="field-input profile-textarea profile-soul-textarea" rows="14"></textarea>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy">{{ busy ? "Saving…" : "Save soul" }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'setup'">
          <h2>Setup command — {{ target?.name }}</h2>
          <div v-if="setupLoading" class="profile-loading">Loading setup command…</div>
          <template v-else>
            <pre class="profile-command">{{ setupCommand }}</pre>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" @click="closeDialog">Close</button><button class="primary-button" type="button" @click="copySetupCommand">Copy command</button></footer>
          </template>
        </template>

        <template v-else-if="dialog === 'delete'">
          <h2>Delete profile?</h2>
          <p>This permanently deletes profile “{{ target?.name }}”. This cannot be undone.</p>
          <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
          <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button profile-danger" type="button" :disabled="busy" @click="deleteProfile">{{ busy ? "Deleting…" : "Delete profile" }}</button></footer>
        </template>
      </section>
    </div>
  </section>
</template>

<style scoped>
.profile-builder-scrim { position:fixed; inset:0; z-index:1000; display:grid; place-items:center; padding:18px; overflow:auto; background:rgba(0,0,0,.58); backdrop-filter:blur(5px); }.profiles-page { display: grid; gap: 16px; }
.profiles-heading { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
.profiles-heading h1 { margin: 0 0 6px; }
.profiles-heading p { margin: 0; }
.profiles-heading-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.profiles-search-row { display: flex; align-items: center; gap: 12px; }
.profiles-search-row input { flex: 1; min-width: 0; }
.profiles-list { display: grid; gap: 12px; }
.profile-card { display: flex; justify-content: space-between; align-items: flex-start; gap: 18px; }
.profile-card-main { min-width: 0; flex: 1; }
.profile-card[data-active="true"] { border-color: var(--md-sys-color-primary); background: var(--md-sys-color-secondary-container); }
.profile-card-title-row { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; }
.profile-card-title-row h2 { margin: 0; overflow-wrap: anywhere; }
.profile-badge { padding: 3px 8px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-label-small-font-size); }
.profile-badge[data-kind="active"] { background: var(--md-sys-color-primary); color: var(--md-sys-color-on-primary); }
.profile-badge[data-kind="auto"] { border: 1px solid var(--hermes-status-warning); }
.profile-description { margin: 8px 0; color: var(--md-sys-color-on-surface-variant); white-space: pre-wrap; }
.profile-description[data-placeholder="true"] { font-style: italic; opacity: .7; }
.profile-meta { display: flex; flex-wrap: wrap; gap: 8px 14px; color: var(--md-sys-color-on-surface-variant); font-size: var(--md-sys-typescale-body-small-font-size); }
.profile-card-actions { display: flex; align-items: center; gap: 8px; }
.profile-more { position: relative; }
.profile-more summary { list-style: none; cursor: pointer; }
.profile-more summary::-webkit-details-marker { display: none; }
.profile-menu { position: absolute; z-index: 5; inset-inline-end: 0; top: calc(100% + 4px); display: grid; min-width: 190px; padding: 6px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); box-shadow: 0 10px 28px #0003; }
.profile-menu button { border: 0; padding: 9px 10px; background: transparent; color: var(--md-sys-color-on-surface); text-align: start; cursor: pointer; border-radius: 8px; }
.profile-menu button:hover:not(:disabled) { background: var(--md-sys-color-surface-container-highest); }
.profile-menu button:disabled { opacity: .45; }
.profile-danger { color: var(--hermes-status-error); }
.profiles-empty { display: grid; justify-items: center; gap: 10px; padding: 28px; text-align: center; }
.profiles-empty h2, .profiles-empty p { margin: 0; }
.profiles-error { color: var(--hermes-status-error); }
.profiles-notice { color: var(--hermes-status-success); }
.profile-scrim { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; padding: 16px; background: #0008; }
.profile-dialog { width: min(620px, 100%); max-height: min(90vh, 840px); overflow: auto; display: grid; gap: 16px; padding: 22px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface-container); color: var(--md-sys-color-on-surface); box-shadow: 0 18px 48px #0005; }
.profile-dialog h2 { margin: 0; }
.profile-form { display: grid; gap: 12px; }
.profile-form .field { display: grid; gap: 6px; }
.profile-textarea { min-height: 110px; resize: vertical; }
.profile-soul-textarea, .profile-command { font-family: var(--hermes-font-mono); }
.profile-command { padding: 14px; margin: 0; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); white-space: pre-wrap; overflow-wrap: anywhere; }
.profile-loading { padding: 28px; text-align: center; }
.profile-dialog-actions { display: flex; justify-content: flex-end; flex-wrap: wrap; gap: 8px; }
@media (max-width: 700px) {
  .profiles-heading { flex-direction: column; }
  .profile-card { flex-direction: column; }
  .profile-card-actions { width: 100%; justify-content: flex-end; }
}
</style>
