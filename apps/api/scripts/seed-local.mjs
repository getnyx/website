// Seed the LOCAL dev D1 and R2 (the .wrangler/state that `wrangler dev --env dev` uses).
// Never touches Cloudflare: getPlatformProxy runs Miniflare on this machine.
//   pnpm --filter @getnyx/api seed:local
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";

const root = new URL("../../../data/", import.meta.url).pathname;
const proxy = await getPlatformProxy({ configPath: new URL("../wrangler.jsonc", import.meta.url).pathname, environment: "dev", persist: true });
const { DB, ARTIFACTS } = proxy.env;

const sql = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
const have = await DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'jobs'").first();
if (!have) for (const s of sql.split(/;\s*\n/).map((x) => x.trim()).filter(Boolean)) await DB.prepare(s).run();

let n = 0;
const put = async (key, file) => {
  await ARTIFACTS.put(key, readFileSync(file), { httpMetadata: { contentType: "application/json" } });
  n++;
};
for (const f of readdirSync(join(root, "demo"))) if (f.endsWith(".json") && f !== "allowlist.json") await put(`preloaded/${f}`, join(root, "demo", f));
await put("benchmarks/index.json", join(root, "benchmarks", "index.json"));
const runs = join(root, "benchmarks", "runs");
for (const id of readdirSync(runs)) {
  for (const f of readdirSync(join(runs, id))) if (statSync(join(runs, id, f)).isFile()) await put(`benchmarks/runs/${id}/${f}`, join(runs, id, f));
}
console.log(`seeded ${n} local R2 objects${have ? "" : " and applied migrations"}`);
await proxy.dispose();
