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
