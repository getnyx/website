// Seed the LOCAL dev D1 and R2 (the .wrangler/state that `wrangler dev --env dev` uses).
// Never touches Cloudflare: getPlatformProxy runs Miniflare on this machine.
//   pnpm --filter @getnyx/api seed:local
import { readFileSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";
import { getPlatformProxy } from "wrangler";

const root = new URL("../../../data/", import.meta.url).pathname;
const proxy = await getPlatformProxy({ configPath: new URL("../wrangler.jsonc", import.meta.url).pathname, environment: "dev", persist: true });
const { DB, ARTIFACTS } = proxy.env;

// Apply migrations the way `wrangler d1 migrations apply` does, in the same d1_migrations
// table, so either tool can be used. A database created before that table existed has
// 0001 already applied.
await DB.prepare("CREATE TABLE IF NOT EXISTS d1_migrations (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT UNIQUE, applied_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP NOT NULL)").run();
const dir = new URL("../migrations/", import.meta.url);
const files = readdirSync(dir).filter((f) => f.endsWith(".sql")).sort();
const applied = new Set((await DB.prepare("SELECT name FROM d1_migrations").all()).results.map((r) => r.name));
if (!applied.size && (await DB.prepare("SELECT name FROM sqlite_master WHERE type = 'table' AND name = 'jobs'").first())) {
  await DB.prepare("INSERT INTO d1_migrations (name) VALUES (?)").bind(files[0]).run();
  applied.add(files[0]);
}
const fresh = [];
for (const file of files.filter((f) => !applied.has(f))) {
  const sql = readFileSync(new URL(file, dir), "utf8").split("\n").filter((l) => !l.trim().startsWith("--")).join("\n");
  for (const s of sql.split(/;\s*\n/).map((x) => x.trim()).filter(Boolean)) await DB.prepare(s).run();
  await DB.prepare("INSERT INTO d1_migrations (name) VALUES (?)").bind(file).run();
  fresh.push(file);
}

let n = 0;
const put = async (key, file) => {
  await ARTIFACTS.put(key, readFileSync(file), { httpMetadata: { contentType: "application/json" } });
  n++;
};
await put("benchmarks/index.json", join(root, "benchmarks", "index.json"));
const runs = join(root, "benchmarks", "runs");
for (const id of readdirSync(runs)) {
  for (const f of readdirSync(join(runs, id))) if (statSync(join(runs, id, f)).isFile()) await put(`benchmarks/runs/${id}/${f}`, join(runs, id, f));
}
console.log(`seeded ${n} local R2 objects${fresh.length ? `; applied ${fresh.join(", ")}` : ""}`);
await proxy.dispose();
