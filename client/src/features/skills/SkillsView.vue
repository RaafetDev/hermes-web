<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { HermesSkillsService } from "../../services/skills/skillsService";
import type { Skill, HubSkill, SkillHubSource, SkillScanResponse } from "@hermes-web/shared/types";

const props = defineProps<{ service: HermesSkillsService }>();
type ViewMode = "installed" | "hub";
type StatusFilter = "all" | "enabled" | "disabled";
const statusFilters = [{ value: "all", label: "All" }, { value: "enabled", label: "Enabled" }, { value: "disabled", label: "Disabled" }] as const;
const viewMode = ref<ViewMode>("installed");
const skills = ref<Skill[]>([]);
const loading = ref(false);
const error = ref("");
const notice = ref("");
const installedQuery = ref("");
const selectedStatus = ref<StatusFilter>("all");
const selectedCategory = ref<string | null>(null);
const sourceFilter = ref<string | null>(null);
const toggleBusy = ref<Set<string>>(new Set());
const lockingSkillName = ref<string | null>(null);
const selectedSkillName = ref<string | null>(null);
const selectedSkill = computed(() => selectedSkillName.value ? skills.value.find(skill => skill.name === selectedSkillName.value) ?? null : null);
const isInstalling = ref(false);
const installingSkillName = ref<string | null>(null);
const isUninstalling = ref(false);
const uninstallingSkillName = ref<string | null>(null);
const isUpdatingHub = ref(false);
const hubQuery = ref("");
const hubResults = ref<HubSkill[]>([]);
const hubSearchError = ref("");
const isHubSearching = ref(false);
const hubSources = ref<SkillHubSource[]>([]);
const hubFeatured = ref<HubSkill[]>([]);
const hubIndexAvailable = ref<boolean | null>(null);
const hubSearchCounts = ref<Record<string, number> | null>(null);
const hubTimedOut = ref<string[]>([]);
const hubSourcesError = ref("");
const isHubSourcesLoading = ref(false);
const selectedHubSkill = ref<HubSkill | null>(null);
const previewIdentifier = ref<string | null>(null);
const previewContent = ref<string | null>(null);
const previewError = ref("");
const isPreviewLoading = ref(false);
const scanIdentifier = ref<string | null>(null);
const scanResult = ref<SkillScanResponse | null>(null);
const scanError = ref("");
const isScanning = ref(false);
const editingSkillName = ref<string | null>(null);
const originalSkillContent = ref("");
const skillContent = ref("");
const isLoadingContent = ref(false);
const isSavingContent = ref(false);
const showDiscardConfirm = ref(false);
let skillsGeneration = 0;
let hubSearchGeneration = 0;
let previewGeneration = 0;
let scanGeneration = 0;
let editorGeneration = 0;
let sourceGeneration = 0;

const categories = computed(() => [...new Set(skills.value.map(skill => skill.category).filter((x): x is string => Boolean(x)))].sort());
const sources = computed(() => [...new Set(skills.value.map(skill => skill.source).filter((x): x is string => Boolean(x)))].sort());
const filteredSkills = computed(() => {
  const query = installedQuery.value.trim().toLowerCase();
  return skills.value.filter(skill => {
    const matchesQuery = !query || skill.name.toLowerCase().includes(query) || (skill.description ?? "").toLowerCase().includes(query);
    const matchesStatus = selectedStatus.value === "all" || (selectedStatus.value === "enabled" ? skill.enabled : !skill.enabled);
    const matchesCategory = !selectedCategory.value || selectedCategory.value === "All" || skill.category === selectedCategory.value;
    const matchesSource = !sourceFilter.value || skill.source === sourceFilter.value;
    return matchesQuery && matchesStatus && matchesCategory && matchesSource;
  });
});
const activeHubSearch = computed(() => hubQuery.value.trim().length > 0);
const hasEditorChanges = computed(() => originalSkillContent.value !== skillContent.value);
const previewText = computed(() => previewIdentifier.value === selectedHubSkill.value?.identifier ? previewContent.value : selectedHubSkill.value?.description ?? null);
const verdictClass = computed(() => scanResult.value?.verdict === "safe" ? "is-success" : scanResult.value?.verdict === "dangerous" ? "is-error" : "is-warning");
const policyClass = computed(() => scanResult.value?.policy === "allow" ? "is-success" : scanResult.value?.policy === "block" ? "is-error" : scanResult.value?.policy === "ask" ? "is-warning" : "");

function setViewMode(mode: ViewMode): void {
  viewMode.value = mode;
  if (mode === "installed" && !skills.value.length) void loadSkills();
  if (mode === "hub" && !hubSources.value.length) void loadHubSources();
}
function showNotice(message: string): void { notice.value = message; }
function clearNotice(): void { notice.value = ""; }
function sourceClass(source: string | null): string { return source === "hub" ? "is-info" : "is-neutral"; }
function sourceLabel(source: string | null): string { return source === "optional" ? "opt" : source || "unknown"; }
function onLockChange(event: Event): void { toggleSkillLock((event.target as HTMLInputElement).checked); }
function updateCachedSkill(updated: Skill): void {
  skills.value = skills.value.map(skill => skill.name === updated.name ? updated : skill);
  props.service.cacheSkills(skills.value);
}
async function loadSkills(forceRefresh = false): Promise<void> {
  const generation = ++skillsGeneration;
  const cached = forceRefresh ? null : props.service.getCachedSkills();
  if (forceRefresh) props.service.clearSkillsCache();
  if (cached) {
    skills.value = cached;
    loading.value = false;
    error.value = "";
  } else {
    loading.value = true;
    error.value = "";
  }
  try {
    const result = await props.service.fetchSkills();
    if (generation !== skillsGeneration) return;
    skills.value = result;
    error.value = "";
  } catch (cause) {
    if (generation !== skillsGeneration) return;
    if (!cached || forceRefresh) error.value = cause instanceof Error ? cause.message : "Failed to load skills.";
  } finally {
    if (generation === skillsGeneration) loading.value = false;
  }
}
async function toggleSkill(skill: Skill): Promise<void> {
  if (toggleBusy.value.has(skill.name)) return;
  const original = skill.enabled;
  const updated = { ...skill, enabled: !original };
  updateCachedSkill(updated);
  toggleBusy.value = new Set(toggleBusy.value).add(skill.name);
  try {
    await props.service.toggleSkill(skill.name, updated.enabled);
  } catch (cause) {
    const current = skills.value.find(item => item.name === skill.name);
    if (current) updateCachedSkill({ ...current, enabled: original });
    showNotice("Failed to toggle skill: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    const next = new Set(toggleBusy.value);
    next.delete(skill.name);
    toggleBusy.value = next;
  }
}
async function toggleSkillLock(targetLocked: boolean): Promise<void> {
  const skill = selectedSkill.value;
  if (!skill || lockingSkillName.value) return;
  lockingSkillName.value = skill.name;
  error.value = "";
  try {
    const response = await props.service.lockSkill(skill.name, targetLocked);
    if (!response.ok || response.name !== skill.name) throw new Error("Invalid server response while changing the lock.");
    const updated = { ...skill, locked: response.locked };
    updateCachedSkill(updated);

  } catch (cause) {
    showNotice("Failed to update skill lock: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally { lockingSkillName.value = null; }
}
async function uninstallSkill(name: string): Promise<void> {
  if (isUninstalling.value) return;
  isUninstalling.value = true;
  uninstallingSkillName.value = name;
  try {
    await props.service.uninstallSkill(name);
    showNotice("Uninstalled: " + name);
    await loadSkills(true);
  } catch (cause) {
    showNotice("Failed to uninstall " + name + ": " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    isUninstalling.value = false;
    uninstallingSkillName.value = null;
  }
}
async function installSkill(skill: HubSkill): Promise<void> {
  const identifier = skill.name;
  if (!identifier.trim() || isInstalling.value) return;
  isInstalling.value = true;
  installingSkillName.value = skill.name;
  try {
    await props.service.installSkill(identifier);
    showNotice("Installed: " + skill.name);
    await loadSkills(true);
  } catch (cause) {
    showNotice("Failed to install " + skill.name + ": " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    isInstalling.value = false;
    installingSkillName.value = null;
  }
}
async function updateSkillsFromHub(): Promise<void> {
  if (isUpdatingHub.value) return;
  isUpdatingHub.value = true;
  showNotice("Updating skills from the Hub…");
  try {
    await props.service.updateSkillsFromHub();
    showNotice("Skills updated.");
    await loadSkills(true);
  } catch (cause) {
    showNotice("Skills update failed: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally { isUpdatingHub.value = false; }
}
async function loadHubSources(): Promise<void> {
  const generation = ++sourceGeneration;
  isHubSourcesLoading.value = true;
  hubSourcesError.value = "";
  try {
    const response = await props.service.getHubSources();
    if (generation !== sourceGeneration) return;
    hubSources.value = response.sources;
    hubFeatured.value = response.featured;
    hubIndexAvailable.value = response.index_available;
  } catch (cause) {
    if (generation !== sourceGeneration) return;
    hubSourcesError.value = cause instanceof Error ? cause.message : "Failed to load Skills Hub sources.";
  } finally {
    if (generation === sourceGeneration) isHubSourcesLoading.value = false;
  }
}
async function searchHub(query = hubQuery.value): Promise<void> {
  hubQuery.value = query;
  const generation = ++hubSearchGeneration;
  hubSearchError.value = "";
  hubSearchCounts.value = null;
  hubTimedOut.value = [];
  if (!query.trim()) {
    hubResults.value = [];
    hubSearchCounts.value = null;
    hubTimedOut.value = [];
    isHubSearching.value = false;
    return;
  }
  isHubSearching.value = true;
  try {
    const response = await props.service.searchHub(query);
    if (generation !== hubSearchGeneration) return;
    hubResults.value = response.results;
    hubSearchCounts.value = response.source_counts;
    hubTimedOut.value = response.timed_out ?? [];
  } catch (cause) {
    if (generation !== hubSearchGeneration) return;
    hubSearchError.value = cause instanceof Error ? cause.message : "Skills Hub search failed.";
  } finally {
    if (generation === hubSearchGeneration) isHubSearching.value = false;
  }
}
function clearHubSearch(): void {
  hubSearchGeneration++;
  hubQuery.value = "";
  hubResults.value = [];
  hubSearchCounts.value = null;
  hubTimedOut.value = [];
  hubSearchError.value = "";
  isHubSearching.value = false;
}
function openHubDetail(skill: HubSkill): void {
  selectedHubSkill.value = skill;
  previewIdentifier.value = null;
  previewContent.value = null;
  previewError.value = "";
  scanIdentifier.value = null;
  scanResult.value = null;
  scanError.value = "";
  if (skill.identifier) void previewHubSkill(skill.identifier);
}
async function previewHubSkill(identifier: string): Promise<void> {
  const generation = ++previewGeneration;
  previewIdentifier.value = identifier;
  previewContent.value = null;
  previewError.value = "";
  isPreviewLoading.value = true;
  try {
    const response = await props.service.previewHubSkill(identifier);
    if (generation !== previewGeneration || selectedHubSkill.value?.identifier !== identifier) return;
    previewContent.value = response.skill_md;
  } catch (cause) {
    if (generation !== previewGeneration) return;
    previewError.value = cause instanceof Error ? cause.message : "Could not load skill preview.";
  } finally {
    if (generation === previewGeneration) isPreviewLoading.value = false;
  }
}
async function scanHubSkill(identifier: string): Promise<void> {
  const generation = ++scanGeneration;
  scanIdentifier.value = identifier;
  scanResult.value = null;
  scanError.value = "";
  isScanning.value = true;
  try {
    const response = await props.service.scanHubSkill(identifier);
    if (generation !== scanGeneration || selectedHubSkill.value?.identifier !== identifier) return;
    scanResult.value = response;
  } catch (cause) {
    if (generation !== scanGeneration) return;
    scanError.value = cause instanceof Error ? cause.message : "Skill scan failed.";
  } finally {
    if (generation === scanGeneration) isScanning.value = false;
  }
}
function clearHubScan(): void {
  scanGeneration++;
  scanIdentifier.value = null;
  scanResult.value = null;
  scanError.value = "";
  isScanning.value = false;
}
function closeHubDetail(): void {
  selectedHubSkill.value = null;
  isPreviewLoading.value = false;
  previewGeneration++;
  previewIdentifier.value = null;
  previewContent.value = null;
  previewError.value = "";
  clearHubScan();
}
async function loadSkillContent(name: string): Promise<void> {
  const generation = ++editorGeneration;
  editingSkillName.value = name;
  skillContent.value = "";
  originalSkillContent.value = "";
  isLoadingContent.value = true;
  try {
    const response = await props.service.getSkillContent(name);
    if (generation !== editorGeneration || editingSkillName.value !== name) return;
    skillContent.value = response.content;
    originalSkillContent.value = response.content;
  } catch (cause) {
    if (generation !== editorGeneration) return;
    editingSkillName.value = null;
    showNotice("Failed to load skill content: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    if (generation === editorGeneration) isLoadingContent.value = false;
  }
}
async function saveSkillContent(): Promise<void> {
  const name = editingSkillName.value;
  if (!name || isSavingContent.value) return;
  isSavingContent.value = true;
  try {
    await props.service.saveSkillContent(name, skillContent.value);
    showNotice("Skill saved successfully.");
    editingSkillName.value = null;
    originalSkillContent.value = "";
    skillContent.value = "";
  } catch (cause) {
    showNotice("Failed to save skill content: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally { isSavingContent.value = false; }
}
function requestCloseEditor(): void {
  if (isSavingContent.value || isLoadingContent.value) return;
  if (hasEditorChanges.value) showDiscardConfirm.value = true;
  else closeEditor();
}
function closeEditor(): void {
  editorGeneration++;
  editingSkillName.value = null;
  originalSkillContent.value = "";
  skillContent.value = "";
  isLoadingContent.value = false;
  showDiscardConfirm.value = false;
}
function confirmDiscard(): void { showDiscardConfirm.value = false; closeEditor(); }

watch(() => props.service, () => {
  skillsGeneration++;
  hubSearchGeneration++;
  previewGeneration++;
  scanGeneration++;
  editorGeneration++;
  skills.value = [];
  selectedSkillName.value = null;
  editingSkillName.value = null;
  hubResults.value = [];
  hubSources.value = [];
  hubFeatured.value = [];
  hubIndexAvailable.value = null;
  hubSearchCounts.value = null;
  hubTimedOut.value = [];
  void loadSkills();
});
onMounted(() => { void loadSkills(); });
onUnmounted(() => {
  skillsGeneration++; hubSearchGeneration++; previewGeneration++; scanGeneration++; editorGeneration++; sourceGeneration++;
});
</script>

<template>
  <section class="skills-page">
    <header class="skills-heading">
      <div><h1>Skills</h1><p class="muted">Installed skills, source trust, security scans and Skills Hub.</p></div>
      <div class="skills-heading-actions">
        <button v-if="viewMode === 'installed'" class="control" type="button" :disabled="isUpdatingHub" @click="updateSkillsFromHub">{{ isUpdatingHub ? "Updating…" : "Update from Hub" }}</button>
        <button class="control" type="button" :disabled="loading || isHubSourcesLoading" @click="viewMode === 'installed' ? loadSkills(true) : loadHubSources()">Refresh</button>
      </div>
    </header>
    <p v-if="notice" class="skills-notice" role="status">{{ notice }} <button class="text-control" type="button" @click="clearNotice">Dismiss</button></p>
    <div class="skills-view-tabs" role="tablist" aria-label="Skills view">
      <button type="button" role="tab" :aria-selected="viewMode === 'installed'" :class="{ selected: viewMode === 'installed' }" @click="setViewMode('installed')">Installed</button>
      <button type="button" role="tab" :aria-selected="viewMode === 'hub'" :class="{ selected: viewMode === 'hub' }" @click="setViewMode('hub')">Skills Hub</button>
    </div>

    <section v-if="viewMode === 'installed'" class="skills-panel">
      <input v-model="installedQuery" class="field" type="search" placeholder="Search installed skills">
      <div class="skills-filter-row">
        <button v-for="item in statusFilters" :key="item.value" type="button" class="filter-chip" :class="{ selected: selectedStatus === item.value }" @click="selectedStatus = item.value">{{ item.label }}</button>
      </div>
      <div v-if="categories.length" class="skills-filter-row">
        <button type="button" class="filter-chip" :class="{ selected: !selectedCategory || selectedCategory === 'All' }" @click="selectedCategory = 'All'">All categories</button>
        <button v-for="category in categories" :key="category" type="button" class="filter-chip" :class="{ selected: selectedCategory === category }" @click="selectedCategory = category">{{ category }}</button>
      </div>
      <div v-if="sources.length" class="skills-filter-row">
        <button type="button" class="filter-chip" :class="{ selected: !sourceFilter }" @click="sourceFilter = null">All sources</button>
        <button v-for="source in sources" :key="source" type="button" class="filter-chip" :class="{ selected: sourceFilter === source }" @click="sourceFilter = source">{{ source }}</button>
      </div>
      <div v-if="loading" class="panel skills-empty">Loading installed skills…</div>
      <div v-else-if="error" class="panel skills-empty"><p>{{ error }}</p><button class="control" type="button" @click="loadSkills(true)">Retry</button></div>
      <div v-else-if="!filteredSkills.length" class="panel skills-empty">
        <h2>No skills found</h2><p class="muted">Adjust your filters or browse the Skills Hub to discover more.</p>
        <button class="primary-button" type="button" @click="setViewMode('hub')">Browse Skills Hub</button>
      </div>
      <div v-else class="skills-list">
        <article v-for="skill in filteredSkills" :key="skill.name" class="panel skill-card" @click="selectedSkillName = skill.name">
          <div class="skill-card-main">
            <div class="skill-title-row"><strong>{{ skill.name }}</strong><span v-if="skill.source" class="source-badge" :class="sourceClass(skill.source)">{{ sourceLabel(skill.source) }}</span></div>
            <span v-if="skill.category" class="muted skill-category">{{ skill.category }}</span>
            <p v-if="skill.description" class="skill-description">{{ skill.description }}</p>
          </div>
          <div class="skill-card-actions" @click.stop>
            <label class="skill-toggle"><span>{{ skill.enabled ? "Enabled" : "Disabled" }}</span><input type="checkbox" :checked="skill.enabled" :disabled="toggleBusy.has(skill.name)" @change="toggleSkill(skill)"></label>
            <button class="icon-control" type="button" :aria-label="'Edit ' + skill.name" @click="loadSkillContent(skill.name)">Edit</button>
            <button v-if="skill.source === 'hub'" class="icon-control danger-text" type="button" :disabled="isUninstalling" @click="uninstallSkill(skill.name)">{{ uninstallingSkillName === skill.name ? "Removing…" : "Uninstall" }}</button>
          </div>
        </article>
      </div>
    </section>

    <section v-else class="skills-panel">
      <div class="hub-search-row">
        <input v-model="hubQuery" class="field" type="search" placeholder="Search the Skills Hub" @keydown.enter="searchHub()">
        <button class="primary-button" type="button" :disabled="!hubQuery.trim() || isHubSearching" @click="searchHub()">{{ isHubSearching ? "Searching…" : "Search" }}</button>
        <button v-if="hubQuery" class="control" type="button" @click="clearHubSearch">Clear</button>
      </div>
      <div v-if="isHubSearching" class="panel skills-empty">Searching the Skills Hub…</div>
      <div v-else-if="hubSearchError" class="panel skills-empty"><p>{{ hubSearchError }}</p><button class="control" type="button" @click="searchHub()">Retry</button></div>
      <div v-else-if="activeHubSearch && !hubResults.length" class="panel skills-empty"><h2>No results</h2><p class="muted">No Skills Hub entries matched this query.</p></div>
      <div v-else-if="activeHubSearch" class="skills-hub-results">
        <p v-if="hubSearchCounts" class="muted hub-source-counts">{{ Object.entries(hubSearchCounts).map(([source,count]) => source + ": " + count).join(" · ") }}</p>
        <p v-if="hubTimedOut.length" class="skills-warning">Timed out sources: {{ hubTimedOut.join(", ") }}</p>
        <div class="skills-list">
        <article v-for="skill in hubResults" :key="skill.identifier || skill.name" class="panel hub-skill-card" @click="openHubDetail(skill)">
          <div><div class="skill-title-row"><strong>{{ skill.name }}</strong></div>
            <span v-if="skill.category" class="muted skill-category">{{ skill.category }}</span><p v-if="skill.description" class="skill-description">{{ skill.description }}</p>
            <span v-if="skill.source" class="source-badge" :class="sourceClass(skill.source)">{{ sourceLabel(skill.source) }}</span>
          </div>
          <button class="primary-button" type="button" :disabled="isInstalling || !skill.name" @click.stop="installSkill(skill)">{{ installingSkillName === skill.name ? "Installing…" : "Install" }}</button>
        </article>
        </div>
      </div>
      <div v-else class="hub-landing">
        <div v-if="isHubSourcesLoading && !hubSources.length" class="panel skills-empty">Loading Skills Hub sources…</div>
        <div v-else-if="hubSourcesError" class="panel skills-empty"><p>{{ hubSourcesError }}</p><button class="control" type="button" @click="loadHubSources">Retry</button></div>
        <p v-if="hubIndexAvailable === false" class="skills-warning">The Skills Hub index is currently unavailable; source browsing may be limited.</p>
        <section v-if="hubSources.length" class="panel hub-sources">
          <h2>Sources</h2>
          <div class="skills-filter-row"><span v-for="source in hubSources" :key="source.id" class="source-chip" :class="{ unavailable: source.available === false, limited: source.rate_limited === true }">{{ source.label || source.id }}<small v-if="source.rate_limited">Rate limited</small><small v-else-if="source.available === false">Unavailable</small></span></div>
        </section>
        <section v-if="hubFeatured.length" class="hub-featured">
          <h2>Featured skills</h2>
          <article v-for="skill in hubFeatured" :key="skill.identifier || skill.name" class="panel hub-skill-card" @click="openHubDetail(skill)">
            <div><div class="skill-title-row"><strong>{{ skill.name }}</strong></div>
              <span v-if="skill.category" class="muted skill-category">{{ skill.category }}</span><p v-if="skill.description" class="skill-description">{{ skill.description }}</p>
              <span v-if="skill.source" class="source-badge" :class="sourceClass(skill.source)">{{ sourceLabel(skill.source) }}</span>
            </div>
            <button class="primary-button" type="button" :disabled="isInstalling || !skill.identifier" @click.stop="installSkill(skill)">{{ installingSkillName === skill.name ? "Installing…" : "Install" }}</button>
          </article>
        </section>
        <div v-if="!hubSources.length && !hubFeatured.length && !isHubSourcesLoading && !hubSourcesError" class="panel skills-empty"><p class="muted">No configured Skills Hub sources or featured entries were returned.</p></div>
      </div>
    </section>

    <div v-if="selectedSkill" class="skills-modal-backdrop" role="presentation" @click.self="selectedSkillName = null">
      <section class="panel skills-modal" role="dialog" aria-modal="true" aria-labelledby="skill-detail-title">
        <div class="skills-modal-heading"><h2 id="skill-detail-title">{{ selectedSkill.name }}</h2><button class="icon-control" type="button" @click="selectedSkillName = null">Close</button></div>
        <dl class="skill-detail-list">
          <div v-if="selectedSkill.category"><dt>Category</dt><dd>{{ selectedSkill.category }}</dd></div>
          <div v-if="selectedSkill.source"><dt>Source</dt><dd>{{ selectedSkill.source }}</dd></div>
          <div><dt>Lock status</dt><dd :class="selectedSkill.locked ? 'danger-text' : 'muted'">{{ selectedSkill.locked ? "Locked against agent edits" : "Unlocked" }}</dd></div>
          <div v-if="selectedSkill.description"><dt>Description</dt><dd>{{ selectedSkill.description }}</dd></div>
        </dl>
        <div class="skill-lock-row"><div><strong>Lock skill against agent edits</strong><p class="muted">Prevents the agent from modifying or deleting this skill. Your own edits remain allowed.</p></div><input type="checkbox" :checked="selectedSkill.locked === true" :disabled="lockingSkillName === selectedSkill.name" @change="onLockChange"></div>
        <p v-if="lockingSkillName === selectedSkill.name" class="muted">Saving lock state…</p>
      </section>
    </div>

    <div v-if="selectedHubSkill" class="skills-modal-backdrop" role="presentation" @click.self="closeHubDetail">
      <section class="panel skills-modal hub-detail-modal" role="dialog" aria-modal="true" aria-labelledby="hub-detail-title">
        <div class="skills-modal-heading"><h2 id="hub-detail-title">{{ selectedHubSkill.name }}</h2><button class="icon-control" type="button" @click="closeHubDetail">Close</button></div>
        <dl class="skill-detail-list">
          <div v-if="selectedHubSkill.category"><dt>Category</dt><dd>{{ selectedHubSkill.category }}</dd></div>
          <div v-if="selectedHubSkill.source"><dt>Source</dt><dd>{{ selectedHubSkill.source }}</dd></div>
          <div v-if="selectedHubSkill.trust_level"><dt>Trust level</dt><dd>{{ selectedHubSkill.trust_level }}</dd></div>
          <div v-if="selectedHubSkill.repo"><dt>Repository</dt><dd>{{ selectedHubSkill.repo }}</dd></div>
          <div v-if="selectedHubSkill.tags?.length"><dt>Tags</dt><dd>{{ selectedHubSkill.tags.join(", ") }}</dd></div>
        </dl>
        <div class="hub-preview-section">
          <h3>Skill preview</h3>
          <p v-if="isPreviewLoading" class="muted">Loading full skill content…</p>
          <p v-else-if="previewError" class="skills-error">{{ previewError }}</p>
          <pre v-else-if="previewText" class="hub-preview-content">{{ previewText }}</pre>
          <p v-else class="muted">No preview content available.</p>
        </div>
        <div v-if="selectedHubSkill.identifier" class="hub-scan-section">
          <button class="control" type="button" :disabled="isScanning" @click="scanHubSkill(selectedHubSkill.identifier)">{{ isScanning ? "Scanning…" : "Run security scan" }}</button>
          <p v-if="scanError" class="skills-error">{{ scanError }}</p>
          <div v-if="scanResult && scanIdentifier === selectedHubSkill.identifier" class="scan-result">
            <div class="scan-result-heading"><strong :class="verdictClass">{{ scanResult.verdict || "unknown" }}</strong><span class="scan-policy" :class="policyClass">{{ scanResult.policy || "unknown policy" }}</span></div>
            <p v-if="scanResult.trust_level" class="muted">{{ scanResult.trust_level }} · {{ scanResult.findings.length }} findings</p><p v-if="scanResult.summary">{{ scanResult.summary }}</p><p v-if="scanResult.policy_reason" class="muted">{{ scanResult.policy_reason }}</p>
            <div class="scan-severity-row">
              <span v-for="severity in ['critical','high','medium','low']" :key="severity" v-show="(scanResult.severity_counts[severity] || 0) > 0" class="scan-severity" :class="'severity-' + severity">{{ scanResult.severity_counts[severity] }} {{ severity }}</span>
              <span v-if="!scanResult.findings.length" class="is-success">No findings</span>
            </div>
            <div v-for="(finding,index) in scanResult.findings" :key="index" class="scan-finding">
              <div><span class="scan-severity" :class="'severity-' + finding.severity">{{ finding.severity }}</span><strong>{{ finding.category }}</strong><code v-if="finding.file">{{ finding.file }}<span v-if="finding.line != null">:{{ finding.line }}</span></code></div>
              <p v-if="finding.description">{{ finding.description }}</p>
            </div>
          </div>
        </div>
        <div class="skills-modal-actions"><button class="primary-button" type="button" :disabled="isInstalling || !selectedHubSkill.name" @click="installSkill(selectedHubSkill)">{{ isInstalling ? "Installing…" : "Install skill" }}</button></div>
      </section>
    </div>

    <div v-if="editingSkillName" class="skills-modal-backdrop editor-backdrop" role="presentation" @click.self="requestCloseEditor">
      <section class="panel skills-modal skill-editor-modal" role="dialog" aria-modal="true" aria-labelledby="skill-editor-title">
        <div class="skills-modal-heading"><h2 id="skill-editor-title">Edit {{ editingSkillName }}</h2><button class="icon-control" type="button" @click="requestCloseEditor">Close</button></div>
        <div v-if="isLoadingContent" class="skills-empty">Loading skill content…</div>
        <textarea v-else v-model="skillContent" class="field skill-editor" spellcheck="false"></textarea>
        <div class="skills-modal-actions"><span class="muted">{{ hasEditorChanges ? "Unsaved changes" : "No changes" }}</span><button class="primary-button" type="button" :disabled="isSavingContent || isLoadingContent || !hasEditorChanges" @click="saveSkillContent">{{ isSavingContent ? "Saving…" : "Save changes" }}</button></div>
      </section>
    </div>
    <div v-if="showDiscardConfirm" class="skills-modal-backdrop" role="presentation" @click.self="showDiscardConfirm = false">
      <section class="panel skills-modal discard-modal" role="alertdialog" aria-modal="true" aria-labelledby="discard-title">
        <h2 id="discard-title">Discard unsaved changes?</h2><p>Your edits to this skill will be lost.</p>
        <div class="skills-modal-actions"><button class="control" type="button" @click="showDiscardConfirm = false">Keep editing</button><button class="primary-button danger-button" type="button" @click="confirmDiscard">Discard</button></div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.skills-page{display:grid;gap:12px}.skills-heading,.skills-heading-actions,.skills-modal-heading,.skills-modal-actions,.skill-title-row,.skill-card-actions,.hub-search-row,.scan-result-heading,.scan-finding>div{display:flex;align-items:center;justify-content:space-between;gap:9px}.skills-heading h1,.skills-modal h2,.hub-featured h2,.hub-sources h2{margin:0}.skills-heading p{margin:4px 0 0}.skills-view-tabs{display:grid;grid-template-columns:1fr 1fr;gap:4px;padding:4px;border-radius:999px;background:var(--md-sys-color-surface-container-high)}.skills-view-tabs button{border:0;border-radius:999px;padding:9px 12px;background:transparent;color:var(--md-sys-color-on-surface-variant);cursor:pointer}.skills-view-tabs button.selected{background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container)}.skills-panel{display:grid;gap:10px}.skills-filter-row{display:flex;gap:6px;overflow-x:auto;padding:2px 0}.filter-chip,.source-chip{flex:0 0 auto;border:1px solid var(--md-sys-color-outline-variant);border-radius:999px;padding:6px 10px;background:var(--md-sys-color-surface);color:var(--md-sys-color-on-surface-variant);font-size:var(--md-sys-typescale-label-small-font-size);white-space:nowrap}.filter-chip.selected{background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container);border-color:transparent}.skills-list{display:grid;gap:8px}.skill-card,.hub-skill-card{padding:13px;display:grid;grid-template-columns:minmax(0,1fr) auto;gap:12px;cursor:pointer}.skill-card-main{min-width:0}.skill-title-row{justify-content:flex-start;flex-wrap:wrap}.skill-title-row strong{overflow-wrap:anywhere}.source-badge,.scan-policy,.scan-severity{display:inline-flex;align-items:center;border-radius:999px;padding:3px 8px;background:var(--md-sys-color-surface-container-high);font-size:var(--md-sys-typescale-label-small-font-size)}.source-badge.is-info{color:var(--md-sys-color-primary)}.source-badge.is-neutral{color:var(--md-sys-color-on-surface-variant)}.skill-category{display:block;margin-top:4px;font-size:var(--md-sys-typescale-label-small-font-size)}.skill-description{margin:6px 0 0;color:var(--md-sys-color-on-surface-variant);display:-webkit-box;-webkit-line-clamp:2;-webkit-box-orient:vertical;overflow:hidden}.skill-card-actions{align-items:flex-end;flex-direction:column}.skill-toggle{display:flex;align-items:center;gap:7px;font-size:var(--md-sys-typescale-label-small-font-size);white-space:nowrap}.skill-toggle input,.skill-lock-row input{width:20px;height:20px;accent-color:var(--md-sys-color-primary)}.icon-control{border:1px solid var(--md-sys-color-outline-variant);border-radius:999px;padding:6px 10px;background:transparent;color:var(--md-sys-color-on-surface);cursor:pointer}.icon-control:disabled,.control:disabled,.primary-button:disabled{opacity:.55;cursor:not-allowed}.danger-text,.skills-error{color:var(--hermes-status-error)}.skills-warning{color:var(--hermes-status-warning)}.hub-source-counts{margin:0;font-size:var(--md-sys-typescale-body-small-font-size)}.skills-notice{padding:10px 12px;border-radius:var(--md-sys-shape-corner-medium);background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container)}.text-control{border:0;background:transparent;color:inherit;text-decoration:underline;cursor:pointer}.skills-empty{padding:18px;display:grid;gap:10px}.skills-empty h2,.skills-empty p{margin:0}.hub-search-row{align-items:stretch}.hub-search-row .field{flex:1;min-width:0}.hub-landing,.hub-featured{display:grid;gap:10px}.hub-sources{padding:14px;display:grid;gap:10px}.source-chip{display:grid;gap:2px}.source-chip small{font-size:10px}.source-chip.unavailable{color:var(--hermes-status-error)}.source-chip.limited{color:var(--hermes-status-warning)}.hub-skill-card{align-items:center}.hub-skill-card .primary-button{white-space:nowrap}.skills-modal-backdrop{position:fixed;inset:0;z-index:100;display:grid;place-items:center;padding:16px;background:rgb(0 0 0 / 48%)}.skills-modal{width:min(100%,680px);max-height:min(90vh,900px);overflow:auto;padding:18px;display:grid;gap:14px}.skills-modal-heading h2{font-size:var(--md-sys-typescale-title-large-font-size)}.skill-detail-list{margin:0;display:grid;gap:9px}.skill-detail-list div{display:grid;gap:3px;border-bottom:1px solid var(--md-sys-color-outline-variant);padding-bottom:8px}.skill-detail-list dt{font-size:var(--md-sys-typescale-label-small-font-size);color:var(--md-sys-color-on-surface-variant)}.skill-detail-list dd{margin:0;white-space:pre-wrap;overflow-wrap:anywhere}.skill-lock-row{display:flex;align-items:center;justify-content:space-between;gap:12px;border-top:1px solid var(--md-sys-color-outline-variant);padding-top:12px}.skill-lock-row p{margin:4px 0 0}.hub-preview-section,.hub-scan-section{display:grid;gap:8px}.hub-preview-section h3{margin:0}.hub-preview-content{margin:0;padding:12px;border-radius:var(--md-sys-shape-corner-medium);background:var(--md-sys-color-surface-container-high);white-space:pre-wrap;overflow:auto;max-height:320px;font:12px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace}.scan-result{padding:12px;border:1px solid var(--md-sys-color-outline-variant);border-radius:var(--md-sys-shape-corner-medium);display:grid;gap:9px}.scan-result>p{margin:0}.scan-result-heading strong{font-size:var(--md-sys-typescale-title-medium-font-size)}.is-success{color:var(--hermes-status-success)}.is-warning{color:var(--hermes-status-warning)}.is-error{color:var(--hermes-status-error)}.scan-policy.is-success{background:var(--hermes-status-success-container)}.scan-policy.is-warning{background:var(--hermes-status-warning-container)}.scan-policy.is-error{background:var(--hermes-status-error-container)}.scan-severity-row{display:flex;gap:6px;flex-wrap:wrap}.severity-critical,.severity-high{color:var(--hermes-status-error)}.severity-medium{color:var(--hermes-status-warning)}.severity-low{color:var(--md-sys-color-on-surface-variant)}.scan-finding{border-top:1px solid var(--md-sys-color-outline-variant);padding-top:8px;display:grid;gap:4px}.scan-finding>div{justify-content:flex-start;flex-wrap:wrap}.scan-finding p{margin:0;color:var(--md-sys-color-on-surface-variant)}.scan-finding code{font-size:11px;overflow-wrap:anywhere}.skill-editor-modal{width:min(100%,1000px);height:min(90vh,1000px);grid-template-rows:auto minmax(0,1fr) auto}.skill-editor{width:100%;height:100%;min-height:0;resize:none;font:13px/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;white-space:pre;overflow:auto}.discard-modal{width:min(100%,440px)}.discard-modal h2{margin:0}.discard-modal p{margin:0;color:var(--md-sys-color-on-surface-variant)}@media(max-width:650px){.skills-heading{align-items:stretch;flex-direction:column}.skills-heading-actions{justify-content:stretch}.skills-heading-actions button{flex:1}.skill-card{grid-template-columns:1fr}.skill-card-actions{align-items:center;flex-direction:row;flex-wrap:wrap}.hub-search-row{flex-wrap:wrap}.hub-search-row .field{flex-basis:100%}.hub-skill-card{grid-template-columns:1fr}.hub-skill-card .primary-button{justify-self:end}.skills-modal-actions{align-items:flex-end;flex-wrap:wrap}}
</style>
