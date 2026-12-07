<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type { AuxiliaryTaskAssignment, ModelCapabilities, ModelProvider, ModelInfoResponse, MoaConfigResponse } from "@hermes-web/shared/types";
import { HermesModelService } from "../../services/models/modelService";

const props = defineProps<{ service: HermesModelService }>();
const providers = ref<ModelProvider[]>([]);
const modelInfo = ref<ModelInfoResponse | null>(null);
const auxiliary = ref<AuxiliaryTaskAssignment[]>([]);
const main = ref({ provider: "", model: "" });
const moa = ref<MoaConfigResponse | null>(null);
const loading = ref(true);
const catalogLoading = ref(true);
const error = ref("");
const notice = ref("");
const query = ref("");
const pickerOpen = ref(false);
const pickerTask = ref<string | null>(null);
const pickerProvider = ref("");
const pickerQuery = ref("");
const pickerBusy = ref(false);
const pendingExpensive = ref<{ provider: string; model: string; message: string } | null>(null);
const moaOpen = ref(false);
const resettingAux = ref(false);

const tasks = [
  { key: "vision", label: "Vision", hint: "Image and video analysis" },
  { key: "session_search", label: "Session search", hint: "Search past conversations" },
  { key: "summarizer", label: "Compression", hint: "Context compression" },
  { key: "code_exec", label: "Code execution", hint: "Runtime for code blocks" },
  { key: "computer_use", label: "Computer use", hint: "Desktop and browser automation" },
  { key: "web_search", label: "Web search", hint: "Live search queries" }
];

const filteredProviders = computed(() => providers.value.filter(provider => {
  const term = query.value.trim().toLowerCase();
  return !term || provider.name.toLowerCase().includes(term) || provider.slug.toLowerCase().includes(term) ||
    provider.models.some(model => model.toLowerCase().includes(term));
}));
const selectedPickerProvider = computed(() => providers.value.find(provider => provider.slug === pickerProvider.value) ?? null);
const filteredPickerModels = computed(() => (selectedPickerProvider.value?.models ?? []).filter(model =>
  !pickerQuery.value.trim() || model.toLowerCase().includes(pickerQuery.value.trim().toLowerCase())
));
const currentCapabilities = computed<ModelCapabilities | null>(() => {
  if (modelInfo.value?.capabilities) return modelInfo.value.capabilities;
  const provider = providers.value.find(item => item.slug.toLowerCase() === main.value.provider.toLowerCase());
  return provider?.capabilities?.[main.value.model] ?? null;
});
const activeMoaPreset = computed(() => {
  if (!moa.value) return null;
  return moa.value.presets[moa.value.active_preset] ?? moa.value.presets[moa.value.default_preset] ?? null;
});

function capabilityLabels(capabilities: ModelCapabilities | null | undefined): string[] {
  if (!capabilities) return [];
  const labels: string[] = [];
  if (capabilities.supports_tools != null) labels.push(capabilities.supports_tools ? "Tools" : "No tools");
  if (capabilities.supports_vision != null) labels.push(capabilities.supports_vision ? "Vision" : "No vision");
  const reasoning = capabilities.supports_reasoning ?? capabilities.reasoning;
  if (reasoning != null) labels.push(reasoning ? "Reasoning" : "No reasoning");
  if (capabilities.context_window != null) labels.push(`${Math.round(capabilities.context_window / 1000)}K context`);
  if (capabilities.max_output_tokens != null) labels.push(`${Math.round(capabilities.max_output_tokens / 1000)}K output`);
  if (capabilities.model_family) labels.push(capabilities.model_family);
  return labels;
}

function providerCapability(provider: ModelProvider | null | undefined, model: string): ModelCapabilities | null {
  return provider?.capabilities?.[model] ?? null;
}

function formatReset(value: string | null): string {
  if (!value) return "";
  const date = new Date(value);
  return Number.isNaN(date.getTime()) ? value : date.toLocaleString();
}

async function load(refresh = false): Promise<void> {
  loading.value = true;
  catalogLoading.value = true;
  error.value = "";
  const [catalogResult, infoResult, auxResult, moaResult] = await Promise.allSettled([
    props.service.getModelOptions(refresh),
    props.service.getModelInfo(),
    props.service.getAuxiliaryModels(),
    props.service.getMoaConfig()
  ]);
  if (catalogResult.status === "fulfilled") {
    providers.value = catalogResult.value.providers;
    catalogLoading.value = false;
  } else {
    catalogLoading.value = false;
    error.value = catalogResult.reason instanceof Error ? catalogResult.reason.message : "Could not load model catalog";
  }
  if (infoResult.status === "fulfilled") modelInfo.value = infoResult.value;
  if (auxResult.status === "fulfilled") {
    main.value = { ...auxResult.value.main };
    auxiliary.value = auxResult.value.tasks;
  }
  if (moaResult.status === "fulfilled") moa.value = moaResult.value;
  if (infoResult.status === "rejected" && auxResult.status === "rejected" && catalogResult.status === "rejected") {
    error.value = "Model management endpoints are unavailable.";
  }
  const currentInfo = modelInfo.value;
  if (currentInfo?.provider && currentInfo.model && currentInfo.capabilities) {
    const providerIndex = providers.value.findIndex(p => p.slug.toLowerCase() === currentInfo.provider!.toLowerCase());
    const provider = providerIndex >= 0 ? providers.value[providerIndex] : undefined;
    if (provider && providerIndex >= 0) {
      providers.value[providerIndex] = {
        ...provider,
        capabilities: { ...(provider.capabilities ?? {}), [currentInfo.model]: currentInfo.capabilities }
      };
    }
  }
  loading.value = false;
}

function openPicker(task: string | null): void {
  pickerTask.value = task;
  pickerProvider.value = providers.value.find(provider => provider.is_current)?.slug ?? providers.value[0]?.slug ?? "";
  pickerQuery.value = "";
  pickerOpen.value = true;
}

function closePicker(): void {
  if (pickerBusy.value) return;
  pickerOpen.value = false;
  pickerTask.value = null;
}

async function chooseModel(provider: string, model: string, confirmExpensive = false): Promise<void> {
  if (pickerBusy.value) return;
  pickerBusy.value = true;
  error.value = "";
  try {
    const result = await props.service.setModelAssignment(pickerTask.value === null
      ? { scope: "main", provider, model, ...(confirmExpensive ? { confirm_expensive_model: true } : {}) }
      : { scope: "auxiliary", task: pickerTask.value, provider, model });
    if (pickerTask.value === null && result.confirm_required === true && !confirmExpensive) {
      pendingExpensive.value = { provider, model, message: result.confirm_message || "This model is expensive. Continue?" };
      pickerOpen.value = false;
      return;
    }
    if (pickerTask.value === null) {
      main.value = { provider, model };
      notice.value = `Main model set to ${provider} / ${model}`;
    } else {
      notice.value = `Auxiliary task ${pickerTask.value} set to ${provider} / ${model}`;
    }
    pickerOpen.value = false;
    pickerTask.value = null;
    await loadQuick();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Model assignment failed";
  } finally {
    pickerBusy.value = false;
  }
}

async function confirmExpensive(): Promise<void> {
  const pending = pendingExpensive.value;
  if (!pending) return;
  pendingExpensive.value = null;
  pickerTask.value = null;
  await chooseModel(pending.provider, pending.model, true);
}

async function loadQuick(): Promise<void> {
  const [infoResult, auxResult] = await Promise.allSettled([
    props.service.getModelInfo(),
    props.service.getAuxiliaryModels()
  ]);
  if (infoResult.status === "fulfilled") modelInfo.value = infoResult.value;
  if (auxResult.status === "fulfilled") {
    main.value = { ...auxResult.value.main };
    auxiliary.value = auxResult.value.tasks;
  }
}

async function resetAuxiliary(): Promise<void> {
  if (resettingAux.value) return;
  resettingAux.value = true;
  error.value = "";
  try {
    await props.service.setModelAssignment({ scope: "auxiliary", task: "__reset__", provider: "", model: "" });
    notice.value = "All auxiliary tasks reset to auto";
    await loadQuick();
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not reset auxiliary tasks";
  } finally {
    resettingAux.value = false;
  }
}

function assignmentFor(task: string): AuxiliaryTaskAssignment | undefined {
  return auxiliary.value.find(item => item.task === task);
}

function openPickerForModel(provider: string, model: string): void {
  openPicker(null);
  pickerProvider.value = provider;
  pickerQuery.value = model;
}

onMounted(() => { void load(); });
</script>

<template>
  <section class="models-page">
    <header class="models-heading">
      <div><h1>Models</h1><p class="muted">Provider catalog, main model and auxiliary task assignments</p></div>
      <button class="control" type="button" :disabled="loading" @click="load(true)">Refresh</button>
    </header>
    <p v-if="notice" class="models-notice" role="status">{{ notice }}</p>
    <div v-if="error" class="panel models-error" role="alert">{{ error }}</div>

    <section class="panel models-main">
      <div class="models-main-heading"><div><span class="muted">Main model</span><h2>{{ main.model || "Not configured" }}</h2><p class="muted">{{ main.provider || "Choose a provider and model" }}</p></div><button class="primary-button" type="button" :disabled="catalogLoading || !providers.length" @click="openPicker(null)">Change model</button></div>
      <div v-if="modelInfo" class="models-context">
        <span v-if="modelInfo.effective_context_length">Effective context: {{ modelInfo.effective_context_length.toLocaleString() }} tokens</span>
        <span v-if="modelInfo.auto_context_length">Auto: {{ modelInfo.auto_context_length.toLocaleString() }}</span>
        <span v-if="modelInfo.config_context_length">Configured: {{ modelInfo.config_context_length.toLocaleString() }}</span>
      </div>
      <div v-if="capabilityLabels(currentCapabilities).length" class="models-capabilities">
        <span v-for="label in capabilityLabels(currentCapabilities)" :key="label">{{ label }}</span>
      </div>
    </section>

    <section class="panel models-aux">
      <header class="models-section-heading"><div><h2>Auxiliary tasks</h2><p class="muted">Per-task model overrides</p></div><button class="control" type="button" :disabled="resettingAux" @click="resetAuxiliary">{{ resettingAux ? "Resetting…" : "Reset all" }}</button></header>
      <article v-for="task in tasks" :key="task.key" class="models-aux-row">
        <div><strong>{{ task.label }}</strong><small class="muted">{{ task.hint }}</small><span class="models-aux-current">{{ assignmentFor(task.key)?.provider || "auto" }} / {{ assignmentFor(task.key)?.model || "auto" }}</span></div>
        <button class="control" type="button" :disabled="catalogLoading || !providers.length" @click="openPicker(task.key)">Change</button>
      </article>
    </section>

    <section class="panel models-moa">
      <header class="models-section-heading"><div><h2>Mixture of Agents</h2><p class="muted">Multi-model aggregation configuration</p></div><button class="control" type="button" :disabled="!moa" @click="moaOpen = !moaOpen">{{ moaOpen ? "Hide" : "View config" }}</button></header>
      <p v-if="!moa" class="muted">MOA configuration is unavailable.</p>
      <template v-else>
        <div class="models-moa-summary"><span class="models-badge" :data-enabled="moa.enabled">{{ moa.enabled ? "Enabled" : "Disabled" }}</span><span>{{ moa.active_preset || moa.default_preset || "No active preset" }}</span><span>{{ activeMoaPreset?.reference_models.length ?? moa.reference_models.length }} reference models</span></div>
        <div v-if="moaOpen" class="models-moa-detail">
          <div v-for="(preset, name) in moa.presets" :key="name" class="models-moa-preset"><strong>{{ name }} <small v-if="name === moa.default_preset" class="muted">Default</small></strong><span>Aggregator: {{ preset.aggregator.provider }}/{{ preset.aggregator.model }}</span><span>Reference models: {{ preset.reference_models.map(slot => slot.provider + '/' + slot.model).join(', ') || "None" }}</span><span>Max tokens: {{ preset.max_tokens }} · Policy: {{ preset.degraded_reference_policy }}</span></div>
        </div>
        <p class="muted models-footnote">MOA configuration editing is not included in this stage.</p>
      </template>
    </section>

    <section class="models-section">
      <div class="models-section-heading"><div><h2>Provider catalog</h2><p class="muted">{{ providers.length }} configured providers</p></div></div>
      <input v-model="query" class="field-input" type="search" placeholder="Search providers and models…" />
      <div v-if="catalogLoading && !providers.length" class="panel models-state">Loading model catalog…</div>
      <div v-else-if="!filteredProviders.length" class="panel models-state">No providers match this search.</div>
      <article v-for="provider in filteredProviders" :key="provider.slug" class="panel models-provider">
        <header><div><strong>{{ provider.name }}</strong><small class="muted">{{ provider.slug }} · {{ provider.models.length }} models</small></div><div class="models-provider-badges"><span v-if="provider.is_current" class="models-badge" data-enabled="true">Current</span><span v-if="provider.authenticated === false" class="models-badge">Not authenticated</span><span v-if="provider.is_user_defined" class="models-badge">Custom</span></div></header>
        <p v-if="provider.warning" class="models-warning">{{ provider.warning }}</p>
        <div v-if="provider.usage?.windows?.length" class="models-usage">
          <div v-for="(window, index) in provider.usage.windows" :key="index"><span>{{ window.label || "Usage" }} · {{ window.used_percent ?? 0 }}%</span><div class="models-usage-bar"><i :style="{ width: Math.max(0, Math.min(100, window.used_percent ?? 0)) + '%' }"></i></div><small v-if="window.resets_at" class="muted">Resets {{ formatReset(window.resets_at) }}</small></div>
        </div>
        <div class="models-provider-models">
          <div v-for="model in provider.models.slice(0, 12)" :key="model" class="models-provider-model">
            <span>{{ model }}</span>
            <small class="muted">{{ capabilityLabels(providerCapability(provider, model)).join(" · ") }}</small>
            <button class="text-control" type="button" @click="openPickerForModel(provider.slug, model)">Select</button>
          </div>
          <p v-if="provider.models.length > 12" class="muted">Showing first 12 of {{ provider.models.length }} models. Use the model picker to search the full catalog.</p>
        </div>
      </article>
    </section>

    <div v-if="pickerOpen" class="models-overlay" @click.self="closePicker">
      <section class="panel models-picker" role="dialog" aria-modal="true" aria-label="Choose model">
        <header class="models-section-heading"><div><h2>{{ pickerTask === null ? "Set main model" : "Set " + pickerTask }}</h2><p class="muted">Select a provider and model</p></div><button class="control" type="button" :disabled="pickerBusy" @click="closePicker">Close</button></header>
        <select v-model="pickerProvider" class="field-input"><option v-for="provider in providers" :key="provider.slug" :value="provider.slug">{{ provider.name }}</option></select>
        <input v-model="pickerQuery" class="field-input" type="search" placeholder="Search models…" />
        <div class="models-picker-list">
          <button v-for="model in filteredPickerModels" :key="model" class="models-picker-item" type="button" :disabled="pickerBusy" @click="chooseModel(pickerProvider, model)"><span>{{ model }}</span><small class="muted">{{ capabilityLabels(providerCapability(selectedPickerProvider, model)).join(" · ") }}</small></button>
          <p v-if="!filteredPickerModels.length" class="muted">No matching models in this provider.</p>
        </div>
      </section>
    </div>

    <div v-if="pendingExpensive" class="models-overlay">
      <section class="panel models-confirm" role="dialog" aria-modal="true"><h2>Confirm expensive model</h2><p class="muted">{{ pendingExpensive.message }}</p><strong>{{ pendingExpensive.provider }} / {{ pendingExpensive.model }}</strong><div class="models-dialog-actions"><button class="control" type="button" @click="pendingExpensive = null">Cancel</button><button class="primary-button" type="button" @click="confirmExpensive">Continue</button></div></section>
    </div>
  </section>
</template>

<style scoped>
.models-page { display: grid; gap: 14px; }
.models-heading, .models-main-heading, .models-section-heading, .models-provider header, .models-aux-row, .models-dialog-actions { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
.models-heading h1 { margin: 0 0 5px; }
.models-heading p { margin: 0; }
.models-main h2 { margin: 5px 0 3px; overflow-wrap: anywhere; }
.models-main-heading p { margin: 0; }
.models-context, .models-capabilities, .models-moa-summary, .models-provider-badges { display: flex; flex-wrap: wrap; gap: 8px; }
.models-context { margin-top: 12px; color: var(--md-sys-color-on-surface-variant); font-size: 11px; }
.models-capabilities { margin-top: 10px; }
.models-capabilities span { padding: 4px 8px; border-radius: 999px; background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); font-size: 10px; }
.models-section { display: grid; gap: 10px; }
.models-section-heading h2 { margin: 0 0 4px; font-size: var(--md-sys-typescale-title-medium-font-size); }
.models-section-heading p { margin: 0; }
.models-aux { display: grid; gap: 8px; }
.models-aux-row { padding-top: 10px; border-top: 1px solid var(--md-sys-color-outline-variant); }
.models-aux-row > div { display: grid; gap: 3px; }
.models-aux-row small, .models-aux-current { color: var(--md-sys-color-on-surface-variant); font-size: 11px; }
.models-moa-summary { align-items: center; color: var(--md-sys-color-on-surface-variant); font-size: 12px; }
.models-badge { padding: 4px 8px; border-radius: 999px; background: var(--md-sys-color-surface-container-high); font-size: 10px; }
.models-badge[data-enabled="true"] { background: var(--md-sys-color-secondary-container); color: var(--md-sys-color-on-secondary-container); }
.models-moa-detail { display: grid; gap: 8px; }
.models-moa-preset { display: grid; gap: 4px; padding: 10px; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); font-size: 12px; }
.models-footnote, .models-warning { margin: 0; font-size: 11px; }
.models-warning, .models-error { color: var(--hermes-status-warning); }
.models-provider { display: grid; gap: 10px; }
.models-provider header > div:first-child { display: grid; gap: 3px; }
.models-provider header small { font-size: 11px; }
.models-usage { display: grid; gap: 8px; }
.models-usage > div { display: grid; gap: 4px; font-size: 11px; }
.models-usage-bar { height: 5px; border-radius: 999px; background: var(--md-sys-color-surface-container-highest); overflow: hidden; }
.models-usage-bar i { display: block; height: 100%; background: var(--md-sys-color-primary); }
.models-provider-models { display: grid; gap: 5px; }
.models-provider-model { display: grid; grid-template-columns: minmax(0,1fr) auto; gap: 2px 8px; padding-top: 7px; border-top: 1px solid var(--md-sys-color-outline-variant); font-size: 12px; }
.models-provider-model > span { overflow-wrap: anywhere; }
.models-provider-model small { grid-column: 1; font-size: 10px; }
.models-provider-model button { grid-column: 2; grid-row: 1 / span 2; align-self: center; }
.models-state { padding: 22px; text-align: center; }
.models-notice { margin: 0; color: var(--md-sys-color-on-surface-variant); }
.models-error { color: var(--hermes-status-error); }
.models-overlay { position: fixed; inset: 0; z-index: 65; display: grid; place-items: center; padding: 16px; background: rgb(0 0 0 / 48%); }
.models-picker, .models-confirm { width: min(680px,100%); max-height: 88vh; overflow: auto; display: grid; gap: 12px; }
.models-confirm { width: min(440px,100%); }
.models-picker-list { display: grid; gap: 5px; overflow: auto; }
.models-picker-item { display: grid; gap: 3px; padding: 10px; border: 0; border-radius: var(--hermes-shape-medium); background: var(--md-sys-color-surface-container-high); color: var(--md-sys-color-on-surface); text-align: start; cursor: pointer; }
.models-picker-item small { font-size: 10px; }
.models-dialog-actions { justify-content: flex-end; }
.text-control { border: 0; background: none; color: var(--md-sys-color-primary); cursor: pointer; font-size: 11px; }
@media (max-width: 600px) { .models-heading, .models-main-heading, .models-provider header { align-items: flex-start; } .models-aux-row { align-items: flex-start; } }
</style>
