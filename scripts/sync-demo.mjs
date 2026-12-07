#!/usr/bin/env node
/**
 * Refresh the demo's preloaded results in data/demo/.
 *
 * Inputs:
 *   BENCHMARKS_REPO  checkout of getnyx/benchmarks (for demo/allowlist.json)
 *   DEMO_RESULTS     directory holding <target>.json written by
 *                    scripts/demo_normalize.py, plus <target>.sarif from Nyx
 *
 * Only targets on the allowlist are copied, and only when the result names the
 * exact allowlisted repository and commit and says it is preloaded. Anything
 * else stops the sync, so a stale or foreign result never reaches the site.
 *
 * Usage: BENCHMARKS_REPO=../benchmarks DEMO_RESULTS=/tmp/demo node scripts/sync-demo.mjs
 */
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "data/demo");
const { BENCHMARKS_REPO: repo, DEMO_RESULTS: results } = process.env;
if (!repo || !results) {
  console.error("set BENCHMARKS_REPO and DEMO_RESULTS");
  process.exit(1);
}

const allowlist = JSON.parse(fs.readFileSync(path.join(repo, "demo/allowlist.json"), "utf8"));
const staged = [];
for (const t of allowlist.targets) {
  if (!/^[a-z0-9-]+$/.test(t.id)) throw new Error(`refusing target id ${t.id}`);
  const jsonPath = path.join(results, `${t.id}.json`);
  if (!fs.existsSync(jsonPath)) {
    console.warn(`skip ${t.id}: no result in DEMO_RESULTS`);
    continue;
  }
  const doc = JSON.parse(fs.readFileSync(jsonPath, "utf8"));
  const problems = [];
  if (doc.schema_version !== "1") problems.push(`schema_version ${doc.schema_version}`);
  if (doc.origin !== "preloaded") problems.push(`origin ${doc.origin}`);
  if (doc.target?.id !== t.id) problems.push(`target.id ${doc.target?.id}`);
  if (doc.target?.repository !== t.repository) problems.push(`repository ${doc.target?.repository}`);
  if (doc.target?.commit !== t.commit) problems.push(`commit ${doc.target?.commit} (allowlist ${t.commit})`);
  if (!Array.isArray(doc.findings)) problems.push("findings missing");
  if (problems.length) throw new Error(`${t.id}: ${problems.join("; ")}`);
  const sarifPath = path.join(results, `${t.id}.sarif`);
  if (fs.existsSync(sarifPath)) {
    const sarif = JSON.parse(fs.readFileSync(sarifPath, "utf8"));
    if (sarif.version !== "2.1.0") throw new Error(`${t.id}: SARIF version ${sarif.version}`);
  }
  staged.push({ id: t.id, jsonPath, sarifPath: fs.existsSync(sarifPath) ? sarifPath : null });
}

fs.mkdirSync(OUT, { recursive: true });
fs.copyFileSync(path.join(repo, "demo/allowlist.json"), path.join(OUT, "allowlist.json"));
for (const s of staged) {
  fs.copyFileSync(s.jsonPath, path.join(OUT, `${s.id}.json`));
  if (s.sarifPath) fs.copyFileSync(s.sarifPath, path.join(OUT, `${s.id}.sarif`));
}
console.log(`synced ${staged.length} preloaded result(s) into data/demo`);
