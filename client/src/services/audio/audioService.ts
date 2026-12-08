import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { AudioTranscriptionResponse } from "@hermes-web/shared/types";

export const AUDIO_TRANSCRIPTION_MIN_TIMEOUT_MS = 180_000;
export const AUDIO_TRANSCRIPTION_MAX_TIMEOUT_MS = 600_000;
export const AUDIO_TRANSCRIPTION_RETRY_DELAY_MS = 750;

export function audioTranscriptionTimeoutMs(dataUrl: string): number {
  return Math.min(AUDIO_TRANSCRIPTION_MAX_TIMEOUT_MS, Math.max(
    AUDIO_TRANSCRIPTION_MIN_TIMEOUT_MS, Math.ceil(dataUrl.length / 10)
  ));
}
function delay(ms: number): Promise<void> { return new Promise(resolve => setTimeout(resolve, ms)); }
export interface AudioTranscriptionServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  profile?: string | null;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
}
/** Server-side speech-to-text relay, matching the Android desktop-compatible data URL contract. */
export class HermesAudioService {
  private readonly client: HermesHttpClient;
  constructor(options: AudioTranscriptionServiceOptions) {
    const baseFetcher = options.fetcher ?? fetch;
    const retryingFetcher: typeof fetch = async (input, init) => {
      try { return await baseFetcher(input, init); }
      catch (cause) {
        // Fetch rejects with TypeError when the connection was never established.
        // Never retry HTTP responses or explicit aborts: the server may already have processed them.
        if (!(cause instanceof TypeError) || init?.signal?.aborted) throw cause;
        await delay(AUDIO_TRANSCRIPTION_RETRY_DELAY_MS);
        return baseFetcher(input, init);
      }
    };
    this.client = new HermesHttpClient({ ...options, fetcher: retryingFetcher });
  }
  async transcribe(dataUrl: string, mimeType: string): Promise<string> {
    if (!dataUrl.startsWith("data:") || !dataUrl.includes(";base64,")) throw new TypeError("Audio must be supplied as a base64 data URL.");
    if (!mimeType.trim()) throw new TypeError("Audio MIME type is required.");
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), audioTranscriptionTimeoutMs(dataUrl));
    try {
      const result = await this.client.request<AudioTranscriptionResponse>("api/audio/transcribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ data_url: dataUrl, mime_type: mimeType }),
        signal: controller.signal
      });
      return result.transcript?.trim() ?? "";
    } catch (cause) {
      if (controller.signal.aborted) throw new Error("Audio transcription timed out. Try a shorter recording.");
      throw cause;
    } finally { clearTimeout(timer); }
  }
}
