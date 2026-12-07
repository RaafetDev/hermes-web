<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type { HubSkill, Skill, SkillHubSource, SkillScanResponse } from "@hermes-web/shared/types";
import { HermesSkillsService } from "../../services/skills/skillsService";
import { extractSkillCategories, extractSkillSources, filterSkills, type SkillStatusFilter } from "./skillFilters";

const props = defineProps<{ service: HermesSkillsService }>();
const mode = ref<"installed" | "hub">("installed");
const skills = ref<Skill[]>([]);
const query = ref("");
const selectedStatus = ref<SkillStatusFilter>("all");
const selectedCategory = ref<string | null>(null);
const sourceFilter = ref<string | null>(null);
const loading = ref(true);
const error = ref("");
const notice = ref("");
const selectedSkillName = ref("");
const editorSkillName = ref("");
const editorContent = ref("");
const originalContent = ref("");
const loadingContent = ref(false);
const savingContent = ref(false);
const editorError = ref("");
const showDiscardConfirm = ref(false);
const uninstallTarget = ref("");
const uninstalling = ref(false);
const busySkills = ref(new Set<string>());
const lockingSkillName = ref("");
const hubQuery = ref("");
const hubResults = ref<HubSkill[]>([]);
const hubFeatured = ref<HubSkill[]>([]);
const hubSources = ref<SkillHubSource[]>([]);
const hubSourcesLoading = ref(false);
const hubSourcesError = ref("");
const hubSearchLoading = ref(false);
const hubSearchError = ref("");
const selectedHubSkill = ref<HubSkill | null>(null);
const hubPreviewContent = ref("");
const hubPreviewLoading = ref(false);
const hubPreviewError = ref("");
const hubScan = ref<SkillScanResponse | null>(null);
const hubScanLoading = ref(false);
const hubScanError = ref("");
const hubInstallingName = ref("");
const updatingHub = ref(false);
let hubPreviewGeneration = 0;
let hubScanGeneration = 0;

const categories = computed(() => extractSkillCategories(skills.value));
const sources = computed(() => extractSkillSources(skills.value));
const filteredSkills = computed(() => filterSkills(skills.value, {
  query: query.value,
  status: selectedStatus.value,
  category: selectedCategory.value,
  source: sourceFilter.value
}));
const selectedSkill = computed(() => skills.value.find(skill => skill.name === selectedSkillName.value) ?? null);
const editorDirty = computed(() => editorContent.value !== originalContent.value);

async function load(): Promise<void> {
  loading.value = true;
  error.value = "";
  try {
    skills.value = await props.service.getSkills();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Failed to load installed skills";
  } finally {
    loading.value = false;
  }
}

function setBusy(name: string, busy: boolean): void {
  const next = new Set(busySkills.value);
  if (busy) next.add(name); else next.delete(name);
  busySkills.value = next;
}

async function toggleSkill(skill: Skill): Promise<void> {
  if (busySkills.value.has(skill.name)) return;
  const target = !skill.enabled;
  skills.value = skills.value.map(item => item.name === skill.name ? { ...item, enabled: target } : item);
  setBusy(skill.name, true);
  try {
    await props.service.toggleSkill(skill.name, target);
  } catch (cause) {
    skills.value = skills.value.map(item => item.name === skill.name ? { ...item, enabled: skill.enabled } : item);
    notice.value = `Could not ${target ? "enable" : "disable"} ${skill.name}: ${cause instanceof Error ? cause.message : "Unknown error"}`;
  } finally {
    setBusy(skill.name, false);
  }
}

async function toggleLock(skill: Skill): Promise<void> {
  if (lockingSkillName.value) return;
  const target = skill.locked !== true;
  lockingSkillName.value = skill.name;
  error.value = "";
  try {
    const result = await props.service.lockSkill(skill.name, target);
    if (!result.ok || result.name !== skill.name) throw new Error("The server did not confirm the skill lock change");
    skills.value = skills.value.map(item => item.name === skill.name ? { ...item, locked: result.locked } : item);
    notice.value = result.locked ? `${skill.name} is locked` : `${skill.name} is unlocked`;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not update skill lock";
  } finally {
    lockingSkillName.value = "";
  }
}

async function openEditor(name: string): Promise<void> {
  editorSkillName.value = name;
  editorContent.value = "";
  originalContent.value = "";
  editorError.value = "";
  loadingContent.value = true;
  try {
    const result = await props.service.getSkillContent(name);
    if (editorSkillName.value !== name) return;
    editorContent.value = result.content ?? "";
    originalContent.value = result.content ?? "";
  } catch (cause) {
    editorError.value = cause instanceof Error ? cause.message : "Failed to load skill content";
  } finally {
    loadingContent.value = false;
  }
}

async function saveEditor(): Promise<void> {
  if (!editorSkillName.value || savingContent.value) return;
  savingContent.value = true;
  editorError.value = "";
  try {
    await props.service.saveSkillContent(editorSkillName.value, editorContent.value);
    notice.value = `Saved ${editorSkillName.value}`;
    editorSkillName.value = "";
  } catch (cause) {
    editorError.value = cause instanceof Error ? cause.message : "Failed to save skill content";
  } finally {
    savingContent.value = false;
  }
}

function requestCloseEditor(): void {
  if (editorDirty.value) showDiscardConfirm.value = true;
  else editorSkillName.value = "";
}

async function confirmUninstall(): Promise<void> {
  if (!uninstallTarget.value || uninstalling.value) return;
  uninstalling.value = true;
  error.value = "";
  try {
    await props.service.uninstallSkill(uninstallTarget.value);
    notice.value = `Uninstalled ${uninstallTarget.value}`;
    uninstallTarget.value = "";
    selectedSkillName.value = "";
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Failed to uninstall skill";
  } finally {
    uninstalling.value = false;
  }
}

function clearFilters(): void {
  query.value = "";
  selectedStatus.value = "all";
  selectedCategory.value = null;
  sourceFilter.value = null;
}

async function setMode(next: "installed" | "hub"): Promise<void> {
  mode.value = next;
  if (next === "hub" && hubSources.value.length === 0 && hubFeatured.value.length === 0) {
    await loadHubSources();
  }
}

async function loadHubSources(): Promise<void> {
  hubSourcesLoading.value = true;
  hubSourcesError.value = "";
  try {
    const result = await props.service.getHubSources();
    hubSources.value = result.sources;
    hubFeatured.value = result.featured;
  } catch (cause) {
    hubSourcesError.value = cause instanceof Error ? cause.message : "Could not load skills hub sources";
  } finally {
    hubSourcesLoading.value = false;
  }
}

async function searchHub(): Promise<void> {
  const term = hubQuery.value.trim();
  if (!term) {
    hubResults.value = [];
    hubSearchError.value = "";
    return;
  }
  hubSearchLoading.value = true;
  hubSearchError.value = "";
  try {
    const result = await props.service.searchHub(term);
    hubResults.value = result.results;
  } catch (cause) {
    hubSearchError.value = cause instanceof Error ? cause.message : "Skills hub search failed";
  } finally {
    hubSearchLoading.value = false;
  }
}

function clearHubSearch(): void {
  hubQuery.value = "";
  hubResults.value = [];
  hubSearchError.value = "";
}

async function openHubSkill(skill: HubSkill): Promise<void> {
  const generation = ++hubPreviewGeneration;
  hubScanGeneration++;
  selectedHubSkill.value = skill;
  hubPreviewContent.value = "";
  hubPreviewLoading.value = false;
  hubPreviewError.value = "";
  hubScan.value = null;
  hubScanLoading.value = false;
  hubScanError.value = "";
  if (!skill.identifier) return;
  hubPreviewLoading.value = true;
  try {
    const preview = await props.service.previewHubSkill(skill.identifier);
    if (generation === hubPreviewGeneration && selectedHubSkill.value?.identifier === skill.identifier) hubPreviewContent.value = preview.skill_md;
  } catch (cause) {
    if (generation === hubPreviewGeneration) hubPreviewError.value = cause instanceof Error ? cause.message : "Could not load skill preview";
  } finally {
    if (generation === hubPreviewGeneration) hubPreviewLoading.value = false;
  }
}

async function scanSelectedHubSkill(): Promise<void> {
  const identifier = selectedHubSkill.value?.identifier;
  if (!identifier || hubScanLoading.value) return;
  const generation = ++hubScanGeneration;
  hubScanLoading.value = true;
  hubScanError.value = "";
  hubScan.value = null;
  try {
    const result = await props.service.scanHubSkill(identifier);
    if (generation === hubScanGeneration && selectedHubSkill.value?.identifier === identifier) hubScan.value = result;
  } catch (cause) {
    if (generation === hubScanGeneration) hubScanError.value = cause instanceof Error ? cause.message : "Security scan failed";
  } finally {
    if (generation === hubScanGeneration) hubScanLoading.value = false;
  }
}

async function installHubSkill(skill: HubSkill): Promise<void> {
  if (hubInstallingName.value) return;
  hubInstallingName.value = skill.name;
  error.value = "";
  try {
    await props.service.installHubSkill(skill.name);
    notice.value = `Installed ${skill.name}`;
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : `Failed to install ${skill.name}`;
  } finally {
    hubInstallingName.value = "";
  }
}

async function updateSkillsFromHub(): Promise<void> {
  if (updatingHub.value) return;
  updatingHub.value = true;
  error.value = "";
  try {
    await props.service.updateSkillsFromHub();
    notice.value = "Skills hub update requested";
    await load();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Failed to update skills from Hub";
  } finally {
    updatingHub.value = false;
  }
}

function closeHubSkill(): void {
  hubPreviewGeneration++;
  hubScanGeneration++;
  selectedHubSkill.value = null;
  hubPreviewContent.value = "";
  hubPreviewLoading.value = false;
  hubScan.value = null;
  hubScanLoading.value = false;
  hubScanError.value = "";
}

function scanTone(value: string | null | undefined): string {
  if (value === "safe" || value === "allow") return "success";
  if (value === "dangerous" || value === "block") return "error";
  if (value === "warning" || value === "ask" || value === "medium") return "warning";
  if (value === "critical" || value === "high") return "error";
  return "neutral";
}

function scanVerdictTone(value: string | null | undefined): string {
  if (value === "safe") return "success";
  if (value === "dangerous") return "error";
  return "warning";
}

onMounted(() => { void load(); });
</script>

<template>
  <section class="skills-page">
    <header class="skills-heading">
      <div><h1>Skills</h1><p class="muted">{{ mode === "installed" ? "Installed skills, availability, locks and editable SKILL.md content" : "Browse, preview, scan and install skills from configured sources" }}</p></div>
      <div class="skills-heading-actions">
        <button v-if="mode === 'installed'" class="control" type="button" :disabled="updatingHub" @click="updateSkillsFromHub">{{ updatingHub ? "Updating…" : "Update from Hub" }}</button>
        <button class="control" type="button" :disabled="mode === 'installed' ? loading : hubSourcesLoading" @click="mode === 'installed' ? load() : loadHubSources()">Refresh</button>
      </div>
    </header>
    <div class="skills-mode-tabs">
      <button class="skills-chip" :aria-pressed="mode === 'installed'" type="button" @click="setMode('installed')">Installed</button>
      <button class="skills-chip" :aria-pressed="mode === 'hub'" type="button" @click="setMode('hub')">Hub</button>
    </div>
    <p v-if="notice" class="skills-notice" role="status">{{ notice }}</p>
    <div v-if="error" class="panel skills-error" role="alert">{{ error }}</div>

    <template v-if="mode === 'installed'">
    <section class="panel skills-filter-panel">
      <label class="skills-search"><span>Search installed skills</span><input v-model="query" class="field-input" type="search" placeholder="Search by name or description…" /></label>
      <div class="skills-filter-row">
        <span class="muted">Status</span>
        <button v-for="option in [{value:'all',label:'All'},{value:'enabled',label:'Enabled'},{value:'disabled',label:'Disabled'}]" :key="option.value" class="skills-chip" :aria-pressed="selectedStatus === option.value" type="button" @click="selectedStatus = option.value as SkillStatusFilter">{{ option.label }}</button>
      </div>
      <div v-if="categories.length" class="skills-filter-row">
        <span class="muted">Category</span>
        <button class="skills-chip" :aria-pressed="selectedCategory === null" type="button" @click="selectedCategory = null">All</button>
        <button v-for="category in categories" :key="category" class="skills-chip" :aria-pressed="selectedCategory === category" type="button" @click="selectedCategory = category">{{ category }}</button>
      </div>
      <div v-if="sources.length" class="skills-filter-row">
        <span class="muted">Source</span>
        <button class="skills-chip" :aria-pressed="sourceFilter === null" type="button" @click="sourceFilter = null">All</button>
        <button v-for="source in sources" :key="source" class="skills-chip" :aria-pressed="sourceFilter === source" type="button" @click="sourceFilter = source">{{ source }}</button>
      </div>
      <div class="skills-filter-footer"><span class="muted">{{ filteredSkills.length }} of {{ skills.length }} skills</span><button class="text-control" type="button" @click="clearFilters">Clear filters</button></div>
    </section>

    <div v-if="loading && !skills.length" class="panel skills-state">Loading installed skills…</div>
    <div v-else-if="error && !skills.length" class="panel skills-state"><button class="control" type="button" @click="load">Retry</button></div>
    <div v-else-if="!filteredSkills.length" class="panel skills-state">
      <h2>{{ skills.length ? "No matching skills" : "No installed skills" }}</h2>
      <p class="muted">{{ skills.length ? "Try changing your search or filters." : "Hub browsing and installation are not included in this installed-skills port yet." }}</p>
      <button v-if="skills.length" class="control" type="button" @click="clearFilters">Clear filters</button>
    </div>
    <div v-else class="skills-list">
      <article v-for="skill in filteredSkills" :key="skill.name" class="panel skill-card">
        <div class="skill-card-main" role="button" tabindex="0" @click="selectedSkillName = skill.name" @keydown.enter="selectedSkillName = skill.name">
          <div class="skill-card-title"><strong>{{ skill.name }}</strong><span class="skill-source" :data-source="skill.source || 'unknown'">{{ skill.source || "unknown" }}</span></div>
          <small v-if="skill.category" class="muted">{{ skill.category }}</small>
          <p v-if="skill.description" class="muted">{{ skill.description }}</p>
          <div class="skill-card-meta">
            <span class="skill-state" :data-enabled="skill.enabled">{{ skill.enabled ? "Enabled" : "Disabled" }}</span>
            <span v-if="skill.pinned" class="muted">Pinned</span>
            <span v-if="skill.locked" class="skill-locked">Locked</span>
          </div>
        </div>
        <div class="skill-card-actions">
          <label class="skill-toggle"><input type="checkbox" :checked="skill.enabled" :disabled="busySkills.has(skill.name)" @change="toggleSkill(skill)" /><span>Enabled</span></label>
          <button class="control" type="button" @click="openEditor(skill.name)">Edit</button>
          <button v-if="skill.source === 'hub'" class="control danger-control" type="button" :disabled="uninstalling" @click="uninstallTarget = skill.name">Uninstall</button>
        </div>
      </article>
    </div>
    <p class="muted skills-footnote">Installed-skill management and profile-scoped controls.</p>
    </template>

    <template v-else>
      <section class="panel skills-filter-panel hub-search-panel">
        <label class="skills-search"><span>Search the skills hub</span><input v-model="hubQuery" class="field-input" type="search" placeholder="Search skills by name or description…" @keydown.enter.prevent="searchHub" /></label>
        <div class="hub-search-actions">
          <button class="primary-button" type="button" :disabled="hubSearchLoading || !hubQuery.trim()" @click="searchHub">{{ hubSearchLoading ? "Searching…" : "Search" }}</button>
          <button v-if="hubQuery" class="control" type="button" @click="clearHubSearch">Clear search</button>
        </div>
      </section>
      <div v-if="hubSourcesLoading" class="panel skills-state">Loading Hub sources…</div>
      <div v-else-if="hubSourcesError" class="panel skills-error" role="alert">{{ hubSourcesError }} <button class="control" type="button" @click="loadHubSources">Retry</button></div>
      <section v-else-if="hubSources.length" class="panel hub-sources">
        <strong>Configured sources</strong>
        <div class="hub-source-list">
          <span v-for="source in hubSources" :key="source.id" class="hub-source-chip" :data-tone="source.rate_limited ? 'warning' : source.available === false ? 'error' : 'neutral'">
            {{ source.label || source.id }}
            <small v-if="source.rate_limited">Rate limited</small>
            <small v-else-if="source.available === false">Offline</small>
            <small v-else-if="source.searchable === false">Via index</small>
          </span>
        </div>
      </section>
      <div v-if="hubSearchError" class="panel skills-error" role="alert">{{ hubSearchError }} <button class="control" type="button" @click="searchHub">Retry</button></div>
      <div v-if="hubSearchLoading" class="panel skills-state">Searching Hub sources…</div>
      <template v-else-if="hubQuery.trim()">
        <section class="skills-hub-results">
          <h2>Search results <span class="muted">({{ hubResults.length }})</span></h2>
          <div v-if="!hubResults.length && !hubSearchError" class="panel skills-state">No matching skills found.</div>
          <article v-for="skill in hubResults" :key="skill.identifier || skill.name" class="panel hub-skill-card">
            <button class="hub-skill-info" type="button" @click="openHubSkill(skill)">
              <strong>{{ skill.name }}</strong>
              <small class="muted">{{ skill.category || "Uncategorized" }} · {{ skill.source || "Unknown source" }}</small>
              <span class="muted">{{ skill.description || "No description available." }}</span>
              <small v-if="skill.trust_level" class="muted">Trust: {{ skill.trust_level }}</small>
            </button>
            <button class="primary-button" type="button" :disabled="hubInstallingName === skill.name" @click="installHubSkill(skill)">{{ hubInstallingName === skill.name ? "Installing…" : "Install" }}</button>
          </article>
        </section>
      </template>
      <template v-else>
        <section class="skills-hub-results">
          <h2>Featured skills</h2>
          <div v-if="!hubFeatured.length && !hubSourcesLoading" class="panel skills-state">No featured skills are available from the configured sources.</div>
          <article v-for="skill in hubFeatured" :key="skill.identifier || skill.name" class="panel hub-skill-card">
            <button class="hub-skill-info" type="button" @click="openHubSkill(skill)">
              <strong>{{ skill.name }}</strong>
              <small class="muted">{{ skill.category || "Uncategorized" }} · {{ skill.source || "Unknown source" }}</small>
              <span class="muted">{{ skill.description || "No description available." }}</span>
            </button>
            <button class="primary-button" type="button" :disabled="hubInstallingName === skill.name" @click="installHubSkill(skill)">{{ hubInstallingName === skill.name ? "Installing…" : "Install" }}</button>
          </article>
        </section>
      </template>
    </template>

    <div v-if="selectedHubSkill" class="skills-overlay" @click.self="closeHubSkill">
      <section class="panel skills-dialog hub-skill-dialog" role="dialog" aria-modal="true" :aria-label="selectedHubSkill.name + ' Hub details'">
        <header class="skills-dialog-heading"><div><h2>{{ selectedHubSkill.name }}</h2><p class="muted">{{ selectedHubSkill.category || "Uncategorized" }} · {{ selectedHubSkill.source || "Unknown source" }}<span v-if="selectedHubSkill.trust_level"> · Trust: {{ selectedHubSkill.trust_level }}</span></p></div><button class="control" type="button" @click="closeHubSkill">Close</button></header>
        <p>{{ selectedHubSkill.description || "No description available." }}</p>
        <div v-if="hubPreviewLoading" class="skills-state">Loading full SKILL.md preview…</div>
        <p v-if="hubPreviewError" class="skills-error" role="alert">{{ hubPreviewError }}</p>
        <pre v-if="hubPreviewContent" class="hub-preview-content">{{ hubPreviewContent }}</pre>
        <div v-if="selectedHubSkill.tags?.length" class="hub-tag-list"><span v-for="tag in selectedHubSkill.tags" :key="tag" class="skills-chip">{{ tag }}</span></div>
        <section v-if="selectedHubSkill.identifier" class="hub-scan-section">
          <div class="skills-dialog-actions"><button class="control" type="button" :disabled="hubScanLoading" @click="scanSelectedHubSkill">{{ hubScanLoading ? "Scanning…" : "Run security scan" }}</button><span class="muted">Scan result is advisory; the server remains authoritative during installation.</span></div>
          <div v-if="hubScanError" class="skills-error" role="alert">{{ hubScanError }}</div>
          <div v-if="hubScan" class="hub-scan-result">
            <div class="hub-scan-header"><strong :data-tone="scanVerdictTone(hubScan.verdict)">{{ (hubScan.verdict || "unknown").toUpperCase() }}</strong><span class="skills-chip" :data-tone="scanTone(hubScan.policy)">{{ hubScan.policy || "No policy" }}</span></div>
            <p>{{ hubScan.summary || hubScan.policy_reason || "No scan summary provided." }}</p>
            <p v-if="hubScan.policy_reason" class="muted">{{ hubScan.policy_reason }}</p>
            <div class="hub-severity-list"><template v-for="severity in ['critical','high','medium','low']" :key="severity"><span v-if="hubScan.severity_counts[severity]">{{ hubScan.severity_counts[severity] }} {{ severity }}</span></template></div>
            <article v-for="(finding, index) in hubScan.findings" :key="index" class="hub-finding">
              <div><strong :data-tone="scanTone(finding.severity)">{{ finding.severity }}</strong> · {{ finding.category }}<code v-if="finding.file">{{ finding.file }}<span v-if="finding.line">:{{ finding.line }}</span></code></div>
              <p>{{ finding.description }}</p>
            </article>
            <p v-if="!hubScan.findings.length" class="muted">No findings reported.</p>
          </div>
        </section>
        <footer class="skills-dialog-actions"><button class="primary-button" type="button" :disabled="hubInstallingName === selectedHubSkill.name" @click="installHubSkill(selectedHubSkill)">{{ hubInstallingName === selectedHubSkill.name ? "Installing…" : "Install skill" }}</button></footer>
      </section>
    </div>

    <div v-if="selectedSkill" class="skills-overlay" @click.self="selectedSkillName = ''">
      <section class="panel skills-dialog" role="dialog" aria-modal="true" :aria-label="selectedSkill.name + ' details'">
        <header class="skills-dialog-heading"><div><h2>{{ selectedSkill.name }}</h2><p class="muted">{{ selectedSkill.description || "No description provided." }}</p></div><button class="control" type="button" @click="selectedSkillName = ''">Close</button></header>
        <dl class="skill-detail-list">
          <div><dt>Source</dt><dd>{{ selectedSkill.source || "Unknown" }}</dd></div>
          <div><dt>Category</dt><dd>{{ selectedSkill.category || "—" }}</dd></div>
          <div><dt>State</dt><dd>{{ selectedSkill.enabled ? "Enabled" : "Disabled" }}</dd></div>
          <div><dt>Pinned</dt><dd>{{ selectedSkill.pinned == null ? "Unknown" : selectedSkill.pinned ? "Yes" : "No" }}</dd></div>
          <div><dt>Lock</dt><dd>{{ selectedSkill.locked == null ? "Not reported" : selectedSkill.locked ? "Locked" : "Unlocked" }}</dd></div>
        </dl>
        <div v-if="selectedSkill.linked_files?.length" class="skill-linked-files"><strong>Linked files</strong><code v-for="file in selectedSkill.linked_files" :key="file">{{ file }}</code></div>
        <div class="skills-dialog-actions"><button class="control" type="button" :disabled="lockingSkillName === selectedSkill.name" @click="toggleLock(selectedSkill)">{{ lockingSkillName === selectedSkill.name ? "Saving…" : selectedSkill.locked ? "Unlock skill" : "Lock skill" }}</button><button class="primary-button" type="button" @click="openEditor(selectedSkill.name)">Edit content</button></div>
      </section>
    </div>

    <div v-if="editorSkillName" class="skills-overlay" @click.self="requestCloseEditor">
      <section class="panel skills-editor" role="dialog" aria-modal="true" :aria-label="'Edit ' + editorSkillName">
        <header class="skills-dialog-heading"><div><h2>Edit {{ editorSkillName }}</h2><p class="muted">Edit the complete skill content (SKILL.md)</p></div><button class="control" type="button" :disabled="savingContent" @click="requestCloseEditor">Close</button></header>
        <div v-if="loadingContent" class="skills-state">Loading skill content…</div>
        <div v-else-if="editorError && !originalContent" class="skills-error" role="alert">{{ editorError }}</div>
        <template v-else>
          <textarea v-model="editorContent" class="field-input skills-editor-text" spellcheck="false" :disabled="savingContent" placeholder="Skill content…" />
          <p v-if="editorError" class="skills-error" role="alert">{{ editorError }}</p>
          <footer class="skills-editor-footer"><span class="muted">{{ editorDirty ? "Unsaved changes" : "No unsaved changes" }}</span><button class="primary-button" type="button" :disabled="savingContent || !editorDirty" @click="saveEditor">{{ savingContent ? "Saving…" : "Save changes" }}</button></footer>
        </template>
      </section>
    </div>

    <div v-if="showDiscardConfirm" class="skills-overlay">
      <section class="panel skills-confirm" role="dialog" aria-modal="true"><h2>Discard changes?</h2><p class="muted">Your unsaved skill edits will be lost.</p><div class="skills-dialog-actions"><button class="control" type="button" @click="showDiscardConfirm = false">Keep editing</button><button class="danger-control" type="button" @click="showDiscardConfirm = false; editorSkillName = ''">Discard</button></div></section>
    </div>

    <div v-if="uninstallTarget" class="skills-overlay">
      <section class="panel skills-confirm" role="dialog" aria-modal="true"><h2>Uninstall {{ uninstallTarget }}?</h2><p class="muted">This removes the hub-installed skill from the active profile.</p><div class="skills-dialog-actions"><button class="control" type="button" :disabled="uninstalling" @click="uninstallTarget = ''">Cancel</button><button class="danger-control" type="button" :disabled="uninstalling" @click="confirmUninstall">{{ uninstalling ? "Uninstalling…" : "Confirm uninstall" }}</button></div></section>
    </div>
  </section>
</template>

<style scoped>
.skills-page { display: grid; gap: 14px; }
.skills-heading, .skills-filter-footer, .skill-card-title, .skill-card-meta, .skill-card-actions, .skills-dialog-heading, .skills-dialog-actions, .skills-editor-footer { display: flex; align-items: center; justify-content: space-between; gap: 10px; }
.skills-heading h1 { margin: 0 0 6px; }
.skills-heading p { margin: 0; }
.skills-filter-panel { display: grid; gap: 10px; }
.skills-search { display: grid; gap: 6px; }
.skills-search span { color: var(--md-sys-color-on-surface-variant); font-size: 12px; }
.skills-filter-row { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
.skills-filter-row > .muted { min-width: 58px; font-size: 11px; }
.skills-chip { padding: 6px 10px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); cursor: pointer; font-size: 11px; }
.skills-chip[aria-pressed="true"] { border-color: transparent; background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.skills-filter-footer { justify-content: flex-start; font-size: 11px; }
.text-control { border: 0; padding: 0; background: none; color: var(--md-sys-color-primary); cursor: pointer; }
.skills-list { display: grid; gap: 10px; }
.skill-card { display: grid; gap: 12px; }
.skill-card-main { min-width: 0; cursor: pointer; }
.skill-card-title { justify-content: flex-start; flex-wrap: wrap; }
.skill-card-title strong { font-size: 15px; }
.skill-card-main p { margin: 6px 0; }
.skill-source, .skill-state, .skill-locked { display: inline-flex; padding: 3px 8px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: 10px; text-transform: capitalize; }
.skill-state[data-enabled="true"] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.skill-locked { background: var(--md-sys-color-error-container); color: var(--md-sys-color-on-error-container); }
.skill-card-meta { justify-content: flex-start; font-size: 11px; }
.skill-card-actions { justify-content: flex-start; flex-wrap: wrap; border-top: 1px solid var(--md-sys-color-outline-variant); padding-top: 10px; }
.skill-toggle { display: flex; align-items: center; gap: 6px; margin-inline-end: auto; font-size: 12px; }
.skill-toggle input { width: 18px; height: 18px; accent-color: var(--md-sys-color-primary); }
.danger-control { border: 1px solid var(--md-sys-color-error); border-radius: 999px; padding: 8px 13px; background: transparent; color: var(--md-sys-color-error); cursor: pointer; }
.skills-footnote { margin: 0; font-size: 11px; }
.skills-state { padding: 24px; display: grid; gap: 8px; justify-items: center; text-align: center; }
.skills-state h2, .skills-state p { margin: 0; }
.skills-notice { margin: 0; color: var(--md-sys-color-on-surface-variant); }
.skills-error { color: var(--hermes-status-error); }
.skills-overlay { position: fixed; inset: 0; z-index: 60; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 48%); }
.skills-dialog, .skills-editor, .skills-confirm { width: min(680px, 100%); max-height: 90vh; overflow: auto; display: grid; gap: 14px; }
.skills-confirm { width: min(420px,100%); }
.skills-dialog-heading { align-items: flex-start; }
.skills-dialog-heading h2 { margin: 0 0 4px; }
.skills-dialog-heading p { margin: 0; }
.skill-detail-list { display: grid; gap: 8px; margin: 0; }
.skill-detail-list > div { display: flex; justify-content: space-between; gap: 12px; padding-bottom: 8px; border-bottom: 1px solid var(--md-sys-color-outline-variant); }
.skill-detail-list dt { color: var(--md-sys-color-on-surface-variant); }
.skill-detail-list dd { margin: 0; text-align: end; }
.skill-linked-files { display: grid; gap: 6px; }
.skill-linked-files code { padding: 6px 8px; border-radius: 6px; background: var(--md-sys-color-surface-container-high); overflow-wrap: anywhere; }
.skills-dialog-actions { justify-content: flex-start; flex-wrap: wrap; }
.skills-editor-text { min-height: 48vh; resize: vertical; font-family: var(--hermes-font-mono); font-size: 12px; line-height: 1.5; white-space: pre; }
.skills-editor-footer { justify-content: space-between; }

.skills-heading-actions { display: flex; flex-wrap: wrap; gap: 8px; }
.skills-mode-tabs { display: flex; gap: 8px; }
.hub-search-panel { display: grid; gap: 10px; }
.hub-search-actions { display: flex; gap: 8px; }
.hub-sources { display: grid; gap: 8px; }
.hub-source-list, .hub-tag-list, .hub-severity-list { display: flex; flex-wrap: wrap; gap: 6px; }
.hub-source-chip { display: inline-flex; align-items: center; gap: 6px; padding: 5px 9px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: 11px; }
.hub-source-chip small { font-size: 9px; }
.hub-source-chip[data-tone="warning"] { color: var(--hermes-status-warning); }
.hub-source-chip[data-tone="error"] { color: var(--hermes-status-error); }
.skills-hub-results { display: grid; gap: 10px; }
.skills-hub-results h2 { margin: 0; font-size: var(--md-sys-typescale-title-medium-font-size); }
.hub-skill-card { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.hub-skill-info { display: grid; flex: 1; min-width: 0; gap: 4px; border: 0; padding: 0; background: none; color: inherit; text-align: start; cursor: pointer; }
.hub-skill-info strong { font-size: 14px; }
.hub-skill-info span { font-size: 12px; }
.hub-skill-info small { font-size: 10px; }
.hub-skill-dialog { width: min(760px,100%); }
.hub-preview-content { max-height: 42vh; overflow: auto; margin: 0; padding: 12px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface); white-space: pre-wrap; overflow-wrap: anywhere; font-family: var(--hermes-font-mono); font-size: 11px; line-height: 1.5; }
.hub-scan-section { display: grid; gap: 10px; }
.hub-scan-section .skills-dialog-actions { justify-content: flex-start; flex-wrap: wrap; }
.hub-scan-section .skills-dialog-actions .muted { font-size: 10px; }
.hub-scan-result { display: grid; gap: 8px; padding: 12px; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-medium); }
.hub-scan-result p { margin: 0; font-size: 12px; }
.hub-scan-header { display: flex; align-items: center; gap: 8px; }
.hub-scan-header strong, .hub-finding strong { color: var(--md-sys-color-on-surface); }
.hub-scan-header strong[data-tone="success"], .hub-finding strong[data-tone="success"] { color: var(--hermes-status-success); }
.hub-scan-header strong[data-tone="warning"], .hub-finding strong[data-tone="warning"] { color: var(--hermes-status-warning); }
.hub-scan-header strong[data-tone="error"], .hub-finding strong[data-tone="error"] { color: var(--hermes-status-error); }
.hub-scan-header .skills-chip[data-tone="success"] { color: var(--hermes-status-success); }
.hub-scan-header .skills-chip[data-tone="warning"] { color: var(--hermes-status-warning); }
.hub-scan-header .skills-chip[data-tone="error"] { color: var(--hermes-status-error); }
.hub-severity-list span { padding: 3px 7px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface-variant); font-size: 10px; }
.hub-finding { display: grid; gap: 5px; padding-top: 8px; border-top: 1px solid var(--md-sys-color-outline-variant); }
.hub-finding > div { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; font-size: 11px; }
.hub-finding code { color: var(--md-sys-color-on-surface-variant); font-size: 10px; overflow-wrap: anywhere; }
.hub-finding p { margin: 0; }
@media (max-width: 600px) { .hub-skill-card { align-items: flex-start; flex-direction: column; } .hub-skill-card > button:last-child { align-self: flex-end; } .skills-heading-actions { flex-direction: column; align-items: flex-end; } }

@media (max-width: 600px) { .skills-heading { align-items: flex-start; } .skill-card-actions { gap: 8px; } .skills-dialog-heading { flex-direction: column; } }
</style>
