<script setup lang="ts">
import { computed, onMounted, ref } from "vue";
import type {
  CronBlueprint,
  CronBlueprintField,
  CronJob,
  CreateCronJobRequest,
  UpdateCronJobRequest,
  DeliveryTarget
} from "@hermes-web/shared/types";
import { HermesApiError } from "../../services/http/httpClient";
import { HermesCronService } from "../../services/cron/cronService";

const props = defineProps<{ service: HermesCronService; isNew: boolean; jobId: string | null }>();
const emit = defineEmits<{ close: []; saved: [] }>();

interface EditorState {
  name: string;
  schedule: string;
  prompt: string;
  deliver: string;
  skills: string;
  model: string;
  provider: string;
  base_url: string;
  script: string;
  workdir: string;
  timezone: string;
  grace_minutes: string;
  catch_up: "default" | "run" | "skip";
  no_agent: boolean;
  runContinuity: boolean;
  monitorMode: "off" | "script" | "url";
  monitor_script: string;
  monitor_url: string;
  selectedBlueprintKey: string | null;
  blueprintValues: Record<string, string>;
}

function blankEditor(): EditorState {
  return {
    name: "", schedule: "", prompt: "", deliver: "local", skills: "", model: "",
    provider: "", base_url: "", script: "", workdir: "", timezone: "",
    grace_minutes: "", catch_up: "default", no_agent: false, runContinuity: false,
    monitorMode: "off", monitor_script: "", monitor_url: "",
    selectedBlueprintKey: null, blueprintValues: {}
  };
}

const editor = ref<EditorState>(blankEditor());
const blueprints = ref<CronBlueprint[]>([]);
const deliveryTargets = ref<DeliveryTarget[]>([]);
const loading = ref(false);
const saving = ref(false);
const error = ref("");
const notice = ref("");
const scheduleError = ref<string | null>(null);
const promptError = ref(false);
const initialSnapshot = ref("");
const selectedBlueprint = computed(() => blueprints.value.find(item => item.key === editor.value.selectedBlueprintKey) ?? null);
const deliveryOptions = computed(() => {
  const values = ["origin", ...deliveryTargets.value.map(item => item.id)];
  if (!values.includes("local")) values.push("local");
  return values;
});
const deliveryLabels = computed(() => new Map([
  ["origin", "origin"],
  ...deliveryTargets.value.map(item => [item.id, item.name?.trim() || item.id] as [string, string])
]));

function primitiveText(value: unknown): string {
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  return "";
}

function extractScheduleForEditor(job: CronJob): string {
  const schedule = job.schedule;
  if (typeof schedule === "string" || typeof schedule === "number" || typeof schedule === "boolean") return String(schedule);
  if (schedule && typeof schedule === "object" && "value" in schedule) {
    const value = (schedule as { value?: unknown }).value;
    if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") return String(value);
  }
  if (schedule && typeof schedule === "object" && "display" in schedule) {
    const display = (schedule as { display?: unknown }).display;
    if (typeof display === "string" || typeof display === "number" || typeof display === "boolean") return String(display);
  }
  return job.schedule_display ?? "";
}

function populateFromJob(job: CronJob): void {
  editor.value = {
    ...blankEditor(),
    name: job.name,
    schedule: extractScheduleForEditor(job),
    prompt: job.prompt ?? "",
    deliver: job.deliver ?? "local",
    skills: (job.skills ?? []).join("\n"),
    model: job.model ?? "",
    provider: job.provider ?? "",
    base_url: job.base_url ?? "",
    script: job.script ?? "",
    workdir: job.workdir ?? "",
    timezone: job.timezone ?? "",
    grace_minutes: job.grace_minutes == null ? "" : String(job.grace_minutes),
    catch_up: job.catch_up === true ? "run" : job.catch_up === false ? "skip" : "default",
    no_agent: job.no_agent ?? false,
    runContinuity: job.context_from?.includes("self") ?? false,
    monitorMode: job.monitor_script?.trim() ? "script" : job.monitor_url?.trim() ? "url" : "off",
    monitor_script: job.monitor_script ?? "",
    monitor_url: job.monitor_url ?? ""
  };
}

async function loadEditor(): Promise<void> {
  loading.value = true;
  error.value = "";
  notice.value = "";
  const requests: Promise<unknown>[] = [
    props.service.getCronDeliveryTargets().then(result => { deliveryTargets.value = result.targets ?? []; })
      .catch(() => { deliveryTargets.value = []; })
  ];
  if (props.isNew) {
    requests.push(props.service.getCronBlueprints().then(result => { blueprints.value = result.blueprints ?? []; })
      .catch(cause => { notice.value = cause instanceof Error ? cause.message : "Blueprint catalog is unavailable; a blank job can still be created."; }));
  } else if (props.jobId) {
    requests.push(props.service.getCronJob(props.jobId).then(populateFromJob));
  }
  try {
    await Promise.all(requests);
    initialSnapshot.value = JSON.stringify(editor.value);
  } catch (cause) {
    error.value = cause instanceof Error ? cause.message : "Could not load this cron job.";
  } finally {
    loading.value = false;
  }
}

function setField<K extends keyof EditorState>(key: K, value: EditorState[K]): void {
  editor.value = { ...editor.value, [key]: value };
  if (key === "schedule") scheduleError.value = null;
  if (key === "prompt" || key === "skills" || key === "script") promptError.value = false;
  if (key === "monitor_script" && typeof value === "string" && value.trim()) {
    editor.value.monitor_url = "";
    editor.value.monitorMode = "script";
  }
  if (key === "monitor_url" && typeof value === "string" && value.trim()) {
    editor.value.monitor_script = "";
    editor.value.monitorMode = "url";
  }
}

function selectBlueprint(key: string): void {
  const selectedKey = key || null;
  const blueprint = blueprints.value.find(item => item.key === selectedKey);
  editor.value = {
    ...editor.value,
    selectedBlueprintKey: selectedKey,
    blueprintValues: Object.fromEntries((blueprint?.fields ?? []).map(field => [field.name, primitiveText(field.default)]))
  };
}

function setBlueprintValue(name: string, value: string): void {
  editor.value.blueprintValues = { ...editor.value.blueprintValues, [name]: value };
}

function setMonitorMode(mode: EditorState["monitorMode"]): void {
  editor.value = {
    ...editor.value,
    monitorMode: mode,
    monitor_script: mode === "script" ? editor.value.monitor_script : "",
    monitor_url: mode === "url" ? editor.value.monitor_url : ""
  };
}

function toggleNoAgent(): void {
  const next = !editor.value.no_agent;
  editor.value = {
    ...editor.value,
    no_agent: next,
    monitorMode: next ? "off" : editor.value.monitorMode,
    monitor_script: next ? "" : editor.value.monitor_script,
    monitor_url: next ? "" : editor.value.monitor_url
  };
}

function parseLines(value: string): string[] {
  return value.split(/\r?\n/).map(line => line.trim()).filter(Boolean);
}

function responseMessage(cause: unknown): string {
  if (cause instanceof HermesApiError) {
    const body = cause.responseBody;
    if (body && typeof body === "object" && "detail" in body) {
      const detail = (body as { detail?: unknown }).detail;
      if (typeof detail === "string") return detail;
    }
    if (typeof body === "string" && body.trim()) return body;
    return cause.message;
  }
  return cause instanceof Error ? cause.message : "The cron job could not be saved.";
}

function close(): void {
  const changed = JSON.stringify(editor.value) !== initialSnapshot.value;
  if (!props.isNew && changed && !window.confirm("Discard changes to this cron job?")) return;
  emit("close");
}

async function save(): Promise<void> {
  const value = editor.value;
  const blueprint = selectedBlueprint.value;
  if (!blueprint && !value.schedule.trim()) {
    scheduleError.value = "A schedule is required.";
    return;
  }
  if (props.isNew && !blueprint && !value.prompt.trim() && !value.skills.trim() && !value.script.trim()) {
    promptError.value = true;
    return;
  }
  let graceMinutes: number | null = null;
  if (value.grace_minutes.trim()) {
    const parsed = Number(value.grace_minutes.trim());
    if (!Number.isInteger(parsed) || parsed < 0 || parsed > 1440) {
      error.value = "Grace window must be a whole number between 0 and 1440 minutes.";
      return;
    }
    graceMinutes = parsed;
  }

  saving.value = true;
  error.value = "";
  notice.value = "";
  try {
    if (props.isNew && blueprint) {
      await props.service.instantiateBlueprint({
        blueprint: blueprint.key,
        values: value.blueprintValues
      });
    } else if (props.isNew) {
      const request: CreateCronJobRequest = {
        name: value.name,
        schedule: value.schedule,
        prompt: value.prompt,
        deliver: value.deliver,
        skills: parseLines(value.skills),
        model: value.model.trim() || null,
        provider: value.provider.trim() || null,
        base_url: value.base_url.trim() || null,
        script: value.script.trim() || null,
        workdir: value.workdir.trim() || null,
        timezone: value.timezone.trim() || null,
        grace_minutes: graceMinutes,
        catch_up: value.catch_up === "run" ? true : value.catch_up === "skip" ? false : null,
        no_agent: value.no_agent,
        context_from: value.runContinuity ? ["self"] : null,
        monitor_script: value.monitor_script.trim() || null,
        monitor_url: value.monitor_url.trim() || null
      };
      const created = await props.service.createCronJob(request);
      const monitorUpdates: Record<string, unknown> = {};
      if (value.monitor_script.trim()) monitorUpdates.monitor_script = value.monitor_script.trim();
      if (value.monitor_url.trim()) monitorUpdates.monitor_url = value.monitor_url.trim();
      if (Object.keys(monitorUpdates).length) {
        try {
          await props.service.updateCronJob(created.id, { updates: monitorUpdates });
        } catch (cause) {
          await props.service.deleteCronJob(created.id);
          throw cause;
        }
      }
    } else if (props.jobId) {
      const updates: Record<string, unknown> = {};
      if (value.name !== "") updates.name = value.name;
      updates.schedule = value.schedule;
      updates.prompt = value.prompt;
      updates.deliver = value.deliver;
      updates.skills = parseLines(value.skills);
      updates.model = value.model.trim() || null;
      updates.provider = value.provider.trim() || null;
      updates.base_url = value.base_url.trim() || null;
      updates.script = value.script.trim() || null;
      updates.workdir = value.workdir.trim() || null;
      updates.timezone = value.timezone.trim() || null;
      updates.grace_minutes = graceMinutes;
      updates.catch_up = value.catch_up === "run" ? true : value.catch_up === "skip" ? false : null;
      updates.no_agent = value.no_agent;
      updates.context_from = value.runContinuity ? ["self"] : null;
      updates.monitor_script = value.monitor_script.trim() || null;
      updates.monitor_url = value.monitor_url.trim() || null;
      const request: UpdateCronJobRequest = { updates };
      await props.service.updateCronJob(props.jobId, request);
    }
    emit("saved");
  } catch (cause) {
    const message = responseMessage(cause);
    if (message.toLowerCase().includes("require a prompt, skill, or script")) {
      promptError.value = true;
    } else if (message.toLowerCase().includes("invalid schedule")) {
      scheduleError.value = message.split("\n")[0]!.replace(/Use:\s*$/, "").replace(/\.$/, "").trim();
    } else {
      error.value = message;
    }
  } finally {
    saving.value = false;
  }
}

function fieldLabel(field: CronBlueprintField): string {
  return field.label?.trim() || field.name;
}

onMounted(() => void loadEditor());
</script>

<template>
  <div class="cron-editor-scrim" role="presentation" @click.self="close" @keydown.esc="close" tabindex="-1">
    <section class="cron-editor" role="dialog" aria-modal="true" :aria-label="isNew ? 'Create cron job' : 'Edit cron job'">
      <header class="cron-editor-header">
        <h2>{{ isNew ? "Create scheduled job" : "Edit scheduled job" }}</h2>
        <button class="control" type="button" :disabled="saving" @click="close">Close</button>
      </header>
      <p v-if="error" class="cron-editor-error" role="alert">{{ error }}</p>
      <p v-if="notice" class="muted" role="status">{{ notice }}</p>
      <div v-if="loading" class="cron-editor-loading">Loading job settings…</div>
      <form v-else class="cron-editor-form" @submit.prevent="save">
        <template v-if="isNew && blueprints.length">
          <label class="field">
            <span class="field-label">Start from blueprint</span>
            <select class="field-input" :value="editor.selectedBlueprintKey ?? ''" @change="selectBlueprint(($event.target as HTMLSelectElement).value)">
              <option value="">Blank job</option>
              <option v-for="item in blueprints" :key="item.key" :value="item.key">{{ item.title }}</option>
            </select>
          </label>
          <p v-if="selectedBlueprint?.description" class="muted">{{ selectedBlueprint.description }}</p>
        </template>

        <template v-if="selectedBlueprint">
          <div v-for="field in selectedBlueprint.fields ?? []" :key="field.name" class="field">
            <label class="field-label" :for="'blueprint-' + field.name">{{ fieldLabel(field) }}</label>
            <input
              v-if="field.name === 'deliver' || !['enum', 'weekdays'].includes(field.type ?? '')"
              :id="'blueprint-' + field.name"
              class="field-input"
              :list="field.name === 'deliver' ? 'cron-delivery-options' : undefined"
              :value="editor.blueprintValues[field.name] ?? ''"
              :placeholder="field.type === 'time' ? 'HH:MM' : undefined"
              @input="setBlueprintValue(field.name, ($event.target as HTMLInputElement).value)"
            />
            <select
              v-else
              :id="'blueprint-' + field.name"
              class="field-input"
              :value="editor.blueprintValues[field.name] ?? ''"
              @change="setBlueprintValue(field.name, ($event.target as HTMLSelectElement).value)"
            >
              <option value="">Select…</option>
              <option v-for="option in field.options ?? []" :key="option" :value="option">{{ option }}</option>
            </select>
            <small v-if="field.help" class="muted">{{ field.help }}</small>
          </div>
        </template>

        <template v-else>
          <label class="field">
            <span class="field-label">Name</span>
            <input v-model="editor.name" class="field-input" type="text" />
          </label>
          <label class="field">
            <span class="field-label">Schedule (cron expression)</span>
            <input v-model="editor.schedule" class="field-input" type="text" placeholder="0 9 * * *" :aria-invalid="scheduleError !== null" />
            <small v-if="scheduleError !== null" class="cron-editor-error">{{ scheduleError || "A schedule is required." }}</small>
          </label>
          <label class="field">
            <span class="field-label">Prompt</span>
            <textarea v-model="editor.prompt" class="field-input cron-editor-textarea" :aria-invalid="promptError" />
            <small v-if="promptError" class="cron-editor-error">A prompt, skill, or script is required for a new job.</small>
          </label>
          <label class="field">
            <span class="field-label">Delivery target</span>
            <input v-model="editor.deliver" class="field-input" list="cron-delivery-options" />
            <datalist id="cron-delivery-options">
              <option v-for="option in deliveryOptions" :key="option" :value="option">{{ deliveryLabels.get(option) }}</option>
            </datalist>
            <small class="muted">Choose a target or enter the server-supported target value.</small>
          </label>
          <label class="field">
            <span class="field-label">Skills (one per line)</span>
            <textarea v-model="editor.skills" class="field-input cron-editor-textarea cron-editor-textarea-small" />
          </label>
          <label class="field">
            <span class="field-label">Model</span>
            <input v-model="editor.model" class="field-input" type="text" />
          </label>
          <label class="field">
            <span class="field-label">Provider</span>
            <input v-model="editor.provider" class="field-input" type="text" />
          </label>
          <label class="field">
            <span class="field-label">Base URL</span>
            <input v-model="editor.base_url" class="field-input" type="url" />
          </label>
          <label class="field">
            <span class="field-label">Script path</span>
            <input v-model="editor.script" class="field-input" type="text" />
          </label>
          <label class="field">
            <span class="field-label">Working directory</span>
            <input v-model="editor.workdir" class="field-input" type="text" />
          </label>
          <label class="field">
            <span class="field-label">Timezone</span>
            <input v-model="editor.timezone" class="field-input" type="text" placeholder="IANA timezone" />
          </label>
          <label class="field">
            <span class="field-label">Grace window (minutes)</span>
            <input v-model="editor.grace_minutes" class="field-input" type="number" min="0" max="1440" step="1" />
          </label>
          <label class="field">
            <span class="field-label">Missed-run policy</span>
            <select v-model="editor.catch_up" class="field-input">
              <option value="default">Default</option>
              <option value="run">Run missed job</option>
              <option value="skip">Skip missed job</option>
            </select>
          </label>
          <label class="cron-editor-check">
            <input v-model="editor.no_agent" type="checkbox" @change="toggleNoAgent" />
            <span>No agent (script-only job)</span>
          </label>
          <label class="cron-editor-check">
            <input v-model="editor.runContinuity" type="checkbox" />
            <span>Run continuity — inject this job's previous output into its next run</span>
          </label>
          <label class="field">
            <span class="field-label">Monitor mode</span>
            <select :value="editor.monitorMode" class="field-input" :disabled="editor.no_agent" @change="setMonitorMode(($event.target as HTMLSelectElement).value as EditorState['monitorMode'])">
              <option value="off">Off</option>
              <option value="script">Monitor script output</option>
              <option value="url">Monitor URL changes</option>
            </select>
          </label>
          <label v-if="editor.monitorMode === 'script'" class="field">
            <span class="field-label">Monitor script path</span>
            <input v-model="editor.monitor_script" class="field-input" type="text" :disabled="editor.no_agent" />
          </label>
          <label v-if="editor.monitorMode === 'url'" class="field">
            <span class="field-label">Monitor URL</span>
            <input v-model="editor.monitor_url" class="field-input" type="url" :disabled="editor.no_agent" />
          </label>
          <p class="muted">Monitor script and monitor URL are mutually exclusive. Monitor mode cannot be used with No agent.</p>
        </template>

        <footer class="cron-editor-actions">
          <button class="control" type="button" :disabled="saving" @click="close">Cancel</button>
          <button class="primary-button" type="submit" :disabled="saving">{{ saving ? "Saving…" : "Save job" }}</button>
        </footer>
      </form>
    </section>
  </div>
</template>

<style scoped>
.cron-editor-scrim { position: fixed; inset: 0; z-index: 20; display: grid; place-items: center; padding: 16px; background: #0008; }
.cron-editor { width: min(760px, 100%); max-height: min(92vh, 900px); overflow: auto; border: 1px solid var(--md-sys-color-outline-variant); border-radius: var(--hermes-shape-large); background: var(--md-sys-color-surface); color: var(--md-sys-color-on-surface); box-shadow: 0 18px 48px #0005; }
.cron-editor-header { position: sticky; top: 0; z-index: 1; display: flex; align-items: center; justify-content: space-between; gap: 12px; padding: 16px 20px; border-bottom: 1px solid var(--md-sys-color-outline-variant); background: var(--md-sys-color-surface); }
.cron-editor-header h2 { margin: 0; }
.cron-editor-form { display: grid; gap: 14px; padding: 20px; }
.cron-editor-form .field { display: grid; gap: 6px; }
.cron-editor-textarea { min-height: 120px; resize: vertical; }
.cron-editor-textarea-small { min-height: 84px; }
.cron-editor-check { display: flex; align-items: flex-start; gap: 10px; }
.cron-editor-check input { margin-top: 4px; }
.cron-editor-actions { position: sticky; bottom: 0; display: flex; justify-content: flex-end; gap: 10px; padding: 14px 0 0; background: var(--md-sys-color-surface); }
.cron-editor-error { color: var(--hermes-status-error); }
.cron-editor-loading { padding: 28px; text-align: center; }
.cron-editor > .cron-editor-error, .cron-editor > .muted { margin: 16px 20px 0; }
</style>
