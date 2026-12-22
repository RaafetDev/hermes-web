<script setup lang="ts">
import { computed, onMounted, ref, watch } from "vue";
import {
  validateProfileName,
  type CreateProfileRequest,
  type HubSkill,
  type McpServerConfigInput,
  type ModelProvider,
  type ProfileInfo,
  type Skill
} from "@hermes-web/shared/types";
import type { HermesProfileService } from "../../services/profiles/profileService";
import type { HermesModelService } from "../../services/models/modelService";
import type { HermesSkillsService } from "../../services/skills/skillsService";
import { getProfileBuilderMessage, type ProfileBuilderLocale, type ProfileBuilderMessage } from "./profileBuilderLocale";

const props = defineProps<{
  service: HermesProfileService;
  modelService: HermesModelService | null;
  skillsService: HermesSkillsService | null;
  locale?: ProfileBuilderLocale;
}>();
function t(key: ProfileBuilderMessage): string { return getProfileBuilderMessage(props.locale ?? "en", key); }
function countText(key: "selectedInstalledSkills" | "hubAdditions", count: number): string { return t(key).replace("{count}", String(count)); }
const emit = defineEmits<{ cancel: []; created: [name: string] }>();

const step = ref(1);
const name = ref("");
const description = ref("");
const selectedProvider = ref("");
const selectedModel = ref("");
const useDefaultSkills = ref(true);
const selectedSkills = ref<string[]>([]);
const addedHubSkills = ref<string[]>([]);
const hubSearchQuery = ref("");
const hubSearchResults = ref<HubSkill[]>([]);
const searchingHub = ref(false);
const mcpServers = ref<McpServerConfigInput[]>([]);
const mcpName = ref("");
const mcpTransport = ref<"stdio" | "sse">("sse");
const mcpCommand = ref("");
const mcpArgs = ref("");
const mcpUrl = ref("");
const modelProviders = ref<ModelProvider[]>([]);
const availableSkills = ref<Skill[]>([]);
const loadingData = ref(true);
const busy = ref(false);
const error = ref("");
let loadGeneration = 0;

const nameError = computed(() => name.value.trim() ? validateProfileName(name.value.trim()) : null);
const provider = computed(() => modelProviders.value.find(item => item.slug === selectedProvider.value) ?? null);
const modelOptions = computed(() => provider.value?.models ?? []);
const currentStepLabel = computed(() => [
  t("identityStep"), t("modelStep"), t("skillsStep"), t("mcpStep"), t("reviewStep")
][step.value - 1] ?? t("reviewStep"));

async function loadBuilderData(): Promise<void> {
  const generation = ++loadGeneration;
  const modelService = props.modelService;
  const skillsService = props.skillsService;
  loadingData.value = true;
  error.value = "";
  if (!modelService || !skillsService) {
    loadingData.value = false;
    error.value = t("modelSkillsUnavailable");
    return;
  }
  try {
    const [models, skills] = await Promise.all([
      modelService.getModelOptions(),
      skillsService.getSkills()
    ]);
    if (generation !== loadGeneration || modelService !== props.modelService || skillsService !== props.skillsService) return;
    modelProviders.value = models.providers;
    availableSkills.value = skills;
  } catch (cause) {
    if (generation === loadGeneration) error.value = cause instanceof Error ? cause.message : t("builderLoadFailed");
  } finally {
    if (generation === loadGeneration) loadingData.value = false;
  }
}

onMounted(() => void loadBuilderData());
watch(() => [props.modelService, props.skillsService], () => void loadBuilderData());

async function searchHubSkills(): Promise<void> {
  const query = hubSearchQuery.value.trim();
  if (!query || !props.skillsService || searchingHub.value) return;
  searchingHub.value = true;
  error.value = "";
  try {
    const response = await props.skillsService.searchHub(query);
    hubSearchResults.value = response.results;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t("hubSearchFailed");
  } finally {
    searchingHub.value = false;
  }
}

function addHubSkill(skill: HubSkill): void {
  const identifier = skill.identifier?.trim() || skill.name.trim();
  if (identifier && !addedHubSkills.value.includes(identifier)) {
    addedHubSkills.value = [...addedHubSkills.value, identifier];
  }
}
function removeHubSkill(identifier: string): void {
  addedHubSkills.value = addedHubSkills.value.filter(item => item !== identifier);
}
function toggleSkill(skillName: string): void {
  selectedSkills.value = selectedSkills.value.includes(skillName)
    ? selectedSkills.value.filter(item => item !== skillName)
    : [...selectedSkills.value, skillName];
}

function addMcpServer(): void {
  const serverName = mcpName.value.trim();
  if (!serverName) { error.value = t("mcpNameRequired"); return; }
  const config: McpServerConfigInput = {
    name: serverName,
    transport: mcpTransport.value,
    url: mcpTransport.value === "stdio" ? null : mcpUrl.value.trim() || null,
    command: mcpTransport.value === "stdio" ? mcpCommand.value.trim() || null : null,
    args: mcpTransport.value === "stdio" && mcpArgs.value.trim()
      ? mcpArgs.value.split(",").map(argument => argument.trim()).filter(Boolean)
      : null
  };
  if (mcpTransport.value === "stdio" && !config.command) {
    error.value = t("stdioCommandRequired");
    return;
  }
  if (mcpTransport.value !== "stdio" && !config.url) {
    error.value = t("sseUrlRequired");
    return;
  }
  mcpServers.value = [...mcpServers.value, config];
  mcpName.value = "";
  mcpCommand.value = "";
  mcpArgs.value = "";
  mcpUrl.value = "";
  error.value = "";
}
function removeMcpServer(nameToRemove: string): void {
  mcpServers.value = mcpServers.value.filter(server => server.name !== nameToRemove);
}

function nextStep(): void {
  error.value = "";
  if (step.value === 1) {
    if (!name.value.trim()) { error.value = t("nameRequired"); return; }
    if (nameError.value) { error.value = nameError.value; return; }
  }
  step.value = Math.min(5, step.value + 1);
}
function previousStep(): void {
  error.value = "";
  step.value = Math.max(1, step.value - 1);
}

async function createProfile(): Promise<void> {
  const profileName = name.value.trim();
  if (!profileName || nameError.value) {
    step.value = 1;
    error.value = nameError.value ?? t("nameRequired");
    return;
  }
  const body: CreateProfileRequest = {
    name: profileName,
    description: description.value.trim() || null,
    provider: selectedProvider.value || null,
    model: selectedModel.value || null,
    mcp_servers: mcpServers.value.length ? [...mcpServers.value] : null,
    keep_skills: !useDefaultSkills.value && selectedSkills.value.length ? [...selectedSkills.value] : null,
    hub_skills: addedHubSkills.value.length ? [...addedHubSkills.value] : null,
    no_skills: useDefaultSkills.value ? null : true
  };
  busy.value = true;
  error.value = "";
  let created = false;
  try {
    await props.service.createProfile(body);
    created = true;
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : t("createFailed");
  } finally {
    busy.value = false;
  }
  if (created) emit("created", profileName);
}
</script>

<template>
  <section class="profile-builder" role="dialog" aria-modal="true" aria-labelledby="profile-builder-title">
    <header class="profile-builder-heading">
      <div>
        <p class="profile-builder-kicker">{{ t("stepOf").replace("{step}", String(step)) }}</p>
        <h2 id="profile-builder-title">{{ t("title") }}</h2>
        <p class="muted">{{ currentStepLabel }}</p>
      </div>
      <button class="control" type="button" :disabled="busy" @click="emit('cancel')">{{ t("close") }}</button>
    </header>
    <div class="profile-builder-progress" aria-label="Profile setup progress">
      <span v-for="index in 5" :key="index" :class="{ active: index <= step }"></span>
    </div>

    <div v-if="loadingData" class="profile-builder-loading" role="status">{{ t("loading") }}</div>
    <template v-else>
      <p v-if="error" class="profiles-error" role="alert">{{ error }}</p>

      <div v-if="step === 1" class="profile-builder-step">
        <h3>{{ t("identity") }}</h3>
        <label class="field"><span class="field-label">{{ t("profileName") }}</span><input v-model="name" class="field-input" autocomplete="off" placeholder="my-agent-profile" /></label>
        <small v-if="nameError" class="profiles-error">{{ nameError }}</small>
        <label class="field"><span class="field-label">{{ t("description") }}</span><textarea v-model="description" class="field-input profile-textarea"  :placeholder="t('descriptionPlaceholder')"></textarea></label>
      </div>

      <div v-else-if="step === 2" class="profile-builder-step">
        <h3>{{ t("modelConfiguration") }}</h3>
        <label class="field"><span class="field-label">{{ t("provider") }}</span>
          <select v-model="selectedProvider" class="field-input" @change="selectedModel = ''">
            <option value="">{{ t("defaultProvider") }}</option>
            <option v-for="item in modelProviders" :key="item.slug" :value="item.slug">{{ item.name }}{{ item.authenticated === false ? t("notAuthenticated") : "" }}</option>
          </select>
        </label>
        <label class="field"><span class="field-label">{{ t("model") }}</span>
          <select v-model="selectedModel" class="field-input" :disabled="!selectedProvider">
            <option value="">{{ t("defaultModel") }}</option>
            <option v-for="modelName in modelOptions" :key="modelName" :value="modelName">{{ modelName }}</option>
          </select>
        </label>
        <p v-if="provider?.warning" class="muted">{{ provider.warning }}</p>
      </div>

      <div v-else-if="step === 3" class="profile-builder-step">
        <h3>{{ t("skills") }}</h3>
        <label class="profile-builder-toggle"><input v-model="useDefaultSkills" type="checkbox" /> {{ t("keepDefaultSkills") }}</label>
        <template v-if="useDefaultSkills">
          <form class="profile-builder-inline" @submit.prevent="searchHubSkills">
            <input v-model="hubSearchQuery" class="field-input"  :placeholder="t('searchHubPlaceholder')" aria-label="Search Hermes Hub skills" />
            <button class="control" type="submit" :disabled="searchingHub || !hubSearchQuery.trim()">{{ searchingHub ? t("searching") : t("search") }}</button>
          </form>
          <ul class="profile-builder-list">
            <li v-for="skill in hubSearchResults" :key="skill.identifier || skill.name">
              <div><strong>{{ skill.name }}</strong><small class="muted">{{ skill.description || skill.source || t("hubSkillFallback") }}</small></div>
              <button class="control" type="button" :disabled="addedHubSkills.includes(skill.identifier || skill.name)" @click="addHubSkill(skill)">
                {{ addedHubSkills.includes(skill.identifier || skill.name) ? t("added") : t("add") }}
              </button>
            </li>
          </ul>
          <div v-if="addedHubSkills.length" class="profile-builder-chips">
            <span v-for="identifier in addedHubSkills" :key="identifier">{{ identifier }} <button type="button" :aria-label="t('remove') + ' ' + identifier" @click="removeHubSkill(identifier)">×</button></span>
          </div>
        </template>
        <template v-else>
          <p class="muted">{{ t("installedSkillsPrompt") }}</p>
          <ul class="profile-builder-list">
            <li v-for="skill in availableSkills" :key="skill.name">
              <label><input type="checkbox" :checked="selectedSkills.includes(skill.name)" @change="toggleSkill(skill.name)" /> <span><strong>{{ skill.name }}</strong><small class="muted">{{ skill.description || skill.category || t("installedSkillFallback") }}</small></span></label>
            </li>
          </ul>
        </template>
      </div>

      <div v-else-if="step === 4" class="profile-builder-step">
        <h3>{{ t("mcpServers") }}</h3>
        <p class="muted">{{ t("attachMcp") }}</p>
        <div class="profile-builder-mcp-form">
          <label class="field"><span class="field-label">{{ t("name") }}</span><input v-model="mcpName" class="field-input" placeholder="my-server" /></label>
          <label class="field"><span class="field-label">{{ t("transport") }}</span><select v-model="mcpTransport" class="field-input"><option value="stdio">stdio</option><option value="sse">SSE</option></select></label>
          <template v-if="mcpTransport === 'stdio'">
            <label class="field"><span class="field-label">{{ t("command") }}</span><input v-model="mcpCommand" class="field-input" placeholder="npx" /></label>
            <label class="field"><span class="field-label">{{ t("arguments") }}</span><input v-model="mcpArgs" class="field-input" placeholder="-y, package-name" /></label>
          </template>
          <label v-else class="field"><span class="field-label">{{ t("url") }}</span><input v-model="mcpUrl" class="field-input" type="url" placeholder="https://example.com/mcp" /></label>
          <button class="control" type="button" @click="addMcpServer">{{ t("addMcpServer") }}</button>
        </div>
        <ul class="profile-builder-list">
          <li v-for="server in mcpServers" :key="server.name">
            <div><strong>{{ server.name }}</strong><small class="muted">{{ server.transport }} · {{ server.url || server.command }}</small></div>
            <button class="control" type="button" @click="removeMcpServer(server.name)">{{ t("remove") }}</button>
          </li>
        </ul>
      </div>

      <div v-else class="profile-builder-step">
        <h3>{{ t("review") }}</h3>
        <dl class="profile-builder-review">
          <dt>{{ t("name") }}</dt><dd>{{ name }}</dd>
          <dt>{{ t("description") }}</dt><dd>{{ description || t("none") }}</dd>
          <dt>Model</dt><dd>{{ selectedProvider || t("defaultProviderReview") }} / {{ selectedModel || t("defaultModelReview") }}</dd>
          <dt>Skills</dt><dd>{{ useDefaultSkills ? t("defaultSkills") : countText("selectedInstalledSkills", selectedSkills.length) }} · {{ countText("hubAdditions", addedHubSkills.length) }}</dd>
          <dt>MCP servers</dt><dd>{{ mcpServers.length }}</dd>
        </dl>
      </div>
    </template>

    <footer class="profile-builder-footer">
      <button class="control" type="button" :disabled="busy || loadingData" @click="step === 1 ? emit('cancel') : previousStep()">{{ step === 1 ? t("cancel") : t("back") }}</button>
      <button v-if="step < 5" class="primary-button" type="button" :disabled="busy || loadingData || (step === 1 && (!name.trim() || !!nameError))" @click="nextStep">{{ t("next") }}</button>
      <button v-else class="primary-button" type="button" :disabled="busy || loadingData" @click="createProfile">{{ busy ? t("creating") : t("createProfile") }}</button>
    </footer>
  </section>
</template>

<style scoped>
.profile-builder{width:min(760px,100%);max-height:min(90vh,900px);overflow:auto;display:grid;gap:16px;padding:24px;border:1px solid var(--md-sys-color-outline-variant);border-radius:24px;background:var(--md-sys-color-surface);box-shadow:0 18px 56px #0003}.profile-builder-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px}.profile-builder-heading h2,.profile-builder-step h3{margin:0}.profile-builder-kicker{margin:0 0 4px;color:var(--md-sys-color-primary);font-weight:700}.profile-builder-heading .muted{margin:4px 0 0}.profile-builder-progress{display:grid;grid-template-columns:repeat(5,minmax(0,1fr));gap:6px}.profile-builder-progress span{height:5px;border-radius:6px;background:var(--md-sys-color-surface-container-high)}.profile-builder-progress span.active{background:var(--md-sys-color-primary)}.profile-builder-loading{min-height:280px;display:grid;place-items:center;color:var(--md-sys-color-on-surface-variant)}.profile-builder-step{display:grid;align-content:start;gap:14px;min-height:280px}.profile-builder-inline{display:flex;gap:8px}.profile-builder-inline .field-input{flex:1;min-width:0}.profile-builder-list{display:grid;gap:8px;margin:0;padding:0;list-style:none;max-height:260px;overflow:auto}.profile-builder-list li{display:flex;align-items:center;justify-content:space-between;gap:12px;padding:10px;border:1px solid var(--md-sys-color-outline-variant);border-radius:12px}.profile-builder-list li>div,.profile-builder-list label span{display:grid;gap:3px;min-width:0}.profile-builder-list label{display:flex;align-items:flex-start;gap:8px;min-width:0}.profile-builder-list small{overflow-wrap:anywhere}.profile-builder-toggle{display:flex;align-items:center;gap:8px}.profile-builder-chips{display:flex;gap:8px;flex-wrap:wrap}.profile-builder-chips span{display:inline-flex;align-items:center;gap:6px;padding:5px 9px;border-radius:999px;background:var(--md-sys-color-secondary-container)}.profile-builder-chips button{border:0;background:transparent;color:inherit;cursor:pointer}.profile-builder-mcp-form{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:10px}.profile-builder-mcp-form>.control{justify-self:start}.profile-builder-review{display:grid;grid-template-columns:minmax(100px,150px) minmax(0,1fr);gap:10px;margin:0}.profile-builder-review dt{color:var(--md-sys-color-on-surface-variant)}.profile-builder-review dd{margin:0;overflow-wrap:anywhere}.profile-builder-footer{display:flex;justify-content:space-between;gap:10px;padding-top:12px;border-top:1px solid var(--md-sys-color-outline-variant)}@media(max-width:600px){.profile-builder{padding:16px;border-radius:18px}.profile-builder-mcp-form{grid-template-columns:1fr}.profile-builder-review{grid-template-columns:1fr;gap:4px}.profile-builder-review dd{margin-bottom:8px}.profile-builder-inline{flex-direction:column}}
</style>
