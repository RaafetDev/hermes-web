import { readFile } from "node:fs/promises";
import { readUpstreamConfig } from "./upstream-lib.js";

const config = await readUpstreamConfig();
const schema = JSON.parse(await readFile(
  new URL("../shared/src/schemas/gateway.openrpc.json", import.meta.url),
  "utf8"
)) as {
  openrpc?: string;
  methods?: Array<{ name?: string }>;
  components?: { schemas?: Record<string, unknown> };
};
const methodsSource = await readFile(new URL("../shared/src/gateway/methods.ts", import.meta.url), "utf8");
const mobileMethods = [...methodsSource.matchAll(/^\s+\w+:\s*"[^"]+",?$/gm)];

if (schema.openrpc !== "1.3.2") throw new Error(`Unexpected OpenRPC version: ${schema.openrpc}`);
if (schema.methods?.length !== 265) throw new Error(`Expected 265 methods, found ${schema.methods?.length ?? 0}`);
if (Object.keys(schema.components?.schemas ?? {}).length !== 926) {
  throw new Error(`Expected 926 component schemas, found ${Object.keys(schema.components?.schemas ?? {}).length}`);
}
const names = schema.methods.map((method) => method.name).filter((name): name is string => typeof name === "string");
if (new Set(names).size !== names.length) throw new Error("OpenRPC contract contains duplicate method names");
if (mobileMethods.length !== 103) throw new Error(`Expected 103 mobile method constants, found ${mobileMethods.length}`);

console.log(`Contract OK: ${schema.openrpc}, ${names.length} methods, 926 schemas, 103 mobile method constants.`);
console.log(`Pinned source: ${config.repository}@${config.baselineCommit}`);
