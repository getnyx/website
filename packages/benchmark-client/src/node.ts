/** Build-time loaders. Every file is validated; an invalid bundle fails the build. */
import fs from "node:fs";
import path from "node:path";
import zlib from "node:zlib";
import { parseCases, parseIndex, parseRun, type BenchmarkCases, type BenchmarkIndex, type BenchmarkRun } from "./index";
import { RUN_ID_RE } from "@getnyx/schemas";

export function resultsDir(): string {
  const d = process.env.BENCHMARK_RESULTS_DIR;
  if (d) return path.resolve(d);
  // apps/<app> -> repo root /data/benchmarks
  let cur = process.cwd();
  for (let i = 0; i < 4; i++) {
    const p = path.join(cur, "data/benchmarks");
    if (fs.existsSync(path.join(p, "index.json"))) return p;
    cur = path.dirname(cur);
  }
  throw new Error("benchmark results not found: set BENCHMARK_RESULTS_DIR or run `pnpm sync:benchmarks`");
}

function readJson(p: string): unknown {
  const buf = fs.readFileSync(p);
  return JSON.parse((p.endsWith(".gz") ? zlib.gunzipSync(buf) : buf).toString("utf8"));
}

export function loadIndex(dir = resultsDir()): BenchmarkIndex {
  return parseIndex(readJson(path.join(dir, "index.json")));
}

function runPath(dir: string, id: string, file: string) {
  if (!RUN_ID_RE.test(id)) throw new Error(`bad run id ${id}`);
  return path.join(dir, "runs", id, file);
}

export function loadRun(id: string, dir = resultsDir()): BenchmarkRun {
  return parseRun(readJson(runPath(dir, id, "run.json")));
}

export function loadCases(id: string, dir = resultsDir()): BenchmarkCases {
  const p = runPath(dir, id, "cases.json");
  return parseCases(readJson(fs.existsSync(p) ? p : p + ".gz"));
}
