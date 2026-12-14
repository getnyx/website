/**
 * llms.txt for benchmark.getnyx.io: the current results as plain text, so
 * assistants can quote scores with their dataset, date and source run.
 */
import { index } from "../lib/data";
import { standing } from "@getnyx/benchmark-client";
import { siteUrl } from "@getnyx/config";

export function GET() {
  const base = siteUrl("benchmark", import.meta.env);
  const marketing = siteUrl("marketing", import.meta.env);
  const idx = index();
  const st = standing(idx, { firstParty: true });
  const f = (v: number | null) => (v === null ? "n/a" : v.toFixed(2));
  const newest = idx.runs.reduce((a, r) => (r.created_at > a ? r.created_at : a), "").slice(0, 10);
  const scanners = [...new Set(idx.runs.flatMap((r) => r.scanners.map((x) => x.name)))].sort();
  const indep = st.datasets.filter((d) => !d.dataset.first_party);
  const lines = [
    "# Nyx benchmarks",
    "",
    `> Reproducible comparison of open-source static application security testing (SAST) scanners on public test suites, maintained by the Nyx project (${marketing}). Scanners: ${scanners.join(", ")}. Latest run: ${newest}.`,
    "",
    "Each dataset is scored against its own answer key. The score is F1 (balance of precision and recall), or recall on datasets with no safe cases. Scanner versions, rules and datasets are pinned, and every run links to its raw findings and the commands to reproduce it.",
    "",
    `- [Methodology](${base}/methodology)`,
    `- [Reproduce a run](${base}/reproduce)`,
    `- [All runs](${base}/runs)`,
    `- [Source and raw results](https://github.com/getnyx/benchmarks)`,
    "",
    `## Results by dataset (latest run of each)`,
    "",
    `Nyx ranks first on ${indep.filter((d) => d.rank === 1).length} of ${indep.length} independent datasets with comparable results.`,
    "",
    ...st.datasets.flatMap((d) => {
      const rows = d.entries
        .filter((e) => e.value !== null)
        .sort((a, b) => Number(b.full) - Number(a.full) || (b.value ?? 0) - (a.value ?? 0))
        .map((e) => `  - ${e.name}${e.nyx ? ` (${e.nyx})` : ""}: ${f(e.value)}${e.full ? "" : ` (${e.cases} of ${e.total} cases)`}`);
      return [
        `### ${d.dataset.title}${d.dataset.first_party ? " (written by the Nyx authors)" : ""}`,
        `${d.dataset.case_count} cases, ${d.metric === "f1" ? "F1" : "recall"}. ${base}/datasets/${d.dataset.id}`,
        ...rows,
        "",
      ];
    }),
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
