export interface AudioTranscriptionResponse {
  ok: boolean;
  transcript?: string | null;
  provider?: string | null;
}
