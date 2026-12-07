/** Build-time data for marketing pages. Everything here is read from published artifacts. */
import fs from "node:fs";
import path from "node:path";
import { demoResult, type DemoResult } from "@getnyx/schemas";
import { latestPerDataset, type BenchmarkRun } from "@getnyx/benchmark-client";
import { loadIndex, loadRun } from "@getnyx/benchmark-client/node";

const REPO_ROOT = path.resolve(process.cwd(), "../..");

export const benchmarkIndex = loadIndex();

export function latestStableRuns(): BenchmarkRun[] {
  return latestPerDataset(benchmarkIndex, "stable").map((r) => loadRun(r.run_id));
}

export function demoResultFor(target: string): DemoResult {
  if (!/^[a-z0-9-]+$/.test(target)) throw new Error("bad target");
  const p = path.join(REPO_ROOT, "data/demo", `${target}.json`);
  return demoResult.parse(JSON.parse(fs.readFileSync(p, "utf8")));
}

export function docsSources(): { sources: Record<string, { repository: string; commit: string | null; pages: number }> } {
  return JSON.parse(fs.readFileSync(path.join(process.cwd(), "src/content/docs-sources.json"), "utf8"));
}

export function readRepoFile(rel: string): string {
  return fs.readFileSync(path.join(REPO_ROOT, rel), "utf8");
}
