import { HermesHttpClient, type HermesHttpClientOptions, type RestAuthentication } from "../http/httpClient";
import type { AudioTranscriptionResponse } from "@hermes-web/shared/types";

export interface HermesAudioServiceOptions {
  endpoint: HermesHttpClientOptions["endpoint"];
  authentication: RestAuthentication;
  customHeaders?: Readonly<Record<string, string>>;
  fetcher?: typeof fetch;
  profile?: string | null;
}

/** Server-side voice-note transcription using the active Hermes profile's STT provider. */
export class HermesAudioService {
  private readonly client: HermesHttpClient;

  constructor(options: HermesAudioServiceOptions) {
    this.client = new HermesHttpClient(options);
  }

  transcribeAudio(dataUrl: string, mimeType: string): Promise<AudioTranscriptionResponse> {
    if (!dataUrl.startsWith("data:") || !dataUrl.includes(";base64,")) {
      throw new TypeError("Audio transcription requires a base64 data URL.");
    }
    if (!mimeType.toLowerCase().startsWith("audio/") && mimeType.toLowerCase() !== "video/webm") {
      throw new TypeError("Voice note must use an audio MIME type.");
    }
    const encoded = dataUrl.slice(dataUrl.indexOf(",") + 1);
    const padding = encoded.endsWith("==") ? 2 : encoded.endsWith("=") ? 1 : 0;
    const decodedBytes = Math.floor(encoded.length * 3 / 4) - padding;
    if (decodedBytes <= 0) throw new TypeError("Audio recording is empty.");
    if (decodedBytes > 25 * 1024 * 1024) throw new RangeError("Audio recording exceeds the 25 MiB server limit.");
    return this.client.request("api/audio/transcribe", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data_url: dataUrl, mime_type: mimeType })
    });
  }
}
