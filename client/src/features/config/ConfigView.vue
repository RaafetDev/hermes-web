<script setup lang="ts">
import { computed, onMounted, onUnmounted, ref, watch } from "vue";
import type { ConfigJsonValue, ConfigRow } from "@hermes-web/shared/types";
import { collectUncoveredConfigPaths, configValueText, HermesConfigService } from "../../services/config/configService";

const props = defineProps<{ service: HermesConfigService }>();
const values = ref<Record<string, ConfigJsonValue> | null>(null);
const schema = ref<Awaited<ReturnType<HermesConfigService["getSnapshot"]>>["schema"]>(null);
const defaults = ref<Record<string, ConfigJsonValue> | null>(null);
const configPath = ref<string | null>(null);
const modified = ref<Record<string, ConfigJsonValue>>({});
const category = ref("");
const query = ref("");
const loading = ref(false);
const saving = ref(false);
const yamlMode = ref(false);
const yamlText = ref("");
const yamlLoading = ref(false);
const yamlSaving = ref(false);
const error = ref("");
const toast = ref("");
const jsonDrafts = ref<Record<string, string>>({});
const numberDrafts = ref<Record<string, string>>({});
const selectDrafts = ref<Record<string, string>>({});
const selectOpen = ref<Record<string, boolean>>({});
let alive = true;
let generation = 0;
let scopeGeneration = 0;
let toastTimer: ReturnType<typeof setTimeout> | null = null;

const schemaKeys = computed(() => new Set(Object.keys(schema.value?.fields ?? {})));
const uncovered = computed(() => values.value ? collectUncoveredConfigPaths(values.value, schemaKeys.value) : []);
const categoryCounts = computed(() => {
  const counts: Record<string, number> = {};
  for (const field of Object.values(schema.value?.fields ?? {})) {
    const key = field.category || "general";
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
});
const categories = computed(() => {
  const ordered = (schema.value?.category_order ?? []).filter(name => categoryCounts.value[name]);
  for (const name of Object.keys(categoryCounts.value).sort()) if (!ordered.includes(name)) ordered.push(name);
  if (uncovered.value.length) ordered.push("Other");
  return ordered;
});
const rows = computed<ConfigRow[]>(() => {
  if (!values.value) return [];
  const covered = Object.entries(schema.value?.fields ?? {}).map(([key, field]) => ({
    key,
    label: key.split(".").at(-1)!.replaceAll("_", " ").replace(/^./, c => c.toUpperCase()),
    category: field.category || "general",
    description: field.description || key.replaceAll(".", " → ").replaceAll("_", " "),
    type: field.type,
    value: values.value?.[key],
    defaultValue: defaults.value?.[key],
    options: field.options ?? [],
    searchable: field.searchable === true,
    clearable: field.clearable === true,
    uncovered: false
  }));
  return [
    ...covered,
    ...uncovered.value.map(key => ({
      key,
      label: key.split(".").at(-1)!.replaceAll("_", " ").replace(/^./, c => c.toUpperCase()),
      category: "Other",
      description: key,
      type: "readonly",
      value: values.value?.[key],
      defaultValue: undefined,
      options: [],
      searchable: false,
      clearable: false,
      uncovered: true
    }))
  ];
});
const visibleRows = computed(() => {
  const q = query.value.trim().toLowerCase();
  return rows.value.filter(row => {
    if (!q && row.category !== category.value && !(category.value === "Other" && row.uncovered)) return false;
    if (!q) return true;
    return [row.key, row.label, row.description, row.category, configValueText(row.value), ...row.options]
      .some(value => value.toLowerCase().includes(q));
  });
});
const dirtyCount = computed(() => Object.keys(modified.value).length);

function notify(message: string): void {
  toast.value = message;
  if (toastTimer !== null) clearTimeout(toastTimer);
  toastTimer = setTimeout(() => { toast.value = ""; toastTimer = null; }, 3200);
}

async function load(force = false): Promise<void> {
  const service = props.service;
  const scope = scopeGeneration;
  const current = ++generation;
  if (!values.value || force) loading.value = true;
  error.value = "";
  try {
    const result = await service.getSnapshot();
    if (!alive || current !== generation || scope !== scopeGeneration || service !== props.service) return;
    values.value = { ...result.values, ...modified.value };
    schema.value = result.schema;
    defaults.value = result.defaults;
    configPath.value = result.path;
    if (!category.value || !categories.value.includes(category.value)) category.value = categories.value[0] ?? "";
  } catch (cause) {
    if (!alive || current !== generation || scope !== scopeGeneration || service !== props.service) return;
    error.value = cause instanceof Error ? cause.message : "Unknown error";
  } finally {
    if (alive && current === generation) loading.value = false;
  }
}

function changeField(key: string, value: ConfigJsonValue): void {
  modified.value = { ...modified.value, [key]: value };
  if (values.value) values.value = { ...values.value, [key]: value };
}

function clearFieldDrafts(key: string): void {
  const json = { ...jsonDrafts.value }; delete json[key]; jsonDrafts.value = json;
  const numbers = { ...numberDrafts.value }; delete numbers[key]; numberDrafts.value = numbers;
  const selects = { ...selectDrafts.value }; delete selects[key]; selectDrafts.value = selects;
  const opened = { ...selectOpen.value }; delete opened[key]; selectOpen.value = opened;
}

function resetField(key: string): void {
  const value = defaults.value?.[key];
  if (value !== undefined) {
    clearFieldDrafts(key);
    changeField(key, value);
  }
}

function clearField(key: string): void {
  clearFieldDrafts(key);
  changeField(key, "");
}

function resetCategory(): void {
  const changes: Record<string, ConfigJsonValue> = { ...modified.value };
  for (const [key, field] of Object.entries(schema.value?.fields ?? {})) {
    if ((field.category || "general") === category.value && defaults.value?.[key] !== undefined) {
      changes[key] = defaults.value[key]!;
    }
  }
  modified.value = changes;
  for (const key of Object.keys(changes)) {
    if ((schema.value?.fields[key]?.category || "general") === category.value) clearFieldDrafts(key);
  }
  if (values.value) values.value = { ...values.value, ...changes };
  notify("Category reset to defaults. Save to apply.");
}

async function save(): Promise<void> {
  if (!dirtyCount.value || saving.value) return;
  const service = props.service;
  const scope = scopeGeneration;
  const submitted = { ...modified.value };
  saving.value = true;
  try {
    await service.updateConfig(submitted);
    if (!alive || scope !== scopeGeneration || service !== props.service) return;
    modified.value = Object.fromEntries(Object.entries(modified.value).filter(([key, value]) =>
      !(key in submitted) || JSON.stringify(value) !== JSON.stringify(submitted[key])
    ));
    await load(true);
    notify("Configuration saved.");
  } catch (cause) {
    notify("Could not save configuration: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    saving.value = false;
  }
}

async function toggleYaml(): Promise<void> {
  if (yamlMode.value) {
    yamlMode.value = false;
    return;
  }
  const service = props.service;
  const scope = scopeGeneration;
  yamlMode.value = true;
  yamlLoading.value = true;
  try {
    const result = await service.getRawConfig();
    if (!alive || scope !== scopeGeneration || service !== props.service) return;
    yamlText.value = result.yaml ?? "";
    configPath.value = result.path ?? configPath.value;
  } catch (cause) {
    yamlMode.value = false;
    notify("Could not load raw YAML: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    yamlLoading.value = false;
  }
}

async function saveYaml(): Promise<void> {
  if (yamlSaving.value) return;
  const service = props.service;
  const scope = scopeGeneration;
  yamlSaving.value = true;
  try {
    await service.updateRawConfig(yamlText.value);
    if (!alive || scope !== scopeGeneration || service !== props.service) return;
    // Android keeps pending form edits when the raw YAML editor is used.
    // Reload authoritative values while overlaying those still-unsaved edits.
    await load(true);
    notify("YAML configuration saved.");
  } catch (cause) {
    notify("Could not save YAML: " + (cause instanceof Error ? cause.message : "Unknown error"));
  } finally {
    yamlSaving.value = false;
  }
}

function beginSearchableSelect(row: ConfigRow, event: FocusEvent): void {
  selectDrafts.value = { ...selectDrafts.value, [row.key]: configValueText(row.value) };
  selectOpen.value = { ...selectOpen.value, [row.key]: true };
  (event.target as HTMLInputElement).select();
}
function updateSearchableSelectDraft(row: ConfigRow, raw: string): void {
  selectDrafts.value = { ...selectDrafts.value, [row.key]: raw };
  selectOpen.value = { ...selectOpen.value, [row.key]: true };
}
function searchableOptions(row: ConfigRow): string[] {
  const query = (selectDrafts.value[row.key] ?? "").trim().toLowerCase();
  return row.options.filter(option => !query || option.toLowerCase().includes(query));
}
function closeSearchableSelect(row: ConfigRow): void {
  selectOpen.value = { ...selectOpen.value, [row.key]: false };
}
function chooseSearchableSelect(row: ConfigRow, option: string): void {
  changeField(row.key, option);
  const drafts = { ...selectDrafts.value }; delete drafts[row.key]; selectDrafts.value = drafts;
  closeSearchableSelect(row);
}
function commitSearchableSelect(row: ConfigRow): void {
  const raw = selectDrafts.value[row.key] ?? configValueText(row.value);
  if (row.options.includes(raw)) changeField(row.key, raw);
  else if (raw !== configValueText(row.value)) notify("Choose one of the schema-provided options.");
  const drafts = { ...selectDrafts.value }; delete drafts[row.key]; selectDrafts.value = drafts;
  closeSearchableSelect(row);
}
function updateNumberDraft(row: ConfigRow, raw: string): void {
  numberDrafts.value = { ...numberDrafts.value, [row.key]: raw };
  const parsed = raw.trim() === "" ? null : Number(raw);
  if (parsed !== null && Number.isFinite(parsed)) changeField(row.key, Number.isInteger(parsed) ? Math.trunc(parsed) : parsed);
}
function commitNumberDraft(row: ConfigRow): void {
  const raw = numberDrafts.value[row.key] ?? configValueText(row.value);
  const parsed = raw.trim() === "" ? null : Number(raw);
  if (parsed === null || !Number.isFinite(parsed)) {
    const next = { ...numberDrafts.value };
    delete next[row.key];
    numberDrafts.value = next;
    return;
  }
  changeField(row.key, Number.isInteger(parsed) ? Math.trunc(parsed) : parsed);
  const next = { ...numberDrafts.value };
  delete next[row.key];
  numberDrafts.value = next;
}
function updateJsonDraft(row: ConfigRow, raw: string): void {
  jsonDrafts.value = { ...jsonDrafts.value, [row.key]: raw };
}
function commitJson(row: ConfigRow): void {
  const raw = jsonDrafts.value[row.key] ?? configValueText(row.value);
  try {
    const parsed = JSON.parse(raw) as ConfigJsonValue;
    if (row.type === "object" && (parsed === null || typeof parsed !== "object" || Array.isArray(parsed))) throw new Error("Expected a JSON object.");
    if (row.type === "list" && !Array.isArray(parsed)) throw new Error("Expected a JSON array.");
    changeField(row.key, parsed);
    const next = { ...jsonDrafts.value };
    delete next[row.key];
    jsonDrafts.value = next;
  } catch (cause) {
    notify(cause instanceof Error ? cause.message : "Invalid JSON value.");
  }
}

watch(() => props.service, () => {
  scopeGeneration++;
  generation++;
  values.value = null;
  schema.value = null;
  defaults.value = null;
  configPath.value = null;
  modified.value = {};
  jsonDrafts.value = {};
  numberDrafts.value = {};
  selectDrafts.value = {};
  selectOpen.value = {};
  yamlText.value = "";
  error.value = "";
  toast.value = "";
  category.value = "";
  query.value = "";
  yamlMode.value = false;
  void load();
});
onMounted(() => void load());
onUnmounted(() => {
  alive = false;
  generation++;
  if (toastTimer !== null) clearTimeout(toastTimer);
});
</script>

<template>
  <section class="config-page">
    <header class="config-heading">
      <div>
        <h1>Configuration</h1>
        <p class="muted">Edit the active Hermes configuration using the dashboard's schema and defaults.</p>
        <p v-if="configPath" class="muted config-path"><code>{{ configPath }}</code></p>
      </div>
      <div class="config-actions">
        <button class="control" type="button" :disabled="loading || yamlLoading" @click="load(true)">Refresh</button>
        <button class="control" type="button" @click="toggleYaml">{{ yamlMode ? "Form editor" : "Raw YAML" }}</button>
        <button v-if="!yamlMode" class="primary-button" type="button" :disabled="!dirtyCount || saving" @click="save">{{ saving ? "Saving…" : `Save ${dirtyCount || ""} changes` }}</button>
      </div>
    </header>

    <p v-if="toast" class="config-toast" role="status">{{ toast }}</p>
    <div v-if="error && !values" class="panel config-state" role="alert">
      <p>Could not load configuration: {{ error }}</p>
      <button class="control" type="button" @click="load()">Retry</button>
    </div>
    <div v-else-if="loading && !values" class="panel config-state">Loading configuration…</div>

    <template v-else-if="yamlMode">
      <div v-if="yamlLoading" class="panel config-state">Loading YAML…</div>
      <div v-else class="panel config-yaml">
        <label for="config-yaml-editor">Raw YAML</label>
        <textarea id="config-yaml-editor" v-model="yamlText" class="config-code" spellcheck="false" />
        <button class="primary-button" type="button" :disabled="yamlSaving" @click="saveYaml">{{ yamlSaving ? "Saving…" : "Save YAML" }}</button>
      </div>
    </template>

    <template v-else-if="values">
      <div class="config-toolbar">
        <input v-model="query" class="field" type="search" placeholder="Search setting, value or option…" aria-label="Search configuration">
        <span class="muted">{{ visibleRows.length }} result(s)</span>
      </div>
      <nav v-if="!query" class="config-categories" aria-label="Configuration categories">
        <button v-for="name in categories" :key="name" class="chip" :class="{ 'chip-active': category === name }" type="button" @click="category = name">
          {{ name }} <span class="config-count">{{ name === "Other" ? uncovered.length : categoryCounts[name] }}</span>
        </button>
      </nav>
      <div v-if="!visibleRows.length" class="panel config-state">No settings match this view.</div>
      <div class="config-list">
        <article v-for="row in visibleRows" :key="row.key" class="panel config-row" :class="{ 'config-row-dirty': row.key in modified }">
          <div class="config-row-heading">
            <div>
              <span v-if="query" class="config-category">{{ row.category }}</span>
              <h2>{{ row.label }}</h2>
              <p class="muted config-description">{{ row.description }}</p>
              <code class="config-key">{{ row.key }}</code>
            </div>
            <div class="config-row-actions">
              <button v-if="row.defaultValue !== undefined && JSON.stringify(row.defaultValue) !== JSON.stringify(row.value)" class="control" type="button" @click="resetField(row.key)">Reset</button>
              <button v-if="row.clearable && row.value !== ''" class="control" type="button" @click="clearField(row.key)">Clear</button>
            </div>
          </div>

          <div v-if="row.uncovered" class="config-readonly"><pre>{{ configValueText(row.value) }}</pre></div>
          <div v-else-if="row.type === 'boolean'" class="config-field">
            <span>{{ row.value === true ? "Enabled" : "Disabled" }}</span>
            <input type="checkbox" :checked="row.value === true" @change="changeField(row.key, ($event.target as HTMLInputElement).checked)">
          </div>
          <div v-else-if="row.type === 'select' && row.searchable" class="config-field config-searchable-select">
            <label :for="'config-select-' + row.key.replaceAll('.', '-')">{{ row.label }}</label>
            <div class="config-select-control">
              <input :id="'config-select-' + row.key.replaceAll('.', '-')" class="field" role="combobox" aria-autocomplete="list" :aria-expanded="!!selectOpen[row.key]" :aria-controls="'config-options-' + row.key.replaceAll('.', '-')" :value="selectDrafts[row.key] ?? configValueText(row.value)" @focus="beginSearchableSelect(row, $event)" @input="updateSearchableSelectDraft(row, ($event.target as HTMLInputElement).value)" @blur="commitSearchableSelect(row)" @keydown.escape="closeSearchableSelect(row)" @keydown.enter.prevent="commitSearchableSelect(row)">
              <div v-if="selectOpen[row.key]" :id="'config-options-' + row.key.replaceAll('.', '-')" class="config-select-options" role="listbox">
                <button v-for="option in searchableOptions(row)" :key="option" class="config-select-option" type="button" role="option" :aria-selected="option === row.value" @mousedown.prevent @click="chooseSearchableSelect(row, option)">{{ option }}</button>
                <p v-if="!searchableOptions(row).length" class="config-select-empty">No matching options</p>
              </div>
            </div>
          </div>
          <label v-else-if="row.type === 'select'" class="config-field">
            <span>{{ row.label }}</span>
            <select class="field" :value="configValueText(row.value)" @change="changeField(row.key, ($event.target as HTMLSelectElement).value)">
              <option v-for="option in row.options" :key="option" :value="option">{{ option }}</option>
            </select>
          </label>
          <label v-else-if="row.type === 'number'" class="config-field">
            <span>{{ row.label }}</span>
            <input class="field" type="text" inputmode="decimal" :value="numberDrafts[row.key] ?? configValueText(row.value)" @input="updateNumberDraft(row, ($event.target as HTMLInputElement).value)" @blur="commitNumberDraft(row)">
          </label>
          <label v-else-if="row.type === 'object' || row.type === 'list'" class="config-field config-json-field">
            <span>{{ row.label }} <small>JSON {{ row.type }}</small></span>
            <textarea class="config-code" :value="jsonDrafts[row.key] ?? JSON.stringify(row.value ?? (row.type === 'list' ? [] : {}), null, 2)" @input="updateJsonDraft(row, ($event.target as HTMLTextAreaElement).value)" @change="commitJson(row)" />
          </label>
          <label v-else class="config-field">
            <span>{{ row.label }}</span>
            <input class="field" type="text" :value="configValueText(row.value)" @input="changeField(row.key, ($event.target as HTMLInputElement).value)">
          </label>
          <span v-if="row.key in modified" class="config-dirty-note">Unsaved change</span>
        </article>
      </div>
      <footer v-if="dirtyCount" class="panel config-save-footer">
        <span>{{ dirtyCount }} change(s) pending</span>
        <button class="primary-button" type="button" :disabled="saving" @click="save">{{ saving ? "Saving…" : "Save changes" }}</button>
      </footer>
      <button v-if="category && category !== 'Other' && !query" class="control" type="button" :disabled="saving" @click="resetCategory">Reset {{ category }} to defaults</button>
      <p v-if="error" class="muted" role="status">Refresh warning: {{ error }}</p>
    </template>
  </section>
</template>

<style scoped>
.config-page{display:grid;gap:16px}.config-heading{display:flex;justify-content:space-between;align-items:flex-start;gap:16px;flex-wrap:wrap}.config-heading h1{margin:0 0 6px}.config-heading p{margin:0}.config-path{margin-top:6px!important}.config-actions,.config-toolbar,.config-row-heading,.config-row-actions,.config-field,.config-save-footer{display:flex;align-items:center;gap:10px}.config-actions{flex-wrap:wrap}.config-toolbar{justify-content:space-between}.config-toolbar input{flex:1;min-width:180px}.config-categories{display:flex;gap:8px;overflow-x:auto;padding:2px 0 8px}.config-count{opacity:.7;font-size:.8em}.config-list{display:grid;gap:10px}.config-row{display:grid;gap:12px}.config-row-dirty{outline:1px solid var(--md-sys-color-primary)}.config-row-heading{justify-content:space-between;align-items:flex-start}.config-row-heading h2{font-size:1rem;margin:2px 0}.config-description{margin:2px 0 5px}.config-key{font-size:.75rem;opacity:.7;overflow-wrap:anywhere}.config-row-actions{flex-wrap:wrap}.config-category{font-size:.75rem;color:var(--md-sys-color-primary)}.config-field{justify-content:space-between;flex-wrap:wrap}.config-field>.field{flex:1;min-width:180px}.config-searchable-select{display:grid;align-items:stretch}.config-select-control{position:relative;width:100%}.config-select-options{position:absolute;inset-inline:0;top:calc(100% + 4px);z-index:5;max-height:260px;overflow:auto;padding:5px;border:1px solid var(--md-sys-color-outline-variant);border-radius:12px;background:var(--md-sys-color-surface-container-high);box-shadow:0 8px 24px #0002}.config-select-option{display:block;width:100%;padding:9px 12px;text-align:start;border:0;border-radius:8px;background:transparent;color:var(--md-sys-color-on-surface);cursor:pointer}.config-select-option:hover,.config-select-option:focus-visible{background:var(--md-sys-color-secondary-container);outline:0}.config-select-empty{padding:8px 12px;margin:0;color:var(--md-sys-color-on-surface-variant)}.config-json-field{display:grid;align-items:stretch}.config-code{width:100%;min-height:110px;resize:vertical;border:1px solid var(--md-sys-color-outline);border-radius:var(--md-sys-shape-corner-small);background:var(--md-sys-color-surface-container-low);color:var(--md-sys-color-on-surface);padding:12px;font: .88rem/1.5 ui-monospace,monospace;box-sizing:border-box}.config-yaml{display:grid;gap:12px}.config-yaml .config-code{min-height:55vh}.config-readonly pre{white-space:pre-wrap;overflow-wrap:anywhere;margin:0}.config-state{padding:24px}.config-toast{position:sticky;top:8px;z-index:2;padding:10px 14px;border-radius:12px;background:var(--md-sys-color-secondary-container);color:var(--md-sys-color-on-secondary-container)}.config-dirty-note{font-size:.78rem;color:var(--md-sys-color-primary)}.config-save-footer{justify-content:space-between;position:sticky;bottom:12px;z-index:1}.config-field input[type=checkbox]{width:20px;height:20px;accent-color:var(--md-sys-color-primary)}@media(max-width:640px){.config-heading{display:grid}.config-actions{width:100%}.config-actions>*{flex:1}.config-row-heading{display:grid}.config-row-actions{justify-content:flex-start}}
</style>
