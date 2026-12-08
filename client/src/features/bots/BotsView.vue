<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type { CreateProfileRequest, ProfileBotMeta, ProfileInfo } from "@hermes-web/shared/types";
import { profileBotMeta, profileEffectiveDescription, profileEffectiveTitle, profileIsHidden, validateProfileName } from "@hermes-web/shared/types";
import type { HermesProfileService } from "../../services/profiles/profileService";
import type { HermesBotRosterService } from "../../services/bots/botRosterService";
import { buildBotGroups } from "./groupRoster";

const props = defineProps<{
  service: HermesProfileService;
  gateway: HermesBotRosterService;
  activeProfile: string;
  switchingProfile?: string | null;
}>();
const emit = defineEmits<{ selectProfile: [name: string] }>();
const profiles = ref<ProfileInfo[]>([]);
const loading = ref(true);
const busy = ref(false);
const error = ref("");
const notice = ref("");
const search = ref("");
const tab = ref<"bots" | "groups">("bots");
const showHidden = ref(localStorage.getItem("hermes-show-hidden") === "true");
const hiddenProfiles = ref<Set<string>>(new Set(readHiddenProfiles()));
const editorMode = ref<"create" | "edit" | null>(null);
const groupDialogOpen = ref(false);
const groupNameValue = ref("");
const selectedBotNames = ref<Set<string>>(new Set());
const target = ref<ProfileInfo | null>(null);
const nameValue = ref("");
const titleValue = ref("");
const descriptionValue = ref("");
const shapeValue = ref("circle");
const colorValue = ref("#4F46E5");
const dialogError = ref("");
const profileNameError = computed(() => nameValue.value.trim() ? validateProfileName(nameValue.value.trim()) : null);
const shapes = ["circle", "square", "rounded", "hexagon"];
const colors = ["#4F46E5", "#2563EB", "#0D9488", "#16A34A", "#D97706", "#EA580C", "#DC2626", "#DB2777", "#9333EA", "#4B5563"];

function readHiddenProfiles(): string[] {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem("hermes-hidden-profiles") ?? "[]");
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch { return []; }
}
function persistHiddenProfiles(): void {
  localStorage.setItem("hermes-hidden-profiles", JSON.stringify([...hiddenProfiles.value]));
}
function isHidden(profile: ProfileInfo): boolean {
  return hiddenProfiles.value.has(profile.name) || profileIsHidden(profile);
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
function groupsFor(profile: ProfileInfo): string[] {
  const meta = profileBotMeta(profile);
  return [...(meta?.groups ?? []), ...(meta?.group ? [meta.group] : [])]
    .map(value => value.trim()).filter(Boolean)
    .filter((value, index, values) => values.findIndex(other => other.toLowerCase() === value.toLowerCase()) === index);
}
function lastActive(profile: ProfileInfo): number {
  return profile.worker_session?.last_active ?? profile.canonical_session?.last_active ?? profile.last_session?.last_active ?? 0;
}
function activeNow(profile: ProfileInfo): boolean {
  return profile.name === props.activeProfile || !!profile.worker_session || lastActive(profile) > Date.now() / 1000 - 90;
}
const visibleBots = computed(() => {
  const query = search.value.trim().toLowerCase();
  return profiles.value.filter(profile => {
    if (!showHidden.value && isHidden(profile)) return false;
    return !query || [profile.name, profileEffectiveTitle(profile), profileEffectiveDescription(profile), ...groupsFor(profile)]
      .some(value => value.toLowerCase().includes(query));
  }).sort((a, b) => Number(activeNow(b)) - Number(activeNow(a)) || lastActive(b) - lastActive(a) || a.name.localeCompare(b.name));
});
const groups = computed(() => buildBotGroups(profiles.value));
const visibleGroups = computed(() => {
  const query = search.value.trim().toLowerCase();
  return groups.value.filter(group => !query || group.name.toLowerCase().includes(query) ||
    group.members.some(profile => profile.name.toLowerCase().includes(query) || profileEffectiveTitle(profile).toLowerCase().includes(query)));
});

async function load(): Promise<void> {
  loading.value = true;
  error.value = "";
  try {
    const result = await props.service.getProfiles();
    profiles.value = result.profiles ?? [];
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not load bots.";
  } finally { loading.value = false; }
}
function openCreate(): void {
  editorMode.value = "create";
  target.value = null;
  nameValue.value = "";
  titleValue.value = "";
  descriptionValue.value = "";
  shapeValue.value = "circle";
  colorValue.value = colors[0]!;
  dialogError.value = "";
}
function openEdit(profile: ProfileInfo): void {
  const meta = profileBotMeta(profile);
  editorMode.value = "edit";
  target.value = profile;
  nameValue.value = profile.name;
  titleValue.value = meta?.title ?? profileEffectiveTitle(profile);
  descriptionValue.value = meta?.description ?? profileEffectiveDescription(profile);
  shapeValue.value = meta?.avatar?.shape ?? "circle";
  colorValue.value = meta?.avatar?.color ?? colors[0]!;
  dialogError.value = "";
}
function closeEditor(): void {
  if (busy.value) return;
  editorMode.value = null;
  target.value = null;
  dialogError.value = "";
}
function composeSoul(name: string, title: string, description: string): string {
  const displayName = title.trim() || name;
  const lines = ["# " + displayName, ""];
  if (title.trim()) lines.push("**Role:** " + title.trim());
  if (description.trim()) lines.push("**Mission:** " + description.trim());
  lines.push("", "You are " + displayName + ", a persistent named agent (profile `" + name + "`) on this machine.",
    "You keep your own memory, skills, and conversation history across sessions.");
  return lines.join("\n");
}
async function saveBot(): Promise<void> {
  if (busy.value || !editorMode.value) return;
  const creating = editorMode.value === "create";
  const name = creating ? nameValue.value.trim() : target.value?.name;
  if (!name) { dialogError.value = "Bot name is required."; return; }
  if (creating && validateProfileName(name)) {
    dialogError.value = validateProfileName(name) ?? "Invalid profile name";
    return;
  }
  busy.value = true;
  dialogError.value = "";
  error.value = "";
  try {
    if (creating) {
      const body: CreateProfileRequest = {
        name,
        description: descriptionValue.value.trim() || null,
        clone_from_default: false
      };
      await props.service.createProfile(body);
    }
    const meta: ProfileBotMeta = {
      title: titleValue.value.trim() || null,
      description: descriptionValue.value.trim() || null,
      avatar: { shape: shapeValue.value, color: colorValue.value }
    };
    await props.gateway.configureBot(name, meta, creating ? composeSoul(name, titleValue.value, descriptionValue.value) : undefined);
    notice.value = creating ? 'Bot "' + name + '" created.' : 'Bot "' + name + '" updated.';
    editorMode.value = null;
    target.value = null;
    await load();
  } catch (cause) {
    dialogError.value = cause instanceof Error ? cause.message : (creating ? "Bot creation failed." : "Bot update failed.");
    if (creating) await load();
  } finally { busy.value = false; }
}
async function deleteBot(profile: ProfileInfo): Promise<void> {
  if (profile.is_default || busy.value) return;
  if (!window.confirm('Delete bot "' + profileEffectiveTitle(profile) + '"? This permanently deletes its profile.')) return;
  busy.value = true;
  error.value = "";
  try {
    await props.service.deleteProfile(profile.name);
    if (props.activeProfile === profile.name) emit("selectProfile", "default");
    notice.value = 'Bot "' + profile.name + '" deleted.';
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Bot deletion failed.";
  } finally { busy.value = false; }
}

function openGroupCreate(): void {
  groupNameValue.value = "";
  selectedBotNames.value = new Set();
  groupDialogOpen.value = true;
}
function toggleGroupMember(name: string): void {
  const next = new Set(selectedBotNames.value);
  if (next.has(name)) next.delete(name); else next.add(name);
  selectedBotNames.value = next;
}
async function saveGroup(): Promise<void> {
  if (busy.value) return;
  busy.value = true;
  error.value = "";
  try {
    const result = await props.gateway.createGroup(profiles.value, groupNameValue.value, [...selectedBotNames.value]);
    groupDialogOpen.value = false;
    notice.value = result.warnings.length ? "Group saved with some warnings." : "Group " + groupNameValue.value.trim() + " created.";
    if (result.warnings.length) error.value = result.warnings.join("; ");
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Group creation failed.";
  } finally { busy.value = false; }
}
async function disbandGroup(group: { name: string }): Promise<void> {
  if (busy.value || !window.confirm("Disband group \"" + group.name + "\"? This removes its membership metadata and sync snapshot.")) return;
  busy.value = true;
  error.value = "";
  try {
    const result = await props.gateway.disbandGroup(profiles.value, group.name);
    notice.value = result.warnings.length ? "Group disbanded with some warnings." : "Group " + group.name + " disbanded.";
    if (result.warnings.length) error.value = result.warnings.join("; ");
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Group disband failed.";
  } finally { busy.value = false; }
}

function selectBot(profile: ProfileInfo): void {
  if (profile.name !== props.activeProfile && !props.switchingProfile) emit("selectProfile", profile.name);
}
function avatarStyle(profile: ProfileInfo): Record<string, string> {
  const color = profileBotMeta(profile)?.avatar?.color;
  return { backgroundColor: color && /^#[0-9a-f]{6}$/i.test(color) ? color : "#4F46E5" };
}
function avatarShape(profile: ProfileInfo): string {
  const shape = profileBotMeta(profile)?.avatar?.shape;
  return shapes.includes(shape ?? "") ? shape! : "circle";
}

onMounted(() => void load());
</script>

<template>
  <section class="bots-page">
    <header class="bots-heading">
      <div><h1>Bots</h1><p class="muted">Manage named Hermes agents, their identity and roster groups.</p></div>
      <div class="bots-actions">
        <button class="control" type="button" :disabled="loading" @click="load">Refresh</button>
        <button class="control" type="button" @click="toggleShowHidden">{{ showHidden ? "Hide hidden" : "Show hidden" }}</button>
        <button class="primary-button" type="button" @click="openCreate">Create bot</button>
      </div>
    </header>
    <p v-if="notice" class="notice" role="status">{{ notice }}</p>
    <p v-if="error" class="error" role="alert">{{ error }}</p>
    <div class="bots-toolbar">
      <div class="bot-tabs">
        <button type="button" :class="{ selected: tab === 'bots' }" @click="tab = 'bots'">Bots ({{ visibleBots.length }})</button>
        <button type="button" :class="{ selected: tab === 'groups' }" @click="tab = 'groups'">Groups ({{ groups.length }})</button>
      </div>
      <input v-model="search" class="field-input" type="search" placeholder="Search bots and groups…" aria-label="Search bots and groups" />
    </div>
    <div v-if="loading && !profiles.length" class="panel bots-empty">Loading bots…</div>
    <div v-else-if="tab === 'bots'" class="bot-grid">
      <article v-for="profile in visibleBots" :key="profile.name" class="panel bot-card" :data-active="profile.name === activeProfile">
        <div class="bot-card-top">
          <div class="bot-avatar" :class="'shape-' + avatarShape(profile)" :style="avatarStyle(profile)">{{ profileEffectiveTitle(profile).slice(0, 1).toUpperCase() }}</div>
          <div class="bot-title"><h2>{{ profileEffectiveTitle(profile) }}</h2><span class="muted">{{ profile.name }}</span></div>
          <span v-if="activeNow(profile)" class="bot-presence">Active</span>
        </div>
        <p class="muted bot-description">{{ profileEffectiveDescription(profile) || "No description provided." }}</p>
        <div class="bot-meta">
          <span v-if="profile.provider">{{ profile.provider }}</span><span v-if="profile.model">{{ profile.model }}</span>
          <span v-for="group in groupsFor(profile)" :key="group" class="group-chip">{{ group }}</span>
          <span v-if="isHidden(profile)" class="group-chip">Hidden</span>
        </div>
        <div class="bot-card-actions">
          <button class="primary-button" type="button" :disabled="profile.name === activeProfile || !!switchingProfile" @click="selectBot(profile)">
            {{ switchingProfile === profile.name ? "Switching…" : profile.name === activeProfile ? "Active bot" : "Use bot" }}
          </button>
          <button class="control" type="button" :disabled="busy" @click="openEdit(profile)">Edit identity</button>
          <button class="control" type="button" :disabled="busy" @click="toggleHidden(profile.name)">{{ hiddenProfiles.has(profile.name) ? "Unhide" : "Hide locally" }}</button>
          <button v-if="!profile.is_default" class="danger" type="button" :disabled="busy" @click="deleteBot(profile)">Delete</button>
        </div>
      </article>
      <div v-if="!visibleBots.length" class="panel bots-empty">No bots match this search or visibility filter.</div>
    </div>
    <div v-else class="groups-content">
      <div class="group-tools"><button class="primary-button" type="button" @click="openGroupCreate">Create group</button></div>
      <div class="group-grid">
        <article v-for="group in visibleGroups" :key="group.name" class="panel group-card">
          <div class="group-card-heading"><div><h2>{{ group.name }}</h2><p class="muted">{{ group.members.length }} member(s)</p></div><button class="danger" type="button" :disabled="busy" @click="disbandGroup(group)">Disband</button></div>
          <div class="group-members"><span v-for="member in group.members" :key="member.name" class="group-chip">{{ profileEffectiveTitle(member) }}</span></div>
          <span class="muted" v-if="group.lastActivity">Last activity: {{ new Date(group.lastActivity).toLocaleString() }}</span>
        </article>
        <div v-if="!visibleGroups.length" class="panel bots-empty">No bot groups found. Create a group and select its bot members.</div>
      </div>
    </div>
    <p class="muted">Group metadata and cross-device snapshots are managed here. Legacy group chat messaging and hosted-room mutation controls remain separate pending work.</p>

    <div v-if="groupDialogOpen" class="bots-scrim" role="presentation" @click.self="groupDialogOpen = false">
      <section class="panel bots-dialog" role="dialog" aria-modal="true" aria-label="Create bot group">
        <h2>Create bot group</h2>
        <label class="field"><span class="field-label">Group name</span><input v-model="groupNameValue" class="field-input" placeholder="research-team" /></label>
        <strong>Select bots</strong>
        <label v-for="profile in profiles" :key="profile.name" class="group-select-row">
          <input type="checkbox" :checked="selectedBotNames.has(profile.name)" @change="toggleGroupMember(profile.name)" />
          <span>{{ profileEffectiveTitle(profile) }}</span><span class="muted">{{ profile.name }}</span>
        </label>
        <p v-if="!profiles.length" class="muted">No profiles are available to add.</p>
        <footer class="bots-dialog-actions">
          <button class="control" type="button" :disabled="busy" @click="groupDialogOpen = false">Cancel</button>
          <button class="primary-button" type="button" :disabled="busy || !groupNameValue.trim() || selectedBotNames.size === 0" @click="saveGroup">{{ busy ? "Creating…" : "Create group" }}</button>
        </footer>
      </section>
    </div>
    <div v-if="editorMode" class="bots-scrim" role="presentation" @click.self="closeEditor">
      <section class="panel bots-dialog" role="dialog" aria-modal="true" :aria-label="editorMode === 'create' ? 'Create bot' : 'Edit bot identity'">
        <h2>{{ editorMode === "create" ? "Create bot" : "Edit bot identity" }}</h2>
        <label v-if="editorMode === 'create'" class="field"><span class="field-label">Profile name</span><input v-model="nameValue" class="field-input" placeholder="researcher" required /></label>
        <small v-if="editorMode === 'create' && profileNameError" class="error">{{ profileNameError }}</small>
        <label class="field"><span class="field-label">Display title</span><input v-model="titleValue" class="field-input" placeholder="Researcher" /></label>
        <label class="field"><span class="field-label">Description</span><textarea v-model="descriptionValue" class="field-input" rows="3"></textarea></label>
        <div><strong>Avatar shape</strong><div class="shape-options"><button v-for="shape in shapes" :key="shape" type="button" :class="{ selected: shapeValue === shape }" @click="shapeValue = shape">{{ shape }}</button></div></div>
        <div><strong>Avatar color</strong><div class="color-options"><button v-for="color in colors" :key="color" type="button" :style="{ backgroundColor: color }" :class="{ selected: colorValue === color }" :aria-label="color" @click="colorValue = color"></button></div></div>
        <p v-if="dialogError" class="error" role="alert">{{ dialogError }}</p>
        <footer class="bots-dialog-actions">
          <button class="control" type="button" :disabled="busy" @click="closeEditor">Cancel</button>
          <button class="primary-button" type="button" :disabled="busy || (editorMode === 'create' && (!nameValue.trim() || !!profileNameError))" @click="saveBot">{{ busy ? "Saving…" : editorMode === "create" ? "Create bot" : "Save identity" }}</button>
        </footer>
      </section>
    </div>
  </section>
</template>

<style scoped>
.bots-page{display:grid;gap:14px;max-width:1200px;margin:auto}.bots-heading,.bots-actions,.bots-toolbar,.bot-tabs,.bot-card-top,.bot-card-actions,.bots-dialog-actions{display:flex;align-items:center;justify-content:space-between;gap:10px}.bots-heading h1{margin:0}.bots-actions{flex-wrap:wrap}.bots-toolbar{flex-wrap:wrap}.bots-toolbar .field-input{flex:1;min-width:180px}.bot-tabs{justify-content:flex-start}.bot-tabs button,.shape-options button{border:1px solid var(--md-sys-color-outline-variant);background:var(--md-sys-color-surface-container);color:var(--md-sys-color-on-surface);padding:8px 12px;border-radius:999px}.bot-tabs button.selected,.shape-options button.selected{background:var(--md-sys-color-secondary-container);border-color:var(--md-sys-color-primary)}.bot-grid,.group-grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(280px,1fr));gap:12px}.bot-card,.group-card{padding:16px;display:grid;gap:12px}.bot-card-top{justify-content:flex-start}.bot-avatar{width:48px;height:48px;display:grid;place-items:center;color:white;font-weight:700;font-size:20px;flex:none}.shape-circle{border-radius:50%}.shape-square{border-radius:0}.shape-rounded{border-radius:14px}.shape-hexagon{clip-path:polygon(25% 0,75% 0,100% 50%,75% 100%,25% 100%,0 50%)}.bot-title{min-width:0;display:grid}.bot-title h2,.group-card h2{margin:0}.bot-title span{overflow-wrap:anywhere}.bot-presence{margin-left:auto;font-size:12px;padding:4px 8px;border-radius:999px;background:var(--md-sys-color-tertiary-container)}.muted{color:var(--md-sys-color-on-surface-variant)}.bot-description{min-height:2.5em}.bot-meta,.group-members{display:flex;flex-wrap:wrap;gap:6px}.group-tools{display:flex;justify-content:flex-end;margin-bottom:10px}.group-card-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}.group-select-row{display:flex;align-items:center;gap:10px;padding:8px 0;border-bottom:1px solid var(--md-sys-color-outline-variant)}.group-select-row span:nth-child(2){flex:1}.bot-meta>span,.group-chip{font-size:12px;padding:4px 8px;border-radius:999px;background:var(--md-sys-color-surface-container-high)}.bot-card-actions{justify-content:flex-start;flex-wrap:wrap}.control,.danger{border:1px solid var(--md-sys-color-outline-variant);border-radius:999px;background:var(--md-sys-color-surface-container);color:var(--md-sys-color-on-surface);padding:8px 12px}.danger,.error{color:var(--md-sys-color-error)}.notice{color:var(--md-sys-color-primary)}.bots-empty{text-align:center;padding:28px}.bots-scrim{position:fixed;inset:0;z-index:1000;background:#0008;display:grid;place-items:center;padding:16px}.bots-dialog{width:min(560px,100%);max-height:90vh;overflow:auto;padding:20px;display:grid;gap:14px}.bots-dialog h2{margin:0}.field{display:grid;gap:6px}.shape-options,.color-options{display:flex;gap:8px;flex-wrap:wrap;margin-top:8px}.color-options button{width:28px;height:28px;border-radius:50%;border:2px solid transparent}.color-options button.selected{outline:2px solid var(--md-sys-color-primary);outline-offset:2px}.bots-dialog-actions{justify-content:flex-end}@media(max-width:650px){.bots-heading,.bot-card-top{align-items:flex-start;flex-direction:column}.bot-presence{margin-left:0}}
</style>
