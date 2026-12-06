import { mkdir, writeFile } from "node:fs/promises";
import { compareUpstream, getLatestUpstreamCommit, mapUpstreamPath, readUpstreamConfig } from "./upstream-lib.js";

const config = await readUpstreamConfig();
const latest = await getLatestUpstreamCommit(config);
const date = latest.commit.author?.date ?? "unknown";
const compareUrl = `https://github.com/${config.repository}/compare/${config.baselineCommit}...${latest.sha}`;

let body: string;
if (latest.sha === config.baselineCommit) {
  body = [
    "# Upstream impact report",
    "",
    "No upstream changes were found.",
    "",
    `Baseline: \`${config.baselineCommit}\``,
    `Checked: ${new Date().toISOString()}`
  ].join("\n");
} else {
  const comparison = await compareUpstream(config, latest.sha);
  const files = comparison.files ?? [];
  const rows = files.map((file) =>
    `| ${file.status} | ${file.additions} | ${file.deletions} | \`${file.filename}\` | ${mapUpstreamPath(file.filename)} |`
  );
  body = [
    "# Upstream impact report",
    "",
    `- Repository: ${config.repository}`,
    `- Previous baseline: \`${config.baselineCommit}\``,
    `- New upstream commit: \`${latest.sha}\``,
    `- Commit date: ${date}`,
    `- Commit message: ${latest.commit.message.split("\n")[0]}`,
    `- Commits ahead: ${comparison.ahead_by}`,
    `- Changed files listed by compare API: ${files.length}`,
    `- Compare URL: ${compareUrl}`,
    "",
    "## Changed source paths and likely web impact",
    "",
    "| Status | Additions | Deletions | Upstream path | Suggested web area |",
    "|---|---:|---:|---|---|",
    ...rows,
    "",
    "## Required review",
    "",
    "This report is a triage aid, not an automatic port. For every changed source file, inspect the new implementation and its imports/callers, compare models and serialized fields, identify changed endpoint/RPC contracts, update the feature parity matrix, and add regression tests. Path mapping is only a routing hint; it does not infer semantic equivalence.",
    "",
    "Do not update the pinned baseline until affected web modules have been reviewed and reconciled."
  ].join("\n");
}

await mkdir("reports", { recursive: true });
const output = `reports/upstream-impact-${latest.sha.slice(0, 12)}.md`;
await writeFile(output, body + "\n", "utf8");
console.log(`Wrote ${output}`);
