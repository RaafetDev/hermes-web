import { compareUpstream, getLatestUpstreamCommit, mapUpstreamPath, readUpstreamConfig } from "./upstream-lib.js";

const config = await readUpstreamConfig();
const latest = await getLatestUpstreamCommit(config);
if (latest.sha === config.baselineCommit) {
  console.log("No upstream changes since the pinned baseline.");
} else {
  const comparison = await compareUpstream(config, latest.sha);
  console.log(`${comparison.status}: ${comparison.ahead_by} commits ahead, ${comparison.behind_by} behind`);
  console.log(`Changed files returned: ${comparison.files?.length ?? 0}`);
  for (const file of comparison.files ?? []) {
    console.log(`${file.status.padEnd(8)} +${file.additions}/-${file.deletions}  ${file.filename}`);
    console.log(`         -> ${mapUpstreamPath(file.filename)}`);
    if (file.previous_filename) console.log(`         renamed from ${file.previous_filename}`);
  }
  console.log(`Compare: https://github.com/${config.repository}/compare/${config.baselineCommit}...${latest.sha}`);
}
