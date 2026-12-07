export interface Skill {
  name: string; description: string | null; category: string | null; enabled: boolean; content: string | null;
  source: string | null; pinned: boolean | null; linked_files: string[] | null; locked: boolean | null;
}
export interface HubSkill {
  name: string; description: string | null; source: string | null; category: string | null; identifier: string | null;
  trust_level: string | null; repo: string | null; tags: string[] | null;
}
export interface SkillHubInstalledEntry { name: string | null; trust_level: string | null; scan_verdict: string | null }
export interface SkillHubSearchResponse {
  results: HubSkill[]; source_counts: Record<string, number> | null; timed_out: string[] | null;
  installed: Record<string, SkillHubInstalledEntry> | null;
}
export interface SkillHubSource {
  id: string; label: string | null; rate_limited: boolean | null; available: boolean | null; searchable: boolean | null;
}
export interface SkillHubSourcesResponse {
  sources: SkillHubSource[]; index_available: boolean | null; featured: HubSkill[]; installed: Record<string, SkillHubInstalledEntry> | null;
}
export interface SkillScanFinding { severity: string; category: string; file: string | null; line: number | null; description: string | null }
export interface SkillScanResponse {
  identifier: string; name: string | null; source: string | null; trust_level: string | null; verdict: string | null;
  summary: string | null; policy: string | null; policy_reason: string | null; findings: SkillScanFinding[];
  severity_counts: Record<string, number>;
}
export interface SkillHubPreviewResponse { name: string; skill_md: string; description: string; identifier: string; files: string[] }
export interface SkillContentResponse { name: string; content: string }
export interface LockSkillResponse { ok: boolean; name: string; locked: boolean }

type Rec = Record<string, unknown>;
const rec = (v: unknown): Rec => typeof v === "object" && v !== null && !Array.isArray(v) ? v as Rec : {};
const str = (v: unknown): string | null => typeof v === "string" ? v : null;
const bool = (v: unknown): boolean | null => typeof v === "boolean" ? v : null;
const num = (v: unknown): number | null => typeof v === "number" && Number.isFinite(v) ? v : null;
const strings = (v: unknown): string[] | null => Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : null;
function numberMap(value: unknown): Record<string, number> | null {
  if (value == null) return null;
  return Object.fromEntries(Object.entries(rec(value)).filter((entry): entry is [string, number] => typeof entry[1] === "number" && Number.isFinite(entry[1])));
}
function normalizeInstalled(value: unknown): Record<string, SkillHubInstalledEntry> | null {
  if (value == null) return null;
  return Object.fromEntries(Object.entries(rec(value)).map(([key,item]) => {
    const r=rec(item);return [key,{name:str(r.name),trust_level:str(r.trust_level),scan_verdict:str(r.scan_verdict)}];
  }));
}
export function normalizeSkill(value: unknown): Skill {
  const r=rec(value);
  return {name:str(r.name)??"",description:str(r.description),category:str(r.category),enabled:bool(r.enabled)??false,
    content:str(r.content),source:str(r.source),pinned:bool(r.pinned),linked_files:strings(r.linked_files),locked:bool(r.locked)};
}
export function normalizeSkills(value: unknown): Skill[] {
  return Array.isArray(value)?value.map(normalizeSkill).filter(skill=>skill.name.length>0):[];
}
export function normalizeHubSkill(value: unknown): HubSkill {
  const r=rec(value);
  return {name:str(r.name)??"",description:str(r.description),source:str(r.source),category:str(r.category),
    identifier:str(r.identifier),trust_level:str(r.trust_level),repo:str(r.repo),tags:strings(r.tags)};
}
export function normalizeSkillHubSearch(value: unknown): SkillHubSearchResponse {
  const r=rec(value);
  return {results:Array.isArray(r.results)?r.results.map(normalizeHubSkill):[],source_counts:numberMap(r.source_counts),
    timed_out:strings(r.timed_out),installed:normalizeInstalled(r.installed)};
}
export function normalizeSkillHubSources(value: unknown): SkillHubSourcesResponse {
  const r=rec(value);
  return {sources:Array.isArray(r.sources)?r.sources.map(item=>{const s=rec(item);return {id:str(s.id)??"",label:str(s.label),
      rate_limited:bool(s.rate_limited),available:bool(s.available),searchable:bool(s.searchable)}}):[],
    index_available:bool(r.index_available),featured:Array.isArray(r.featured)?r.featured.map(normalizeHubSkill):[],
    installed:normalizeInstalled(r.installed)};
}
export function normalizeSkillScan(value: unknown): SkillScanResponse {
  const r=rec(value);
  return {identifier:str(r.identifier)??"",name:str(r.name),source:str(r.source),trust_level:str(r.trust_level),verdict:str(r.verdict),
    summary:str(r.summary),policy:str(r.policy),policy_reason:str(r.policy_reason),
    findings:Array.isArray(r.findings)?r.findings.map(item=>{const f=rec(item);return {severity:str(f.severity)??"unknown",
      category:str(f.category)??"general",file:str(f.file),line:num(f.line),description:str(f.description)}}):[],
    severity_counts:numberMap(r.severity_counts)??{}};
}
export function normalizeSkillHubPreview(value: unknown): SkillHubPreviewResponse {
  const r=rec(value);
  return {name:str(r.name)??"",skill_md:str(r.skill_md)??"",description:str(r.description)??"",
    identifier:str(r.identifier)??"",files:strings(r.files)??[]};
}
export function normalizeSkillContent(value: unknown): SkillContentResponse {
  const r=rec(value);return {name:str(r.name)??"",content:str(r.content)??""};
}
export function normalizeLockSkill(value: unknown): LockSkillResponse {
  const r=rec(value);return {ok:bool(r.ok)??false,name:str(r.name)??"",locked:bool(r.locked)??false};
}
