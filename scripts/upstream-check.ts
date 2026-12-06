import { getLatestUpstreamCommit, readUpstreamConfig } from "./upstream-lib.js";

const config = await readUpstreamConfig();
const latest = await getLatestUpstreamCommit(config);
const date = latest.commit.author?.date ?? "date unavailable";

console.log(`Upstream: ${config.repository}`);
console.log(`Pinned baseline: ${config.baselineCommit}`);
console.log(`Latest main:     ${latest.sha}`);
console.log(`Latest commit:   ${latest.commit.message.split("\n")[0]}`);
console.log(`Commit date:     ${date}`);

if (latest.sha === config.baselineCommit) {
  console.log("Status: UP TO DATE");
} else {
  console.log("Status: UPSTREAM ADVANCED — run npm run upstream:diff and npm run upstream:report");
  if (process.argv.includes("--strict")) process.exitCode = 2;
}
