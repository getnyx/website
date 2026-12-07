/** Commands that re-run one benchmark from getnyx/benchmarks at the harness commit a run records. */
import type { BenchmarkRun } from "@getnyx/benchmark-client";
import { GITHUB } from "@getnyx/config";

export function reproduceCommands(run: BenchmarkRun): string {
  const ids = run.scanners.map((s) => s.id);
  const rulesets = ids.filter((id) => id !== "nyx");
  const lines = [
    `git clone ${GITHUB.benchmarks}.git && cd benchmarks`,
    run.harness.commit ? `git checkout ${run.harness.commit}` : "# this run did not record a harness commit; use the newest main",
    `scripts/fetch-dataset.sh dataset ${run.dataset.id} .work/dataset`,
    ...rulesets.map((id) => `scripts/fetch-dataset.sh ruleset ${id} .work/rules/${id}`),
    [
      `python3 -m nyxbench run --dataset ${run.dataset.id} --dataset-root .work/dataset`,
      `  --channel ${run.channel} --scanners ${ids.join(",")}`,
      ...rulesets.map((id) => `  --ruleset ${id}=.work/rules/${id}`),
      `  --threads ${run.measurement.threads} --repeats ${run.measurement.repeats}`,
    ].join(" \\\n"),
    "python3 -m nyxbench validate results/runs/<new run id>",
  ];
  return lines.join("\n");
}
