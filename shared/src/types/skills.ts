export interface Skill {
  name: string;
  description: string | null;
  category: string | null;
  enabled: boolean;
  content: string | null;
  source: string | null;
  pinned: boolean | null;
  linked_files: string[] | null;
  locked: boolean | null;
}
export interface SkillContentResponse { name: string; content: string; }
export interface SaveSkillContentRequest { name: string; content: string; }
export interface ToggleSkillRequest { name: string; enabled: boolean; }
export interface LockSkillRequest { name: string; locked: boolean; profile?: string | null; }
export interface LockSkillResponse { ok: boolean; name: string; locked: boolean; }
export interface SkillHubUninstallRequest { name: string; profile?: string | null; }

export interface HubSkill {
  name: string;
  description: string | null;
  source: string | null;
  category: string | null;
  identifier: string | null;
  trust_level: string | null;
  repo: string | null;
  tags: string[] | null;
}
export interface SkillHubInstalledEntry {
  name: string | null;
  trust_level: string | null;
  scan_verdict: string | null;
}
export interface SkillHubSearchResponse {
  results: HubSkill[];
  source_counts: Record<string, number> | null;
  timed_out: string[];
  installed: Record<string, SkillHubInstalledEntry> | null;
}
export interface SkillHubSource {
  id: string;
  label: string | null;
  rate_limited: boolean | null;
  available: boolean | null;
  searchable: boolean | null;
}
export interface SkillHubSourcesResponse {
  sources: SkillHubSource[];
  index_available: boolean | null;
  featured: HubSkill[];
  installed: Record<string, SkillHubInstalledEntry> | null;
}
export interface SkillHubPreviewResponse {
  name: string;
  skill_md: string;
  description: string;
  identifier: string;
  files: string[];
}
export interface SkillScanFinding {
  severity: string;
  category: string;
  file: string | null;
  line: number | null;
  description: string | null;
}
export interface SkillScanResponse {
  identifier: string;
  name: string | null;
  source: string | null;
  trust_level: string | null;
  verdict: string | null;
  summary: string | null;
  policy: string | null;
  policy_reason: string | null;
  findings: SkillScanFinding[];
  severity_counts: Record<string, number>;
}
