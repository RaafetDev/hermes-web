import type { Skill } from "@hermes-web/shared/types";

export type SkillStatusFilter = "all" | "enabled" | "disabled";

export interface SkillFilters {
  query: string;
  status: SkillStatusFilter;
  category: string | null;
  source: string | null;
}

export function extractSkillCategories(skills: readonly Skill[]): string[] {
  return [...new Set(skills.map(skill => skill.category).filter((value): value is string => Boolean(value)))].sort((a,b)=>a.localeCompare(b));
}

export function extractSkillSources(skills: readonly Skill[]): string[] {
  return [...new Set(skills.map(skill => skill.source).filter((value): value is string => Boolean(value)))].sort((a,b)=>a.localeCompare(b));
}

export function filterSkills(skills: readonly Skill[], filters: SkillFilters): Skill[] {
  const query = filters.query.trim().toLocaleLowerCase();
  return skills.filter(skill => {
    const matchesQuery = !query || skill.name.toLocaleLowerCase().includes(query) ||
      (skill.description ?? "").toLocaleLowerCase().includes(query);
    const matchesStatus = filters.status === "all" ||
      (filters.status === "enabled" ? skill.enabled : !skill.enabled);
    const matchesCategory = filters.category === null || skill.category === filters.category;
    const matchesSource = filters.source === null || skill.source === filters.source;
    return matchesQuery && matchesStatus && matchesCategory && matchesSource;
  });
}
