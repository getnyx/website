/** Build-time access to the published benchmark bundles. Every file is schema-checked on load. */
import fs from "node:fs";
import path from "node:path";
import { loadIndex, loadRun, resultsDir } from "@getnyx/benchmark-client/node";
import type { BenchmarkIndex, BenchmarkRun, IndexRun } from "@getnyx/benchmark-client";

let cachedIndex: BenchmarkIndex | null = null;
const runs = new Map<string, BenchmarkRun>();

export function index(): BenchmarkIndex {
  cachedIndex ??= loadIndex();
  return cachedIndex;
}

export function run(id: string): BenchmarkRun {
  let r = runs.get(id);
  if (!r) {
    r = loadRun(id);
    if (r.run_id !== id) throw new Error(`run ${id} declares id ${r.run_id}`);
    runs.set(id, r);
  }
  return r;
}

export function allRuns(): IndexRun[] {
  return index().runs;
}

export type DatasetSummary = { id: string; title: string; first_party: boolean; runs: IndexRun[] };

export function datasetSummaries(): DatasetSummary[] {
  const m = new Map<string, DatasetSummary>();
  for (const r of index().runs) {
    const d = m.get(r.dataset.id) ?? { id: r.dataset.id, title: r.dataset.title, first_party: r.dataset.first_party, runs: [] };
    d.runs.push(r);
    m.set(r.dataset.id, d);
  }
  return [...m.values()].sort((a, b) => Number(a.first_party) - Number(b.first_party) || a.title.localeCompare(b.title));
}

/** Runs not executed by the publishing workflow say so in their label; pages repeat it next to every number. */
export function provenance(r: { label: string | null; environment?: { github_run_url?: string | null }; runner?: string | null }): string {
  if (r.environment?.github_run_url) return "Run by the getnyx/benchmarks GitHub Actions workflow.";
  return r.label ?? "Run outside GitHub Actions.";
}

export const fileHref = (runId: string, file: string) => `/data/runs/${runId}/${file}`;
/** The case list as published: gzipped by the sync, plain in older copies. */
export const casesFile = (runId: string) => (fs.existsSync(path.join(resultsDir(), "runs", runId, "cases.json.gz")) ? "cases.json.gz" : "cases.json");
