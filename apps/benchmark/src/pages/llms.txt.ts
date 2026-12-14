/**
 * llms.txt for benchmark.getnyx.io: the current results as plain text, so
 * assistants can quote scores with their dataset, date and source run.
 */
import { index } from "../lib/data";
import { boards, comparableRow, rank, sameDataset, standing } from "@getnyx/benchmark-client";
import { siteUrl } from "@getnyx/config";

export function GET() {
  const base = siteUrl("benchmark", import.meta.env);
  const marketing = siteUrl("marketing", import.meta.env);
  const idx = index();
  const st = standing(idx);
  const newest = idx.runs.reduce((a, r) => (r.created_at > a ? r.created_at : a), "");
  const scanners = [...new Set(idx.runs.flatMap((r) => r.scanners.map((x) => x.name)))].sort();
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
    `- [Run index (JSON)](${base}/data/index.json)`,
    `- [Source and raw results](https://github.com/getnyx/benchmarks)`,
    "",
    "## Current results by dataset",
    "",
    `Nyx ranks first on ${st.first} of ${st.datasets.length} independent datasets with comparable results. The ranking uses the latest comparable Nyx nightly where available, otherwise the stable release. Only full results on the same case set count toward rankings.`,
    "",
    ...boards(idx).flatMap((board) => {
      const { dataset } = board;
      const metric = dataset.safe === 0 ? "recall" : "f1";
      const label = metric === "recall" ? "Recall" : "F1";
      const rows = rank(board.rows, metric)
        .sort((a, b) => Number(comparableRow(b, board)) - Number(comparableRow(a, board)))
        .map((row) => {
          // Stable and nightly scores on one board can come from different dates.
          const run = (row.nightly ? board.nightly : board.stable)!;
          const version = row.nightly && row.id === "nyx" && row.commit ? `master ${row.commit.slice(0, 7)}` : row.version;
          const score = row.status === "failed" ? "n/a" : row.metrics[metric]?.toFixed(3) ?? "n/a";
          const notes = [];
          if (row.status !== "ok") notes.push(row.status);
          if (!comparableRow(row, board)) {
            notes.push("unranked", `${row.metrics.cases} of ${run.dataset.case_count} cases`);
            if (!sameDataset(run.dataset, dataset)) notes.push("different case set");
          }
          const detail = notes.length ? ` (${notes.join(", ")})` : "";
          const source = `[${run.channel} run, ${run.created_at}](${base}/runs/${run.run_id})`;
          return `- ${row.name} ${version} — ${label} ${score}${detail} · ${source}`;
        });
      return [
        `### [${dataset.title}](${base}/datasets/${dataset.id})${dataset.first_party ? " (first-party)" : ""}`,
        dataset.vulnerable == null || dataset.safe == null
          ? `${dataset.case_count} cases.`
          : `${dataset.case_count} cases, ${dataset.vulnerable} vulnerable and ${dataset.safe} safe.`,
        "",
        ...rows,
        "",
      ];
    }),
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
