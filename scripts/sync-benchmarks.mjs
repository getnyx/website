#!/usr/bin/env node
/**
 * Copy published benchmark bundles from a getnyx/benchmarks checkout into
 * data/benchmarks/, which the marketing and benchmark apps read at build time.
 * Only validated, indexed runs are copied, and only the files the sites serve:
 * run.json, cases.json (gzipped) and the normalized findings. Raw scanner output and logs
 * stay in the benchmarks repository and R2.
 *
 * Usage: BENCHMARKS_REPO=/path/to/benchmarks node scripts/sync-benchmarks.mjs
 */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data/benchmarks");
const RUN_ID_RE = /^\d{8}-\d{6}-(stable|nightly)-[a-z0-9-]+-[0-9a-f]{8}$/;

function gitHead(dir) {
  try {
    const head = fs.readFileSync(path.join(dir, ".git/HEAD"), "utf8").trim();
    if (!head.startsWith("ref: ")) return head;
    return fs.readFileSync(path.join(dir, ".git", head.slice(5)), "utf8").trim();
  } catch {
    return null;
  }
}

const repo = process.env.BENCHMARKS_REPO;
if (!repo) {
  console.error("set BENCHMARKS_REPO to a checkout of getnyx/benchmarks");
  process.exit(1);
}
const src = path.join(repo, "results");
const index = JSON.parse(fs.readFileSync(path.join(src, "index.json"), "utf8"));
fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(path.join(OUT, "runs"), { recursive: true });
let n = 0;
for (const r of index.runs) {
  if (!RUN_ID_RE.test(r.run_id)) throw new Error(`refusing run id ${r.run_id}`);
  const from = path.join(src, "runs", r.run_id);
  const to = path.join(OUT, "runs", r.run_id);
  fs.mkdirSync(path.join(to, "findings"), { recursive: true });
  fs.copyFileSync(path.join(from, "run.json"), path.join(to, "run.json"));
  // Case lists are stored compressed: Juliet's runs to tens of megabytes as
  // plain JSON, over the size a static asset may have, and they compress ~50x.
  fs.writeFileSync(path.join(to, "cases.json.gz"), zlib.gzipSync(fs.readFileSync(path.join(from, "cases.json")), { level: 9 }));
  for (const f of fs.readdirSync(path.join(from, "findings"))) {
    if (/^[a-z0-9-]+\.json\.gz$/.test(f)) fs.copyFileSync(path.join(from, "findings", f), path.join(to, "findings", f));
  }
  n++;
}
// The methodology is rendered by both sites, so it travels with the data.
// The pages that render it supply their own h1, so the document's title heading is dropped.
fs.writeFileSync(
  path.join(OUT, "METHODOLOGY.md"),
  fs.readFileSync(path.join(repo, "METHODOLOGY.md"), "utf8").replace(/^\s*#\s[^\n]*\n+/, ""),
);
const harness = { repository: "https://github.com/getnyx/benchmarks", commit: gitHead(repo) };
fs.writeFileSync(path.join(OUT, "source.json"), JSON.stringify(harness, null, 1) + "\n");
fs.writeFileSync(path.join(OUT, "index.json"), JSON.stringify(index, null, 1) + "\n");
console.log(`synced ${n} run(s) into data/benchmarks`);
