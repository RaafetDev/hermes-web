export interface LocalModelsStatus {
  enabled: boolean;
  tag: string | null;
  updateAvailable: boolean;
  runtimeInstalled: boolean;
  runtimeBackend: string | null;
  serverRunning: boolean;
  serverBaseUrl: string | null;
  activeModelId: string | null;
  loadedModels: Record<string, string>;
  models: LocalStagedModel[];
  modelsDir: string | null;
}

export interface LocalStagedModel {
  id: string;
  sizeBytes: number;
  sizeLabel: string | null;
}

export interface LocalModelsHardware {
  uma: boolean;
  vramTotalBytes: number;
  vramUsableBytes: number;
  ramTotalBytes: number;
  ramAvailableBytes: number;
  vramLabel: string | null;
  gpuName: string | null;
  gpuUtilPercent: number | null;
  vramUsedBytes: number | null;
}

export interface LocalModelJob {
  jobId: string;
  kind: string;
  target: string;
  modelId: string | null;
  status: "running" | "paused" | "done" | "error" | string;
  phase: string;
  detail: string;
  totalBytes: number | null;
  doneBytes: number;
  percent: number | null;
  bytesPerSec: number | null;
  etaSeconds: number | null;
  error: string | null;
  pauseRequested: boolean;
  canPause: boolean;
  canResume: boolean;
}

export interface LocalModelJobsResponse {
  jobs: LocalModelJob[];
}

export interface LocalModelJobIdBody {
  jobId: string;
}

export interface LocalModelJobActionResponse {
  ok?: boolean;
  paused?: boolean;
  resumed?: boolean;
}
