<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { HermesModelsService } from "../../services/models/modelsService";
import type { HermesProfileService } from "../../services/profiles/profileService";
import {
  normalizeMoaConfig, mergeModelInfoCapabilities,
  type ModelProvider, type ModelCapabilities, type ModelInfoResponse, type AuxiliaryTaskAssignment,
  type AuxiliaryModelsResponse, type MoaConfigResponse, type PinnedModel, type ProfileInfo
} from "@hermes-web/shared/types";

const props = defineProps<{
  service: HermesModelsService;
  profilesService: HermesProfileService;
  activeProfileId: string;
  serverUrl: string;
}>();

const providers = ref<ModelProvider[]>([]);
const activeProfile = ref<ProfileInfo | null>(null);
const modelInfo = ref<ModelInfoResponse | null>(null);
const auxiliary = ref<AuxiliaryModelsResponse | null>(null);
const moaConfig = ref<MoaConfigResponse | null>(null);
const pinnedModels = ref<PinnedModel[]>([]);
const loading = ref(false);
const catalogLoading = ref(false);
const error = ref("");
const notice = ref("");
const search = ref("");
const pickerSearch = ref("");
const expandedProvider = ref<string | null>(null);
const mainPickerOpen = ref(false);
const auxDialogOpen = ref(false);
const auxPickerTask = ref("");
const auxPickerOpen = ref(false);
const modelBusy = ref(false);
const expensiveConfirm = ref<{ provider: string; model: string; message: string } | null>(null);
const moaDialogOpen = ref(false);
const moaJson = ref("");
const moaJsonError = ref("");
let generation = 0;

const auxiliaryTaskInfo = [
  { key: "vision", label: "Vision", hint: "image/video analysis" },
  { key: "session_search", label: "Session search", hint: "past conversation search" },
  { key: "summarizer", label: "Compression", hint: "context compression" },
  { key: "code_exec", label: "Code execution", hint: "runtime for code blocks" },
  { key: "computer_use", label: "Computer use", hint: "desktop/browser automation" },
  { key: "web_search", label: "Web search", hint: "live search queries" }
] as const;

const activeMain = computed(() => auxiliary.value?.main ?? { provider: "", model: "" });
const auxiliaryOverrides = computed(() => (auxiliary.value?.tasks ?? []).filter(task => task.provider.trim() !== "" && task.provider !== "auto").length);
const moaSummary = computed(() => moaConfig.value
  ? `${moaConfig.value.reference_models.length} ref · ${moaConfig.value.aggregator.provider}/${shortModel(moaConfig.value.aggregator.model)}`
  : "not loaded");
const filteredProviders = computed(() => {
  const q = search.value.trim().toLowerCase();
  if (!q) return providers.value;
  return providers.value.filter(provider =>
    provider.name.toLowerCase().includes(q) ||
    provider.slug.toLowerCase().includes(q) ||
    (provider.models ?? []).some(model => model.toLowerCase().includes(q))
  );
});
const filteredPinned = computed(() => {
  const q = search.value.trim().toLowerCase();
  return pinnedModels.value.filter(pin => !q || pin.modelName.toLowerCase().includes(q) || pin.providerSlug.toLowerCase().includes(q));
});
const pickerProviders = computed(() => {
  const q = pickerSearch.value.trim().toLowerCase();
  if (!q) return providers.value;
  return providers.value.map(provider => ({
    ...provider,
    models: (provider.models ?? []).filter(model => model.toLowerCase().includes(q) || provider.name.toLowerCase().includes(q))
  })).filter(provider => (provider.models?.length ?? 0) > 0);
});
const profileStorageKey = computed(() => `hermes:pinned-models:${props.serverUrl}:${props.activeProfileId || "default"}`);

function shortModel(model: string): string {
  const parts = model.split("/");
  return parts[parts.length - 1] || model || "unset";
}
function contextLabel(value: number | null | undefined): string {
  if (value == null || value <= 0) return "—";
  return value >= 1_000_000 ? (value / 1_000_000).toFixed(1) + "M" : value >= 1000 ? Math.round(value / 1000) + "K" : String(value);
}
function resetLabel(value: string | null | undefined): string {
  if (!value) return "";
  const parsed = Date.parse(value);
  return Number.isFinite(parsed) ? "Resets " + new Date(parsed).toLocaleString() : value;
}
function modelCapabilities(provider: ModelProvider, model: string): ModelCapabilities | null {
  return provider.capabilities?.[model] ?? null;
}
function isPinned(provider: string, model: string): boolean {
  return pinnedModels.value.some(pin => pin.providerSlug === provider && pin.modelName === model);
}
function loadPinned(): void {
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(profileStorageKey.value) ?? "[]");
    pinnedModels.value = Array.isArray(parsed) ? parsed.filter((item): item is PinnedModel =>
      typeof item === "object" && item !== null &&
      typeof (item as PinnedModel).providerSlug === "string" &&
      typeof (item as PinnedModel).modelName === "string"
    ).slice(0, 15) : [];
  } catch { pinnedModels.value = []; }
}
function savePinned(): void {
  try { localStorage.setItem(profileStorageKey.value, JSON.stringify(pinnedModels.value)); }
  catch { notice.value = "Pinned models could not be saved in this browser."; }
}
function togglePin(provider: string, model: string): void {
  const index = pinnedModels.value.findIndex(pin => pin.providerSlug === provider && pin.modelName === model);
  if (index >= 0) pinnedModels.value = pinnedModels.value.filter((_, i) => i !== index);
  else if (pinnedModels.value.length >= 15) {
    notice.value = "You can pin up to 15 models.";
    return;
  } else pinnedModels.value = [...pinnedModels.value, { providerSlug: provider, modelName: model }];
  savePinned();
}
function clearNotice(): void { notice.value = ""; }
function onProviderToggle(event: Event, slug: string): void {
  const details = event.currentTarget as HTMLDetailsElement;
  if (details.open) expandedProvider.value = slug;
  else if (expandedProvider.value === slug) expandedProvider.value = null;
}


async function loadAll(refresh = false): Promise<void> {
  const current = ++generation;
  loading.value = true;
  catalogLoading.value = true;
  error.value = "";
  const [profilesResult, auxiliaryResult, moaResult, infoResult, optionsResult] = await Promise.allSettled([
    props.profilesService.getProfiles(),
    props.service.getAuxiliaryModels(),
    props.service.getMoaConfig(),
    props.service.getModelInfo(props.activeProfileId),
    props.service.getModelOptions(refresh)
  ]);
  if (current !== generation) return;
  if (profilesResult.status === "fulfilled") {
    activeProfile.value = profilesResult.value.profiles.find(profile => profile.name === props.activeProfileId) ?? null;
  }
  if (auxiliaryResult.status === "fulfilled") auxiliary.value = auxiliaryResult.value;
  if (moaResult.status === "fulfilled") {
    moaConfig.value = moaResult.value;
    moaJson.value = JSON.stringify(moaResult.value, null, 2);
  }
  if (infoResult.status === "fulfilled") modelInfo.value = infoResult.value;
  if (optionsResult.status === "fulfilled") {
    providers.value = optionsResult.value.providers;
    if (modelInfo.value) {
      providers.value = mergeModelInfoCapabilities(providers.value, modelInfo.value);
    }
  } else if (!providers.value.length && !activeMain.value.provider) {
    error.value = optionsResult.reason instanceof Error ? optionsResult.reason.message : "Could not load model options.";
  }
  loading.value = false;
  catalogLoading.value = false;
}
async function loadQuick(): Promise<void> {
  const current = ++generation;
  const [profilesResult, auxiliaryResult, infoResult] = await Promise.allSettled([
    props.profilesService.getProfiles(),
    props.service.getAuxiliaryModels(),
    props.service.getModelInfo(props.activeProfileId)
  ]);
  if (current !== generation) return;
  if (profilesResult.status === "fulfilled") {
    activeProfile.value = profilesResult.value.profiles.find(profile => profile.name === props.activeProfileId) ?? null;
  }
  if (auxiliaryResult.status === "fulfilled") auxiliary.value = auxiliaryResult.value;
  if (infoResult.status === "fulfilled") {
    modelInfo.value = infoResult.value;
    providers.value = mergeModelInfoCapabilities(providers.value, modelInfo.value);
  }
}
async function selectProfileModel(provider: string, model: string): Promise<void> {
  if (!activeProfile.value || modelBusy.value) return;
  modelBusy.value = true;
  error.value = "";
  try {
    await props.profilesService.updateProfileModel(activeProfile.value.name, { provider, model });
    activeProfile.value = { ...activeProfile.value, provider, model };
    notice.value = `Profile model set to ${provider} / ${model}`;
    await loadQuick();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not update the active profile model.";
  } finally { modelBusy.value = false; }
}
async function assignMainModel(provider: string, model: string, confirm = false): Promise<void> {
  if (modelBusy.value) return;
  modelBusy.value = true;
  error.value = "";
  try {
    const result = await props.service.setModelAssignment({
      scope: "main", provider, model,
      ...(confirm ? { confirm_expensive_model: true } : {})
    });
    if (result.confirm_required === true && !confirm) {
      expensiveConfirm.value = {
        provider, model,
        message: result.confirm_message ?? "This model may incur significant cost. Continue?"
      };
      return;
    }
    if (!result.ok) throw new Error(result.confirm_message ?? "The dashboard rejected the main model assignment.");
    mainPickerOpen.value = false;
    expensiveConfirm.value = null;
    notice.value = `Main model set to ${provider} / ${model}`;
    await loadQuick();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not set the main model.";
  } finally { modelBusy.value = false; }
}
async function confirmExpensiveModel(): Promise<void> {
  const pending = expensiveConfirm.value;
  if (!pending) return;
  expensiveConfirm.value = null;
  await assignMainModel(pending.provider, pending.model, true);
}
async function assignAuxiliaryModel(task: string, provider: string, model: string): Promise<void> {
  if (modelBusy.value) return;
  modelBusy.value = true;
  error.value = "";
  try {
    const result = await props.service.setModelAssignment({ scope: "auxiliary", task, provider, model });
    if (!result.ok) throw new Error("The dashboard rejected the auxiliary task assignment.");
    auxPickerOpen.value = false;
    auxPickerTask.value = "";
    auxDialogOpen.value = true;
    notice.value = `Auxiliary task ${task} set to ${provider} / ${model}`;
    await loadQuick();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not set the auxiliary task model.";
  } finally { modelBusy.value = false; }
}
async function resetAuxiliaryModels(): Promise<void> {
  if (modelBusy.value) return;
  modelBusy.value = true;
  error.value = "";
  try {
    const result = await props.service.setModelAssignment({ scope: "auxiliary", task: "__reset__", provider: "", model: "" });
    if (!result.ok) throw new Error("The dashboard rejected the auxiliary reset.");
    notice.value = "All auxiliary tasks reset to auto.";
    await loadQuick();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not reset auxiliary tasks.";
  } finally { modelBusy.value = false; }
}
function openMoaEditor(): void {
  if (!moaConfig.value) return;
  moaJson.value = JSON.stringify(moaConfig.value, null, 2);
  moaJsonError.value = "";
  moaDialogOpen.value = true;
}
async function saveMoaEditor(): Promise<void> {
  if (modelBusy.value) return;
  let config: MoaConfigResponse;
  try { config = normalizeMoaConfig(JSON.parse(moaJson.value)); }
  catch (cause) { moaJsonError.value = cause instanceof Error ? cause.message : "Invalid JSON."; return; }
  modelBusy.value = true;
  error.value = "";
  try {
    moaConfig.value = await props.service.saveMoaConfig(config);
    moaDialogOpen.value = false;
    notice.value = "MOA configuration saved.";
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not save MOA configuration.";
  } finally { modelBusy.value = false; }
}
function openMainPicker(): void { pickerSearch.value = ""; mainPickerOpen.value = true; }
function openAuxPicker(task: string): void { pickerSearch.value = ""; auxPickerTask.value = task; auxDialogOpen.value = false; auxPickerOpen.value = true; }
function closeModelPicker(): void {
  if (auxPickerOpen.value) { auxPickerOpen.value = false; auxPickerTask.value = ""; auxDialogOpen.value = true; }
  else mainPickerOpen.value = false;
}

watch(() => [props.service, props.profilesService, props.activeProfileId, props.serverUrl], () => {
  generation++;
  providers.value = [];
  auxiliary.value = null;
  moaConfig.value = null;
  modelInfo.value = null;
  activeProfile.value = null;
  loadPinned();
  void loadAll();
});
onMounted(() => { loadPinned(); void loadAll(); });
onUnmounted(() => { generation++; });
</script>

<template>
  <section class="models-page">
    <header class="models-heading">
      <div><h1>Models</h1><p class="muted">Provider catalog, profile model selection and runtime model routing.</p></div>
      <button class="control" type="button" :disabled="loading || catalogLoading" @click="loadAll(true)">{{ loading || catalogLoading ? "Refreshing…" : "Refresh catalog" }}</button>
    </header>
    <p v-if="error" class="models-error" role="alert">{{ error }}</p>
    <p v-if="notice" class="models-notice" role="status">{{ notice }} <button type="button" class="text-control" @click="clearNotice">Dismiss</button></p>

    <section class="panel models-settings">
      <div class="models-settings-heading"><h2>Model settings</h2><span class="muted">Applies to new sessions</span></div>
      <div class="models-setting-row">
        <div><strong>Main model</strong><p>{{ activeMain.provider ? activeMain.provider + " · " + activeMain.model : "(unset)" }}</p></div>
        <button class="control" type="button" :disabled="modelBusy" @click="openMainPicker">Change</button>
      </div>
      <div class="models-setting-row">
        <div><strong>Auxiliary tasks</strong><p>{{ auxiliaryOverrides }} override · {{ auxiliaryTaskInfo.length - auxiliaryOverrides }} auto</p></div>
        <button class="control" type="button" :disabled="modelBusy" @click="auxDialogOpen = true">Configure</button>
      </div>
      <div class="models-setting-row">
        <div><strong>Mixture of Agents</strong><p>{{ moaSummary }}</p></div>
        <button class="control" type="button" :disabled="!moaConfig || modelBusy" @click="openMoaEditor">Configure</button>
      </div>
      <div v-if="modelInfo" class="models-context-summary">
        <div v-if="modelInfo.effective_context_length != null" class="models-context">
          <span>Effective context</span><strong>{{ contextLabel(modelInfo.effective_context_length) }} tokens</strong>
        </div>
        <div v-if="modelInfo.auto_context_length != null || modelInfo.config_context_length != null" class="models-context">
          <span>Automatic / configured</span><strong>{{ contextLabel(modelInfo.auto_context_length) }} / {{ contextLabel(modelInfo.config_context_length) }}</strong>
        </div>
        <div v-if="modelInfo.capabilities" class="models-capabilities">
          <span v-if="modelInfo.capabilities.supports_vision">Vision</span>
          <span v-if="modelInfo.capabilities.supports_tools">Tools</span>
          <span v-if="modelInfo.capabilities.supports_reasoning ?? modelInfo.capabilities.reasoning">Reasoning</span>
          <span v-if="modelInfo.capabilities.model_family">Family {{ modelInfo.capabilities.model_family }}</span>
        </div>
      </div>
      <p v-if="activeProfile" class="muted">Active profile: {{ activeProfile.display_name || activeProfile.name }}<span v-if="activeProfile.provider && activeProfile.model"> · Profile default: {{ activeProfile.provider }} / {{ activeProfile.model }}</span></p>
    </section>

    <label class="models-search"><span>Search providers and models</span><input v-model="search" class="field" type="search" placeholder="Search by provider or model"></label>

    <section v-if="filteredPinned.length" class="panel models-section">
      <div class="models-section-heading"><h2>Pinned models</h2><span class="muted">{{ filteredPinned.length }} / 15</span></div>
      <div v-for="pin in filteredPinned" :key="pin.providerSlug + ':' + pin.modelName" class="models-model-row">
        <div class="models-model-main"><strong>{{ pin.modelName }}</strong><p class="muted">{{ pin.providerSlug }}</p></div>
        <button class="control" type="button" :disabled="modelBusy" @click="selectProfileModel(pin.providerSlug, pin.modelName)">Set profile model</button>
        <button class="icon-control" type="button" :aria-label="'Unpin ' + pin.modelName" @click="togglePin(pin.providerSlug, pin.modelName)">Unpin</button>
      </div>
    </section>

    <section class="models-provider-list">
      <div class="models-section-heading"><h2>Providers</h2><span class="muted">{{ filteredProviders.length }} providers</span></div>
      <div v-if="catalogLoading && !providers.length" class="panel models-placeholder">Loading provider catalog…</div>
      <div v-else-if="!filteredProviders.length" class="panel models-placeholder">
        <h3>{{ search ? "No matching models" : "No model providers available" }}</h3>
        <p class="muted">{{ search ? "Try another provider or model name." : "Check the dashboard connection and refresh the catalog." }}</p>
      </div>
      <details v-for="provider in filteredProviders" :key="provider.slug" class="panel models-provider" :open="expandedProvider === provider.slug" @toggle="onProviderToggle($event, provider.slug)">
        <summary class="models-provider-summary">
          <div class="models-provider-name"><strong>{{ provider.name }}</strong><span class="muted">{{ provider.slug }} · {{ provider.total_models ?? provider.models?.length ?? 0 }} models</span></div>
          <div class="models-provider-badges">
            <span v-if="provider.is_current" class="models-badge is-primary">Current</span>
            <span v-if="provider.authenticated === false" class="models-badge is-warning">Not authenticated</span>
            <span v-else-if="provider.authenticated === true" class="models-badge is-success">Connected</span>
          </div>
        </summary>
        <div class="models-provider-body">
          <p v-if="provider.warning" class="models-warning">{{ provider.warning }}</p>
          <p v-if="provider.auth_type" class="muted">Authentication: {{ provider.auth_type }}</p>
          <p v-if="provider.limit?.resets_at" class="muted">Provider limit: {{ resetLabel(provider.limit.resets_at) }}</p>
          <div v-for="window in provider.usage?.windows ?? []" :key="window.label ?? window.scope ?? 'usage'" class="models-usage">
            <span>{{ window.label ?? window.scope ?? "Usage" }}</span><strong v-if="window.used_percent != null">{{ Math.trunc(window.used_percent) }}%</strong><span v-if="window.resets_at" class="muted">{{ resetLabel(window.resets_at) }}</span>
          </div>
          <div v-for="model in provider.models ?? []" :key="model" class="models-model-row">
            <div class="models-model-main">
              <strong>{{ model }}</strong>
              <p class="models-capabilities">
                <span v-if="modelCapabilities(provider, model)?.supports_vision">Vision</span>
                <span v-if="modelCapabilities(provider, model)?.supports_tools">Tools</span>
                <span v-if="modelCapabilities(provider, model)?.supports_reasoning ?? modelCapabilities(provider, model)?.reasoning">Reasoning</span>
                <span v-if="modelCapabilities(provider, model)?.fast">Fast</span>
                <span v-if="modelCapabilities(provider, model)?.daybreak">Daybreak eligible</span>
                <span v-if="modelCapabilities(provider, model)?.can_disable_reasoning">Reasoning configurable</span>
                <span v-if="modelCapabilities(provider, model)?.model_family">Family {{ modelCapabilities(provider, model)?.model_family }}</span>
                <span v-if="modelCapabilities(provider, model)?.context_window">Context {{ contextLabel(modelCapabilities(provider, model)?.context_window) }}</span>
                <span v-if="modelCapabilities(provider, model)?.max_output_tokens">Max output {{ contextLabel(modelCapabilities(provider, model)?.max_output_tokens) }}</span>
              </p>
            </div>
            <span v-if="activeProfile?.provider?.toLowerCase() === provider.slug.toLowerCase() && activeProfile?.model === model" class="models-badge is-primary">Profile default</span>
            <button class="control" type="button" :disabled="modelBusy" @click="selectProfileModel(provider.slug, model)">Set profile</button>
            <button class="icon-control" type="button" :aria-label="(isPinned(provider.slug, model) ? 'Unpin ' : 'Pin ') + model" @click="togglePin(provider.slug, model)">{{ isPinned(provider.slug, model) ? "Unpin" : "Pin" }}</button>
          </div>
        </div>
      </details>
    </section>

    <div v-if="mainPickerOpen || auxPickerOpen" class="models-modal-backdrop" role="presentation" @click.self="closeModelPicker">
      <section class="panel models-modal" role="dialog" aria-modal="true" :aria-labelledby="auxPickerOpen ? 'aux-picker-title' : 'main-picker-title'">
        <div class="models-modal-heading"><h2 :id="auxPickerOpen ? 'aux-picker-title' : 'main-picker-title'">{{ auxPickerOpen ? 'Set auxiliary model · ' + auxPickerTask : 'Set main model' }}</h2><button class="icon-control" type="button" @click="closeModelPicker">Close</button></div>
        <input v-model="pickerSearch" class="field" type="search" placeholder="Search models">
        <div class="models-picker-list">
          <div v-for="provider in pickerProviders" :key="provider.slug" class="models-picker-provider">
            <strong>{{ provider.name }}</strong>
            <div v-for="model in provider.models ?? []" :key="model" class="models-picker-item">
              <button class="models-picker-select" type="button" :disabled="modelBusy" @click="auxPickerOpen ? assignAuxiliaryModel(auxPickerTask, provider.slug, model) : assignMainModel(provider.slug, model)">{{ model }}</button>
              <button class="icon-control" type="button" :aria-label="(isPinned(provider.slug, model) ? 'Unpin ' : 'Pin ') + model" @click="togglePin(provider.slug, model)">{{ isPinned(provider.slug, model) ? "Unpin" : "Pin" }}</button>
            </div>
          </div>
          <p v-if="!pickerProviders.length" class="muted">No matching models.</p>
        </div>
        <p v-if="modelBusy" class="muted">Saving model assignment…</p>
      </section>
    </div>

    <div v-if="auxDialogOpen" class="models-modal-backdrop" role="presentation" @click.self="auxDialogOpen = false">
      <section class="panel models-modal" role="dialog" aria-modal="true" aria-labelledby="aux-dialog-title">
        <div class="models-modal-heading"><h2 id="aux-dialog-title">Auxiliary tasks</h2><button class="icon-control" type="button" @click="auxDialogOpen = false">Close</button></div>
        <p class="muted">Auxiliary tasks handle side jobs such as vision, session search and compression. “auto” uses the main model.</p>
        <div v-for="task in auxiliaryTaskInfo" :key="task.key" class="models-setting-row">
          <div><strong>{{ task.label }}</strong><p class="muted">{{ task.hint }} · {{ auxiliary?.tasks.find(item => item.task === task.key)?.provider || "auto" }} / {{ auxiliary?.tasks.find(item => item.task === task.key)?.model || "auto" }}</p></div>
          <button class="control" type="button" :disabled="modelBusy" @click="openAuxPicker(task.key)">Change</button>
        </div>
        <button class="control danger-control" type="button" :disabled="modelBusy" @click="resetAuxiliaryModels">Reset all to auto</button>
      </section>
    </div>

    <div v-if="expensiveConfirm" class="models-modal-backdrop" role="presentation" @click.self="expensiveConfirm = null">
      <section class="panel models-modal" role="alertdialog" aria-modal="true" aria-labelledby="expensive-model-title">
        <h2 id="expensive-model-title">Confirm expensive model</h2><p>{{ expensiveConfirm.message }}</p>
        <div class="models-modal-actions"><button class="control" type="button" @click="expensiveConfirm = null">Cancel</button><button class="primary-button" type="button" :disabled="modelBusy" @click="confirmExpensiveModel">Continue</button></div>
      </section>
    </div>

    <div v-if="moaDialogOpen" class="models-modal-backdrop" role="presentation" @click.self="moaDialogOpen = false">
      <section class="panel models-modal" role="dialog" aria-modal="true" aria-labelledby="moa-dialog-title">
        <div class="models-modal-heading"><h2 id="moa-dialog-title">Mixture of Agents configuration</h2><button class="icon-control" type="button" @click="moaDialogOpen = false">Close</button></div>
        <p class="muted">Edit the source-defined MOA configuration object. Presets, reference models, aggregator, temperatures, timeouts and policy fields are preserved by the API schema.</p>
        <textarea v-model="moaJson" class="field models-json-editor" rows="18" spellcheck="false"></textarea>
        <p v-if="moaJsonError" class="models-error" role="alert">{{ moaJsonError }}</p>
        <div class="models-modal-actions"><button class="control" type="button" :disabled="modelBusy" @click="moaDialogOpen = false">Cancel</button><button class="primary-button" type="button" :disabled="modelBusy" @click="saveMoaEditor">{{ modelBusy ? "Saving…" : "Save configuration" }}</button></div>
      </section>
    </div>
  </section>
</template>

<style scoped>
.models-page{display:grid;gap:14px}.models-heading,.models-settings-heading,.models-section-heading,.models-modal-heading{display:flex;align-items:center;justify-content:space-between;gap:12px}.models-heading h1,.models-section-heading h2,.models-settings h2{margin:0}.models-heading p{margin:5px 0 0}.models-settings,.models-section,.models-provider{padding:16px}.models-settings{display:grid;gap:12px;background:var(--md-sys-color-surface-container)}.models-settings-heading h2{font-size:var(--md-sys-typescale-title-large-font-size)}.models-setting-row{display:grid;grid-template-columns:minmax(0,1fr) auto;align-items:center;gap:12px;padding:8px 0;border-top:1px solid var(--md-sys-color-outline-variant)}.models-setting-row p{margin:4px 0 0;color:var(--md-sys-color-on-surface-variant)}.models-context-summary{display:grid;gap:6px}.models-context{display:flex;justify-content:space-between;gap:12px;padding:10px;border-radius:var(--md-sys-shape-corner-medium);background:var(--md-sys-color-surface-container-high)}.models-search{display:grid;gap:6px;color:var(--md-sys-color-on-surface-variant);font-size:var(--md-sys-typescale-label-medium-font-size)}.models-provider-list{display:grid;gap:10px}.models-provider{min-width:0}.models-provider summary{list-style:none;cursor:pointer}.models-provider summary::-webkit-details-marker{display:none}.models-provider-summary{display:flex;align-items:center;justify-content:space-between;gap:12px}.models-provider-name{display:grid;gap:3px;min-width:0}.models-provider-name strong{font-size:var(--md-sys-typescale-title-medium-font-size)}.models-provider-name span{font-size:var(--md-sys-typescale-body-small-font-size)}.models-provider-badges,.models-capabilities{display:flex;flex-wrap:wrap;gap:5px}.models-badge,.models-capabilities span{padding:3px 7px;border-radius:999px;background:var(--md-sys-color-surface-container-high);font-size:var(--md-sys-typescale-label-small-font-size);white-space:nowrap}.models-badge.is-primary{color:var(--md-sys-color-primary)}.models-badge.is-success{color:var(--hermes-status-success)}.models-badge.is-warning,.models-warning{color:var(--hermes-status-warning)}.models-provider-body{display:grid;gap:9px;padding-top:12px}.models-provider-body>p{margin:0}.models-warning{padding:9px;border-radius:var(--md-sys-shape-corner-medium);background:var(--md-sys-color-surface-container-high)}.models-usage{display:flex;flex-wrap:wrap;align-items:center;gap:8px;font-size:var(--md-sys-typescale-body-small-font-size)}.models-model-row{display:grid;grid-template-columns:minmax(0,1fr) auto auto auto;align-items:center;gap:8px;padding:9px 0;border-top:1px solid var(--md-sys-color-outline-variant)}.models-model-main{min-width:0}.models-model-main strong{overflow-wrap:anywhere}.models-model-main p{margin:4px 0 0}.models-capabilities{margin-top:5px}.models-notice{padding:10px 12px;border-radius:var(--md-sys-shape-corner-medium);background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container)}.models-error{color:var(--hermes-status-error)}.models-placeholder{padding:18px;display:grid;gap:8px}.models-placeholder h3,.models-placeholder p{margin:0}.models-modal-backdrop{position:fixed;inset:0;z-index:80;display:grid;place-items:center;padding:16px;background:rgb(0 0 0 / 45%)}.models-modal{width:min(100%,640px);max-height:min(90vh,900px);overflow:auto;padding:18px;display:grid;gap:12px}.models-modal h2{margin:0;font-size:var(--md-sys-typescale-title-large-font-size)}.models-modal p{margin:0}.models-picker-list{display:grid;gap:12px;max-height:55vh;overflow:auto}.models-picker-provider{display:grid;gap:6px}.models-picker-provider>strong{padding:4px 0}.models-picker-item{display:flex;justify-content:space-between;align-items:center;gap:10px;padding:6px 10px;border:1px solid var(--md-sys-color-outline-variant);border-radius:var(--md-sys-shape-corner-medium);background:var(--md-sys-color-surface)}.models-picker-select{flex:1;min-width:0;text-align:start;border:0;background:transparent;color:var(--md-sys-color-on-surface);padding:5px 0;overflow-wrap:anywhere;cursor:pointer}.models-picker-select:disabled{opacity:.55;cursor:wait}.models-modal-actions{display:flex;justify-content:flex-end;gap:8px}.models-json-editor{font-family:ui-monospace,SFMono-Regular,Menlo,monospace;font-size:12px;white-space:pre;overflow:auto}.text-control{border:0;background:transparent;color:inherit;text-decoration:underline;cursor:pointer}.danger-control{color:var(--hermes-status-error)}
@media(max-width:680px){.models-heading{align-items:stretch;flex-direction:column}.models-provider-summary{align-items:flex-start;flex-direction:column}.models-model-row{grid-template-columns:minmax(0,1fr) auto}.models-model-row>.models-badge{grid-column:1}.models-model-row>.control,.models-model-row>.icon-control{justify-self:end}.models-settings-heading{align-items:flex-start;flex-direction:column}}
</style>
