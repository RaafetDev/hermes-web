import { HermesApiError, HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import {
  normalizeVoiceLiveStatus,
  isVoiceLiveEngine,
  type GeminiLiveModelsResponse,
  type VoiceLiveEngine,
  type VoiceLiveHistoryMessage,
  type VoiceLiveReleaseResponse,
  type VoiceLiveSessionRequest,
  type VoiceLiveSessionResponse,
  type VoiceLiveStatusResponse,
  type NormalizedVoiceLiveStatus
} from "@hermes-web/shared/types";

export interface HermesVoiceLiveServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}

/** Profile-scoped REST access to the gateway-owned Live Voice broker. Vendor credentials stay on Hermes. */
export class HermesVoiceLiveService {
  private readonly client: HermesHttpClient;
  private readonly releasedIds = new Set<string>();

  constructor(options: HermesVoiceLiveServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  async fetchStatus(): Promise<NormalizedVoiceLiveStatus> {
    const raw = await this.client.request<VoiceLiveStatusResponse>("api/audio/voice-live/status");
    return normalizeVoiceLiveStatus(raw);
  }

  createSession(
    engine: VoiceLiveEngine,
    options: {
      sdp?: string;
      history?: readonly VoiceLiveHistoryMessage[];
      model?: string | null;
      voice?: string | null;
      resumeHandle?: string;
      noSearch?: boolean;
    } = {}
  ): Promise<VoiceLiveSessionResponse> {
    if (!isVoiceLiveEngine(engine)) throw new TypeError("Unsupported live voice engine");
    const history = options.history?.length ? [...options.history] : undefined;
    const body: VoiceLiveSessionRequest = {
      engine,
      ...(options.sdp ? { sdp: options.sdp } : {}),
      ...(history ? { history } : {}),
      ...(options.model?.trim() ? { model: options.model.trim() } : {}),
      ...(options.voice?.trim() ? { voice: options.voice.trim() } : {}),
      ...(options.resumeHandle ? { resume_handle: options.resumeHandle } : {}),
      ...(options.noSearch ? { no_search: true } : {})
    };
    return this.client.request<VoiceLiveSessionResponse>("api/audio/voice-live/session", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(SESSION_TIMEOUT_MS)
    });
  }

  async releaseSession(engine: VoiceLiveEngine, releaseId: string): Promise<VoiceLiveReleaseResponse> {
    if (!isVoiceLiveEngine(engine)) throw new TypeError("Unsupported live voice engine");
    if (!releaseId.trim() || this.releasedIds.has(releaseId)) {
      return { ok: true, outcome: "unknown" };
    }
    this.releasedIds.add(releaseId);
    try {
      return await this.client.request<VoiceLiveReleaseResponse>("api/audio/voice-live/release", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ engine, release_id: releaseId })
      });
    } catch (error) {
      if (error instanceof HermesApiError && (error.status === 404 || error.status === 405)) {
        return { ok: true, outcome: "unknown" };
      }
      throw error;
    }
  }

  async fetchGeminiModels(includeAll = false): Promise<GeminiLiveModelsResponse> {
    const query = new URLSearchParams({ include_all: String(includeAll) });
    const raw = await this.client.request<unknown>(`api/audio/voice-live/gemini/models?${query.toString()}`);
    if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
      throw new Error("Hermes returned an invalid Gemini Live model catalogue");
    }
    const value = raw as Record<string, unknown>;
    if (!Array.isArray(value.models)) throw new Error("Hermes returned an invalid Gemini Live model list");
    const models = value.models.map(item => {
      if (typeof item !== "object" || item === null || Array.isArray(item) || typeof (item as Record<string, unknown>).id !== "string") {
        throw new Error("Hermes returned a Gemini Live model without its required ID");
      }
      const row = item as Record<string, unknown>;
      return {
        id: row.id as string,
        label: typeof row.label === "string" ? row.label : "",
        description: typeof row.description === "string" ? row.description : "",
        conversational: typeof row.conversational === "boolean" ? row.conversational : true
      };
    });
    return {
      ok: value.ok === true,
      available: value.available === true,
      models,
      default: typeof value.default === "string" ? value.default : null
    };
  }
}

export const VOICE_LIVE_SESSION_TIMEOUT_MS = 45_000;
const SESSION_TIMEOUT_MS = VOICE_LIVE_SESSION_TIMEOUT_MS;
