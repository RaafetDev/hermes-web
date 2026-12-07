export interface LocalStagedModel { id: string; sizeBytes: number; sizeLabel: string | null }
export interface LocalModelsStatus {
  enabled: boolean; tag: string | null; updateAvailable: boolean; runtimeInstalled: boolean;
  runtimeBackend: string | null; serverRunning: boolean; serverBaseUrl: string | null;
  activeModelId: string | null; loadedModels: Record<string, string>; models: LocalStagedModel[]; modelsDir: string | null;
}
export interface LocalModelsHardware {
  uma: boolean; vramTotalBytes: number; vramUsableBytes: number; ramTotalBytes: number; ramAvailableBytes: number;
  vramLabel: string | null; gpuName: string | null; gpuUtilPercent: number | null; vramUsedBytes: number | null;
}
export interface LocalModelJob {
  jobId: string; kind: string; target: string; modelId: string | null; status: string; phase: string; detail: string;
  totalBytes: number | null; doneBytes: number; percent: number | null; bytesPerSec: number | null; etaSeconds: number | null;
  error: string | null; pauseRequested: boolean; canPause: boolean; canResume: boolean;
  isActive: boolean;
}
export interface LocalModelJobsResponse { jobs: LocalModelJob[] }
export interface LocalModelJobActionResponse { ok: boolean | null; paused: boolean | null; resumed: boolean | null }

type Rec = Record<string, unknown>;
const rec = (value: unknown): Rec => typeof value === "object" && value !== null && !Array.isArray(value) ? value as Rec : {};
const str = (value: unknown): string | null => typeof value === "string" ? value : null;
const num = (value: unknown): number | null => typeof value === "number" && Number.isFinite(value) ? value : null;
const bool = (value: unknown, fallback = false): boolean => typeof value === "boolean" ? value : fallback;

export function normalizeLocalModelsStatus(value: unknown): LocalModelsStatus {
  const r=rec(value), loaded=rec(r.loadedModels);
  return {
    enabled:bool(r.enabled),tag:str(r.tag),updateAvailable:bool(r.updateAvailable),runtimeInstalled:bool(r.runtimeInstalled),
    runtimeBackend:str(r.runtimeBackend),serverRunning:bool(r.serverRunning),serverBaseUrl:str(r.serverBaseUrl),
    activeModelId:str(r.activeModelId),
    loadedModels:Object.fromEntries(Object.entries(loaded).filter((entry):entry is [string,string]=>typeof entry[1]==="string")),
    models:Array.isArray(r.models)?r.models.map(item=>{const m=rec(item);return {id:str(m.id)??"",sizeBytes:num(m.sizeBytes)??0,sizeLabel:str(m.sizeLabel)}}).filter(m=>m.id.length>0):[],
    modelsDir:str(r.modelsDir)
  };
}
export function normalizeLocalModelsHardware(value: unknown): LocalModelsHardware {
  const r=rec(value);
  return {
    uma:bool(r.uma),vramTotalBytes:num(r.vramTotalBytes)??0,vramUsableBytes:num(r.vramUsableBytes)??0,
    ramTotalBytes:num(r.ramTotalBytes)??0,ramAvailableBytes:num(r.ramAvailableBytes)??0,
    vramLabel:str(r.vramLabel),gpuName:str(r.gpuName),gpuUtilPercent:num(r.gpuUtilPercent),vramUsedBytes:num(r.vramUsedBytes)
  };
}
export function normalizeLocalModelJob(value: unknown): LocalModelJob {
  const r=rec(value), status=str(r.status)??"running";
  return {
    jobId:str(r.jobId)??"",kind:str(r.kind)??"",target:str(r.target)??"",modelId:str(r.modelId),status,
    phase:str(r.phase)??"",detail:str(r.detail)??"",totalBytes:num(r.totalBytes),doneBytes:num(r.doneBytes)??0,
    percent:num(r.percent),bytesPerSec:num(r.bytesPerSec),etaSeconds:num(r.etaSeconds),error:str(r.error),
    pauseRequested:bool(r.pauseRequested),canPause:bool(r.canPause),canResume:bool(r.canResume),
    isActive:status==="running"||status==="paused"
  };
}
export function normalizeLocalModelJobs(value: unknown): LocalModelJobsResponse {
  const r=rec(value);
  return {jobs:Array.isArray(r.jobs)?r.jobs.map(normalizeLocalModelJob).filter(job=>job.jobId.length>0):[]};
}
export function normalizeLocalModelJobAction(value: unknown): LocalModelJobActionResponse {
  const r=rec(value);
  return {ok:typeof r.ok==="boolean"?r.ok:null,paused:typeof r.paused==="boolean"?r.paused:null,resumed:typeof r.resumed==="boolean"?r.resumed:null};
}
