import { describe, expect, it } from "vitest";
import { filterSkills, extractSkillCategories, extractSkillSources } from "./skillFilters";
import type { Skill } from "@hermes-web/shared/types";

const skills: Skill[] = [
  { name: "Alpha", description: "Writes notes", category: "Writing", enabled: true, content: null, source: "builtin", pinned: true, linked_files: [], locked: false },
  { name: "Beta", description: "Searches data", category: "Research", enabled: false, content: null, source: "hub", pinned: null, linked_files: null, locked: true }
];

describe("skill filters", () => {
  it("filters query, enabled state, category and source together", () => {
    expect(filterSkills(skills, { query: "SEARCH", status: "disabled", category: "Research", source: "hub" })).toEqual([skills[1]]);
    expect(filterSkills(skills, { query: "missing", status: "all", category: null, source: null })).toEqual([]);
  });
  it("extracts unique sorted categories and sources", () => {
    expect(extractSkillCategories(skills)).toEqual(["Research", "Writing"]);
    expect(extractSkillSources(skills)).toEqual(["builtin", "hub"]);
  });
});
