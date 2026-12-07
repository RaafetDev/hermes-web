import { describe, expect, it } from "vitest";
import {
  normalizeSkill, normalizeSkills, normalizeSkillHubSearch, normalizeSkillHubSources,
  normalizeSkillScan, normalizeSkillHubPreview, normalizeSkillContent, normalizeLockSkill
} from "./skills.js";

describe("skills DTO normalization", () => {
  it("preserves installed skill metadata and nullable fields", () => {
    expect(normalizeSkill({
      name: "weather", description: "Forecast skill", category: "utilities", enabled: true,
      source: "hub", pinned: true, linked_files: ["SKILL.md"], locked: false
    })).toMatchObject({ name: "weather", enabled: true, source: "hub", pinned: true, linked_files: ["SKILL.md"], locked: false });
    expect(normalizeSkills([{ name: "weather", enabled: true }, { name: "", enabled: false }])).toHaveLength(1);
  });

  it("normalizes Hub search results, source counts, timeouts and installed metadata", () => {
    expect(normalizeSkillHubSearch({
      results: [{ name: "calendar", identifier: "repo/calendar", trust_level: "verified" }],
      source_counts: { official: 3 }, timed_out: ["community"],
      installed: { "repo/calendar": { name: "calendar", trust_level: "verified", scan_verdict: "safe" } }
    })).toMatchObject({
      results: [{ name: "calendar", identifier: "repo/calendar", trust_level: "verified" }],
      source_counts: { official: 3 }, timed_out: ["community"],
      installed: { "repo/calendar": { name: "calendar", scan_verdict: "safe" } }
    });
  });

  it("normalizes Hub sources, previews, scans and scan findings", () => {
    expect(normalizeSkillHubSources({ index_available: true, sources: [{ id: "official", rate_limited: false, available: true, searchable: true }], featured: [{ name: "calendar" }] })).toMatchObject({
      index_available: true, sources: [{ id: "official", available: true }], featured: [{ name: "calendar" }]
    });
    expect(normalizeSkillHubPreview({ name: "calendar", skill_md: "# Calendar", files: ["SKILL.md"] })).toMatchObject({ name: "calendar", skill_md: "# Calendar", files: ["SKILL.md"] });
    expect(normalizeSkillScan({ identifier: "repo/calendar", verdict: "safe", policy: "allow", findings: [{ severity: "low", category: "metadata", line: 4 }], severity_counts: { low: 1 } })).toMatchObject({
      verdict: "safe", policy: "allow", findings: [{ severity: "low", category: "metadata", line: 4 }], severity_counts: { low: 1 }
    });
  });

  it("normalizes editor content and lock responses", () => {
    expect(normalizeSkillContent({ name: "weather", content: "# Weather" })).toEqual({ name: "weather", content: "# Weather" });
    expect(normalizeLockSkill({ ok: true, name: "weather", locked: true })).toEqual({ ok: true, name: "weather", locked: true });
  });
});
