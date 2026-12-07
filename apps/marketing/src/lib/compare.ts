import type { BenchmarkRun } from "@getnyx/benchmark-client";

export type Duel = {
  run: BenchmarkRun;
  nyx: BenchmarkRun["scanners"][number];
  other: BenchmarkRun["scanners"][number];
  /** Metrics where Nyx is ahead, behind, or tied, computed from the run. */
  ahead: string[];
  behind: string[];
};

const LABEL = { precision: "precision", recall: "recall", f1: "F1", fpr: "false-positive rate" } as const;

export function duels(runs: BenchmarkRun[], otherId: string): Duel[] {
  const out: Duel[] = [];
  for (const run of runs) {
    const nyx = run.scanners.find((s) => s.id === "nyx");
    const other = run.scanners.find((s) => s.id === otherId);
    if (!nyx || !other) continue;
    const ahead: string[] = [];
    const behind: string[] = [];
    for (const k of ["precision", "recall", "f1", "fpr"] as const) {
      const a = nyx.metrics.overall[k];
      const b = other.metrics.overall[k];
      if (a === null || b === null || a === b) continue;
      const better = k === "fpr" ? a < b : a > b;
      (better ? ahead : behind).push(LABEL[k]);
    }
    out.push({ run, nyx, other, ahead, behind });
  }
  return out;
}
