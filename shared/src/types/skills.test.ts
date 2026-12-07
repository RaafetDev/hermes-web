import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeSkill, normalizeSkills, normalizeSkillHubSearch, normalizeSkillHubSources,
  normalizeSkillScan, normalizeSkillHubPreview, normalizeSkillContent, normalizeLockSkill
} from "./skills.ts";

test("preserves installed skill metadata and nullable fields", () => {
  const skill = normalizeSkill({ name: "weather", description: "Forecast skill", category: "utilities", enabled: true, source: "hub", pinned: true, linked_files: ["SKILL.md"], locked: false });
  assert.equal(skill.name, "weather");
  assert.equal(skill.enabled, true);
  assert.equal(skill.source, "hub");
  assert.equal(skill.pinned, true);
  assert.deepEqual(skill.linked_files, ["SKILL.md"]);
  assert.equal(skill.locked, false);
  assert.equal(normalizeSkills([{ name: "weather", enabled: true }, { name: "", enabled: false }]).length, 1);
});

test("normalizes Hub search results, source counts, timeouts and installed metadata", () => {
  const result = normalizeSkillHubSearch({
    results: [{ name: "calendar", identifier: "repo/calendar", trust_level: "verified" }],
    source_counts: { official: 3 }, timed_out: ["community"],
    installed: { "repo/calendar": { name: "calendar", trust_level: "verified", scan_verdict: "safe" } }
  });
  assert.equal(result.results[0]?.identifier, "repo/calendar");
  assert.equal(result.source_counts?.official, 3);
  assert.deepEqual(result.timed_out, ["community"]);
  assert.equal(result.installed?.["repo/calendar"]?.scan_verdict, "safe");
});

test("normalizes Hub sources, previews, scans and findings", () => {
  const sources = normalizeSkillHubSources({ index_available: true, sources: [{ id: "official", rate_limited: false, available: true, searchable: true }], featured: [{ name: "calendar" }] });
  assert.equal(sources.index_available, true);
  assert.equal(sources.sources[0]?.available, true);
  assert.equal(sources.featured[0]?.name, "calendar");
  assert.equal(normalizeSkillHubPreview({ name: "calendar", skill_md: "# Calendar", files: ["SKILL.md"] }).skill_md, "# Calendar");
  const scan = normalizeSkillScan({ identifier: "repo/calendar", verdict: "safe", policy: "allow", findings: [{ severity: "low", category: "metadata", line: 4 }], severity_counts: { low: 1 } });
  assert.equal(scan.verdict, "safe");
  assert.equal(scan.findings[0]?.line, 4);
  assert.equal(scan.severity_counts.low, 1);
});

test("normalizes editor content and lock responses", () => {
  assert.deepEqual(normalizeSkillContent({ name: "weather", content: "# Weather" }), { name: "weather", content: "# Weather" });
  assert.deepEqual(normalizeLockSkill({ ok: true, name: "weather", locked: true }), { ok: true, name: "weather", locked: true });
});
