export const VOICE_LIVE_ENGINES = ["gpt-live", "grok-live", "gemini-live", "elevenlabs-live"] as const;
export const VOICE_LIVE_AUTO_ORDER = ["gpt-live", "grok-live", "gemini-live"] as const;
export const VOICE_LIVE_PREWARMABLE = ["grok-live", "gemini-live", "elevenlabs-live"] as const;

export type VoiceLiveEngine = typeof VOICE_LIVE_ENGINES[number];
export type VoiceLiveMode = "auto" | "chained" | VoiceLiveEngine;
export type VoiceLiveReleaseOutcome = "confirmed" | "handed_off" | "unconfirmed" | "unknown";

export interface LiveEngineCredentials {
  subscription: boolean;
  api_key: boolean;
  nous?: boolean | null;
}

export interface LiveEngineStatus {
  available: boolean;
  reason?: string | null;
  source?: string | null;
  auth?: string | null;
  credentials?: LiveEngineCredentials | null;
  nous_login?: string | null;
  model: string;
  voice: string;
}

export interface VoiceLiveStatusResponse {
  ok: boolean;
  selected: string | null;
  mode: string | null;
  available: boolean;
  reason?: string | null;
  source?: string | null;
  auth?: string | null;
  credentials?: LiveEngineCredentials | null;
  nous_login?: string | null;
  model?: string | null;
  voice?: string | null;
  greeting: boolean;
  engines: Partial<Record<VoiceLiveEngine, LiveEngineStatus>>;
}

export interface NormalizedVoiceLiveStatus extends VoiceLiveStatusResponse {
  selected: VoiceLiveMode;
  mode: VoiceLiveMode;
  engines: Partial<Record<VoiceLiveEngine, LiveEngineStatus>>;
}

export interface VoiceLiveHistoryContent {
  type: string;
  text: string;
}

export interface VoiceLiveHistoryMessage {
  type: string;
  role: string;
  content: VoiceLiveHistoryContent[];
}

export interface VoiceLiveSessionRequest {
  engine: VoiceLiveEngine;
  sdp?: string;
  history?: VoiceLiveHistoryMessage[];
  model?: string;
  voice?: string;
  resume_handle?: string;
  no_search?: boolean;
}

export interface VoiceLiveWebRtcSession {
  id?: string | null;
}

export interface VoiceLiveTransportDescription {
  type?: string | null;
  sdp?: string | null;
}

export interface LiveAuthFallback {
  reason?: string | null;
  detail?: string | null;
  from?: string | null;
  to?: string | null;
}

export interface VoiceLiveSessionResponse {
  ok: boolean;
  engine?: string | null;
  greeting?: string | null;
  session?: VoiceLiveWebRtcSession | null;
  transport?: VoiceLiveTransportDescription | null;
  protocol?: string | null;
  release_id?: string | null;
  token?: string | null;
  url?: string | null;
  ws_url?: string | null;
  session_update?: unknown;
  expires_at?: unknown;
  model?: string | null;
  voice?: string | null;
  resumed?: boolean | null;
  auth_fallback?: LiveAuthFallback | null;
}

export interface VoiceLiveReleaseRequest {
  engine: VoiceLiveEngine;
  release_id: string;
}

export interface VoiceLiveReleaseResponse {
  ok: boolean;
  outcome?: VoiceLiveReleaseOutcome | string | null;
  usage?: unknown;
}

export interface GeminiLiveModel {
  id: string;
  label: string;
  description: string;
  conversational: boolean;
}

export interface GeminiLiveModelsResponse {
  ok: boolean;
  available: boolean;
  models: GeminiLiveModel[];
  default?: string | null;
}

export interface VoiceLiveApiKeyRejected {
  kind: "api_key_rejected";
  message: string;
  key?: string | null;
}

export function isVoiceLiveEngine(value: unknown): value is VoiceLiveEngine {
  return typeof value === "string" && (VOICE_LIVE_ENGINES as readonly string[]).includes(value);
}

export function parseVoiceLiveMode(value: unknown): VoiceLiveMode | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase().replaceAll("_", "-");
  if (normalized === "auto" || normalized === "chained" || isVoiceLiveEngine(normalized)) return normalized;
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function engineStatus(value: unknown): LiveEngineStatus {
  const row = isRecord(value) ? value : {};
  const rawCredentials = isRecord(row.credentials) ? row.credentials : null;
  const credentials = rawCredentials ? {
    subscription: rawCredentials.subscription === true,
    api_key: rawCredentials.api_key === true,
    ...(typeof rawCredentials.nous === "boolean" ? { nous: rawCredentials.nous } : {})
  } : null;
  return {
    available: row.available === true,
    reason: typeof row.reason === "string" ? row.reason : null,
    source: typeof row.source === "string" ? row.source : null,
    auth: typeof row.auth === "string" ? row.auth : null,
    credentials,
    nous_login: typeof row.nous_login === "string" ? row.nous_login : null,
    model: typeof row.model === "string" ? row.model : "",
    voice: typeof row.voice === "string" ? row.voice : ""
  };
}

function resolveAutoMode(engines: Partial<Record<VoiceLiveEngine, LiveEngineStatus>>): VoiceLiveMode {
  return VOICE_LIVE_AUTO_ORDER.find(engine => engines[engine]?.available === true) ?? "chained";
}

/** Normalize the legacy GPT-Live-only response and ignore unknown engine keys, matching Android. */
export function normalizeVoiceLiveStatus(raw: unknown): NormalizedVoiceLiveStatus {
  const value = isRecord(raw) ? raw : {};
  const rawEngines = isRecord(value.engines) ? value.engines : {};
  const engines: Partial<Record<VoiceLiveEngine, LiveEngineStatus>> = {};
  for (const engine of VOICE_LIVE_ENGINES) {
    if (engine in rawEngines) engines[engine] = engineStatus(rawEngines[engine]);
  }
  const legacy = Object.keys(rawEngines).length === 0;
  const top = engineStatus(value);
  if (legacy) engines["gpt-live"] = top;

  const rawSelected = parseVoiceLiveMode(value.selected);
  const rawMode = parseVoiceLiveMode(value.mode);
  const legacyMode: VoiceLiveMode | null = legacy ? (value.available === true ? "gpt-live" : "chained") : null;
  const selected: VoiceLiveMode =
    rawSelected ?? (rawMode === "auto" ? "auto" : rawMode ?? legacyMode ?? "chained");
  const mode: VoiceLiveMode =
    rawMode === "auto" ? resolveAutoMode(engines)
      : rawMode ?? (rawSelected === "auto" ? resolveAutoMode(engines) : rawSelected ?? legacyMode ?? "chained");

  return {
    ok: value.ok === true,
    selected,
    mode,
    available: value.available === true,
    reason: typeof value.reason === "string" ? value.reason : null,
    source: typeof value.source === "string" ? value.source : null,
    auth: typeof value.auth === "string" ? value.auth : null,
    credentials: top.credentials,
    nous_login: typeof value.nous_login === "string" ? value.nous_login : null,
    model: typeof value.model === "string" ? value.model : null,
    voice: typeof value.voice === "string" ? value.voice : null,
    greeting: value.greeting === true,
    engines
  };
}

export function availableVoiceLiveEngines(status: NormalizedVoiceLiveStatus): VoiceLiveEngine[] {
  return VOICE_LIVE_ENGINES.filter(engine => status.engines[engine]?.available === true);
}

/** The gateway's resolved mode, not the selected preference, determines which engine can start next. */
export function activeVoiceLiveEngine(status: NormalizedVoiceLiveStatus): VoiceLiveEngine | null {
  if (!isVoiceLiveEngine(status.mode)) return null;
  const engine = status.mode;
  const row = status.engines[engine];
  return row ? (row.available ? engine : null) : (status.available ? engine : null);
}

export function voiceLiveApiKeyRejected(detail: unknown): VoiceLiveApiKeyRejected | null {
  if (!isRecord(detail) || detail.kind !== "api_key_rejected") return null;
  return {
    kind: "api_key_rejected",
    message: typeof detail.message === "string" ? detail.message : "",
    key: typeof detail.key === "string" ? detail.key : null
  };
}
