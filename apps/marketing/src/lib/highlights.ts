/**
 * Claims on the marketing pages are computed from published benchmark runs, never typed in.
 * If the data stops supporting a claim, the page falls back to a neutral statement.
 */
import type { BenchmarkRun } from "@getnyx/benchmark-client";

export type Highlight = {
  run: BenchmarkRun;
  nyx: BenchmarkRun["scanners"][number];
  others: BenchmarkRun["scanners"][number][];
  bestOther: BenchmarkRun["scanners"][number] | null;
  /** Nyx's recall is higher than every other scanner that completed. */
  moreRecall: boolean;
  /** Nyx's false-positive count is lower than every other scanner that completed. */
  fewerFalsePositives: boolean;
  /** Nyx's F1 is the highest. */
  bestF1: boolean;
  /** Ratio of the best other scanner's median scan time to Nyx's. */
  speedup: number | null;
};

const ok = (s: BenchmarkRun["scanners"][number]) => s.status !== "failed" && s.metrics.overall.cases > 0;

export function highlights(runs: BenchmarkRun[]): Highlight[] {
  const out: Highlight[] = [];
  for (const run of runs) {
    const nyx = run.scanners.find((s) => s.id === "nyx");
    if (!nyx || !ok(nyx)) continue;
    const others = run.scanners.filter((s) => s.id !== "nyx" && ok(s));
    if (others.length === 0) continue;
    const bestOther = [...others].sort((a, b) => (b.metrics.overall.f1 ?? -1) - (a.metrics.overall.f1 ?? -1))[0] ?? null;
    const r = nyx.metrics.overall;
    const fastestOther = Math.min(...others.map((s) => s.timing?.scan_seconds_median ?? Infinity));
    const nyxT = nyx.timing?.scan_seconds_median ?? null;
    out.push({
      run,
      nyx,
      others,
      bestOther,
      moreRecall: others.every((s) => (r.recall ?? 0) > (s.metrics.overall.recall ?? 0)),
      fewerFalsePositives: others.every((s) => r.fp < s.metrics.overall.fp),
      bestF1: others.every((s) => (r.f1 ?? 0) > (s.metrics.overall.f1 ?? 0)),
      speedup: nyxT && Number.isFinite(fastestOther) ? fastestOther / nyxT : null,
    });
  }
  return out;
}

/** Third-party datasets only: first-party corpora are shown but never used for headline claims. */
export function headline(h: Highlight[]): { title: string; supported: boolean } {
  const third = h.filter((x) => !x.run.dataset.first_party);
  const supported = third.length > 0 && third.every((x) => x.moreRecall && x.fewerFalsePositives);
  return supported
    ? { title: "Find more vulnerabilities. Report fewer false positives.", supported }
    : { title: "Follow untrusted input to the line where it does damage.", supported };
}
