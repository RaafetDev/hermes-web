<script setup lang="ts">
import { computed, defineAsyncComponent, onMounted, ref } from "vue";
import {
  profileEffectiveDescription,
  profileEffectiveTitle,
  profileIsHidden,
  validateProfileName,
  type ProfileInfo
} from "@hermes-web/shared/types";
import { HermesProfileService } from "../../services/profiles/profileService";
import type { HermesModelService } from "../../services/models/modelService";
import type { HermesSkillsService } from "../../services/skills/skillsService";
import type { ShellLocale } from "../../i18n/shellLocale";
import { getProfilesMessage, type ProfilesMessage } from "./profilesLocale";

const ProfileBuilderView = defineAsyncComponent(() => import("./ProfileBuilderView.vue"));

const props = withDefaults(defineProps<{
  service: HermesProfileService;
  activeProfile: string;
  switchingProfile?: string | null;
  modelService?: HermesModelService | null;
  skillsService?: HermesSkillsService | null;
  locale?: ShellLocale;
}>(), { switchingProfile: null, modelService: null, skillsService: null, locale: "en" });
function t(key: ProfilesMessage, values: Record<string, string> = {}): string {
  return Object.entries(values).reduce((message, [name, value]) => message.replaceAll(`{${name}}`, value), getProfilesMessage(props.locale, key));
}
const emit = defineEmits<{ selectProfile: [name: string] }>();

const profiles = ref<ProfileInfo[]>([]);
const loading = ref(true);
const error = ref("");
const notice = ref("");
const search = ref("");
const showHidden = ref(localStorage.getItem("hermes-show-hidden") === "true");
const hiddenProfiles = ref<Set<string>>(new Set(readHiddenProfiles()));
const dialog = ref<"clone" | "rename" | "description" | "model" | "soul" | "delete" | "setup" | null>(null);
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
    error.value = cause instanceof Error ? cause.message : t("failedLoad");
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
  notice.value = t("created", { name });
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

async function saveClone(): Promise<void> {
  const name = nameValue.value.trim();
  if (!target.value) return;
  if (!name) { dialogError.value = t("profileNameRequired"); return; }
  if (validateProfileName(name)) { dialogError.value = validateProfileName(name) ?? ""; return; }
  await perform(
    async () => props.service.createProfile({ name, clone_from: target.value!.name }),
    t("cloned", { from: target.value.name, to: name })
  );
}

async function saveRename(): Promise<void> {
  if (!target.value) return;
  const name = nameValue.value.trim();
  if (!name) { dialogError.value = "Profile name is required"; return; }
  if (validateProfileName(name)) { dialogError.value = validateProfileName(name) ?? ""; return; }
  if (name === target.value.name) { closeDialog(); return; }
  const oldName = target.value.name;
  await perform(async () => props.service.renameProfile(oldName, { new_name: name }), t("renamed", { name }), () => {
    if (props.activeProfile === oldName) emit("selectProfile", name);
  });
}

async function saveDescription(): Promise<void> {
  if (!target.value) return;
  const name = target.value.name;
  await perform(
    async () => props.service.updateProfileDescription(name, { description: descriptionValue.value }),
    t("descriptionUpdated", { name })
  );
}

async function saveModel(): Promise<void> {
  if (!target.value) return;
  if (!providerValue.value.trim() || !modelValue.value.trim()) {
    dialogError.value = t("providerModelRequired");
    return;
  }
  const name = target.value.name;
  await perform(
    async () => props.service.updateProfileModel(name, { provider: providerValue.value.trim(), model: modelValue.value.trim() }),
    t("modelUpdated", { name })
  );
}

async function loadSoul(name: string): Promise<void> {
  soulLoading.value = true;
  try {
    const response = await props.service.getProfileSoul(name);
    soulValue.value = response.content;
  } catch (cause) {
    dialogError.value = cause instanceof Error ? cause.message : t("failedSoul");
  } finally {
    soulLoading.value = false;
  }
}

async function saveSoul(): Promise<void> {
  if (!target.value) return;
  const name = target.value.name;
  await perform(
    async () => props.service.updateProfileSoul(name, { content: soulValue.value }),
    t("soulUpdated", { name })
  );
}

async function loadSetupCommand(name: string): Promise<void> {
  setupLoading.value = true;
  try {
    const response = await props.service.getProfileSetupCommand(name);
    setupCommand.value = response.command;
  } catch (cause) {
    dialogError.value = cause instanceof Error ? cause.message : t("failedSetup");
  } finally {
    setupLoading.value = false;
  }
}

async function copySetupCommand(): Promise<void> {
  try {
    await navigator.clipboard.writeText(setupCommand.value);
    notice.value = t("setupCopied");
  } catch {
    dialogError.value = t("clipboardUnavailable");
  }
}

async function autoDescribe(profile: ProfileInfo): Promise<void> {
  busy.value = true;
  notice.value = "";
  error.value = "";
  try {
    const result = await props.service.describeProfileAuto(profile.name, { overwrite: true });
    if (!result.ok) {
      notice.value = t("autoDescriptionFailed", { reason: result.reason ?? "unknown reason" });
    } else {
      notice.value = t("autoDescribed", { name: profile.name });
      await load();
    }
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t("autoDescriptionFailed", { reason: "unknown reason" });
  } finally {
    busy.value = false;
  }
}

async function deleteProfile(): Promise<void> {
  if (!target.value) return;
  const name = target.value.name;
  await perform(async () => props.service.deleteProfile(name), t("deleted", { name }), () => {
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
    dialogError.value = cause instanceof Error ? cause.message : t("operationFailed");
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
        <h1>{{ t("title") }}</h1>
        <p class="muted">{{ t("subtitle") }}</p>
      </div>
      <div class="profiles-heading-actions">
        <button class="control" type="button" :disabled="loading" @click="load">{{ t("refresh") }}</button>
        <button class="control" type="button" @click="toggleShowHidden">{{ showHidden ? t("hideHidden") : t("showHidden") }}</button>
        <button class="primary-button" type="button" @click="openBuilder">{{ t("createProfile") }}</button>
      </div>
    </header>

    <p v-if="notice" class="profiles-notice" role="status">{{ notice }}</p>
    <p v-if="error" class="profiles-error" role="alert">{{ error }}</p>

    <div class="profiles-search-row">
      <input v-model="search" class="field-input" type="search"  :placeholder="t('search')" :aria-label="t('search')"  />
      <span class="muted">{{ filteredProfiles.length }} / {{ profiles.length }}</span>
    </div>

    <div v-if="loading && !profiles.length" class="panel profiles-empty">{{ t("loading") }}</div>
    <div v-else-if="error && !profiles.length" class="panel profiles-empty">
      <p>{{ t("loadFailed") }}</p>
      <button class="control" type="button" @click="load">{{ t("retry") }}</button>
    </div>
    <div v-else-if="!filteredProfiles.length" class="panel profiles-empty">
      <h2>{{ profiles.length ? t("noMatching") : t("noProfiles") }}</h2>
      <p class="muted">{{ profiles.length ? t("trySearch") : t("getStarted") }}</p>
    </div>
    <div v-else class="profiles-list">
      <article v-for="profile in filteredProfiles" :key="profile.name" class="panel profile-card" :data-active="profile.name === activeProfile">
        <div class="profile-card-main">
          <div class="profile-card-title-row">
            <h2>{{ profileEffectiveTitle(profile) }}</h2>
            <span v-if="profile.name === activeProfile" class="profile-badge" data-kind="active">{{ t("active") }}</span>
            <span v-if="profile.is_default" class="profile-badge">{{ t("default") }}</span>
            <span v-if="profileHidden(profile)" class="profile-badge">{{ t("hidden") }}</span>
            <span v-if="profile.description_auto" class="profile-badge" data-kind="auto">{{ t("autoDescription") }}</span>
          </div>
          <p class="profile-description" :data-placeholder="!profileEffectiveDescription(profile)">
            {{ profileEffectiveDescription(profile) || t("noDescription") }}
          </p>
          <div class="profile-meta">
            <span v-if="profile.provider">{{ profile.provider }}</span>
            <span v-if="profile.model">{{ profile.model }}</span>
            <span v-if="profile.skill_count !== null && profile.skill_count !== undefined">{{ profile.skill_count }} {{ t("skills") }}</span>
            <span v-if="profile.has_env">{{ t("environmentConfigured") }}</span>
            <span v-if="profile.gateway_running">{{ t("gatewayRunning") }}</span>
          </div>
        </div>
        <div class="profile-card-actions">
          <button class="primary-button" type="button" :disabled="profile.name === activeProfile || !!switchingProfile" @click="selectProfile(profile.name)">
            {{ switchingProfile === profile.name ? t("switching") : profile.name === activeProfile ? t("active") : t("useProfile") }}
          </button>
          <details class="profile-more">
            <summary class="control">{{ t("more") }}</summary>
            <div class="profile-menu">
              <button type="button" @click="startClone(profile)">{{ t("clone") }}</button>
              <button type="button" @click="openDialog('description', profile)">{{ t("editDescription") }}</button>
              <button type="button" @click="openDialog('model', profile)">{{ t("setModel") }}</button>
              <button type="button" @click="openDialog('soul', profile)">{{ t("editSoul") }}</button>
              <button type="button" @click="autoDescribe(profile)" :disabled="busy">{{ t("autoDescribe") }}</button>
              <button type="button" @click="openDialog('setup', profile)">{{ t("setupCommand") }}</button>
              <button type="button" @click="toggleHidden(profile.name)">{{ profileHidden(profile) ? t("unhideLocally") : t("hideLocally") }}</button>
              <button v-if="!profile.is_default" type="button" @click="openDialog('rename', profile)">{{ t("rename") }}</button>
              <button v-if="!profile.is_default" type="button" class="profile-danger" @click="openDialog('delete', profile)">{{ t("delete") }}</button>
            </div>
          </details>
        </div>
      </article>
    </div>

    <div v-if="builderOpen" class="profile-builder-scrim">
      <ProfileBuilderView :service="service" :model-service="modelService" :skills-service="skillsService" :locale="locale" @cancel="builderOpen = false" @created="handleBuilderCreated" />
    </div>

    <div v-if="dialog" class="profile-scrim" role="presentation" @click.self="closeDialog" @keydown.esc="closeDialog" tabindex="-1">
      <section class="profile-dialog" role="dialog" aria-modal="true" :aria-label="dialog">
        <template v-if="dialog === 'clone'">
          <h2>{{ t("clone") }}</h2>
          <p class="muted">{{ t("cloneFrom", { name: target?.name ?? "" }) }}</p>
          <form class="profile-form" @submit.prevent="saveClone">
            <label class="field"><span class="field-label">{{ t("newProfileName") }}</span><input v-model="nameValue" class="field-input" type="text" required /></label>
            <small v-if="profileNameError" class="profiles-error">{{ profileNameError }}</small>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">{{ t("cancel") }}</button><button class="primary-button" type="submit" :disabled="busy || !!profileNameError">{{ busy ? t("cloning") : t("clone") }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'rename'">
          <h2>{{ t("rename") }}</h2>
          <form class="profile-form" @submit.prevent="saveRename">
            <label class="field"><span class="field-label">{{ t("newName") }}</span><input v-model="nameValue" class="field-input" type="text" required /></label>
            <small v-if="profileNameError" class="profiles-error">{{ profileNameError }}</small>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy || !!profileNameError">{{ busy ? t("renaming") : t("rename") }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'description'">
          <h2>{{ t("editDescription") }}</h2>
          <form class="profile-form" @submit.prevent="saveDescription">
            <textarea v-model="descriptionValue" class="field-input profile-textarea" rows="5"></textarea>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy">{{ busy ? t("saving") : t("save") }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'model'">
          <h2>{{ t("setModel") }}</h2>
          <form class="profile-form" @submit.prevent="saveModel">
            <label class="field"><span class="field-label">{{ t("providerSlug") }}</span><input v-model="providerValue" class="field-input" type="text" required /></label>
            <label class="field"><span class="field-label">{{ t("model") }}</span><input v-model="modelValue" class="field-input" type="text" required /></label>
            <p class="muted">{{ t("modelEndpointNote") }}</p>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy">{{ busy ? "Saving…" : "Save" }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'soul'">
          <h2>{{ t("editSoul") }} — {{ target?.name }}</h2>
          <div v-if="soulLoading" class="profile-loading">{{ t("loadingSoul") }}</div>
          <form v-else class="profile-form" @submit.prevent="saveSoul">
            <textarea v-model="soulValue" class="field-input profile-textarea profile-soul-textarea" rows="14"></textarea>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button" type="submit" :disabled="busy">{{ busy ? t("saving") : t("saveSoul") }}</button></footer>
          </form>
        </template>

        <template v-else-if="dialog === 'setup'">
          <h2>{{ t("setupCommand") }} — {{ target?.name }}</h2>
          <div v-if="setupLoading" class="profile-loading">{{ t("loadingSetup") }}</div>
          <template v-else>
            <pre class="profile-command">{{ setupCommand }}</pre>
            <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
            <footer class="profile-dialog-actions"><button class="control" type="button" @click="closeDialog">{{ t("close") }}</button><button class="primary-button" type="button" @click="copySetupCommand">{{ t("copyCommand") }}</button></footer>
          </template>
        </template>

        <template v-else-if="dialog === 'delete'">
          <h2>{{ t("deleteQuestion") }}</h2>
          <p>{{ t("deleteWarning", { name: target?.name ?? "" }) }}</p>
          <p v-if="dialogError" class="profiles-error" role="alert">{{ dialogError }}</p>
          <footer class="profile-dialog-actions"><button class="control" type="button" :disabled="busy" @click="closeDialog">Cancel</button><button class="primary-button profile-danger" type="button" :disabled="busy" @click="deleteProfile">{{ busy ? t("deleting") : t("deleteProfile") }}</button></footer>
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
