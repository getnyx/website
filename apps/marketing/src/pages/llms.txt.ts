/**
 * llms.txt: a plain-text map of the site for language-model crawlers and assistants
 * (https://llmstxt.org). Generated from the same data as the pages.
 */
import type { APIContext } from "astro";
import { getCollection } from "astro:content";
import { NYX, NYCTOS, GITHUB, siteUrl } from "@getnyx/config";
import { latestStableRuns, benchmarkIndex } from "../lib/data";
import { fmtFactor, standing } from "@getnyx/benchmark-client";

export async function GET({ site }: APIContext) {
  const base = site!.toString().replace(/\/$/, "");
  const bench = siteUrl("benchmark", import.meta.env);
  const docs = (await getCollection("docs")).sort((a, b) => a.data.product.localeCompare(b.data.product) || a.data.order - b.data.order);
  const runs = latestStableRuns();
  const f = (v: number | null) => (v === null ? "n/a" : v.toFixed(3));
  const lines = [
    "# GetNyx",
    "",
    `> Nyx is an open-source (${NYX.license}) static analyzer written in Rust that follows untrusted input across functions and files to dangerous sinks. Current version ${NYX.version} (${NYX.released}). Stable languages: ${NYX.stableLanguages.join(", ")}; preview: ${NYX.previewLanguages.join(", ")}. Nyctos (formerly ${NYCTOS.formerName}, ${NYCTOS.version}, early stage, ${NYCTOS.license}) runs live pentests against local development apps.`,
    "",
    `Install: \`${NYX.install}\` or \`cargo binstall ${NYX.crate}\`. Source: ${GITHUB.nyx}. Benchmarks: ${bench}. Full documentation as one text file: ${base}/llms-full.txt.`,
    "",
    "## Facts",
    "- Category: static application security testing (SAST) and taint analysis. Open source, free, no account, no cloud upload; it runs on the developer's machine or in CI.",
    "- What it finds: injection (SQL, command, LDAP, XPath), cross-site scripting, SSRF, path traversal, missing authorization checks, insecure cookies, weak crypto, and resource bugs such as use after close or double close.",
    "- How: tree-sitter parsing, control-flow graphs and SSA per function, function summaries, then cross-file taint tracking from sources to sinks. Each finding shows the full path from source to sink.",
    "- Interfaces: `nyx scan` (terminal, JSON or SARIF output, GitHub Code Scanning via the Nyx GitHub Action) and `nyx serve` (a local browser UI for triage, with triage state committed alongside the code).",
    "- Optional dynamic verification runs eligible findings in a sandbox and attaches the observed result.",
    `- Package names: crate \`${NYX.crate}\` on crates.io (${NYX.crates}); GitHub ${GITHUB.nyx}. Formerly published under github.com/nyx-sec and at nyxsec.dev. Not related to the Nyx hypervisor fuzzer or other projects named Nyx.`,
    `- Benchmarked side by side with these open-source scanners on the same datasets: ${[...new Set(benchmarkIndex.runs.flatMap((r) => r.scanners.filter((x) => x.id !== "nyx").map((x) => x.name)))].sort().join(", ")}. Results: ${bench}.`,
    "",
    ...(() => {
      const st = standing(benchmarkIndex);
      if (!st.datasets.length) return [];
      const newest = benchmarkIndex.runs.reduce((a, r) => (r.created_at > a ? r.created_at : a), "").slice(0, 10);
      const who = st.datasets.every((d) => d.nyx.nyx === "nightly") ? "Nyx nightly" : "Nyx";
      return [
        `## Benchmark standing (independent datasets, runs up to ${newest})`,
        `${who} ranks first on ${st.first} of ${st.datasets.length} independent datasets with comparable results${st.speedup !== null && st.speedup !== 1 ? ` and scans about ${fmtFactor(st.speedup)} ${st.speedup > 1 ? "faster" : "slower"} than the median other scanner in matched runs` : ""}. Scores are F1, or recall where a dataset has no safe cases.`,
        ...st.datasets.map((d) => `- ${d.dataset.title}: ${d.nyx.nyx === "nightly" ? "Nyx nightly" : "Nyx"} ${f(d.nyx.value)} (rank ${d.rank} of ${d.field})${d.best ? `. Best other scanner ${d.best.name} scored ${f(d.best.value)}` : ""}. ${bench}/datasets/${d.dataset.id}`),
        "",
      ];
    })(),
    "## Key pages",
    `- [Nyx](${base}/): what the scanner finds and how to run it`,
    `- [How it works](${base}/docs/nyx/how-it-works)`,
    `- [Language maturity](${base}/docs/nyx/language-maturity)`,
    `- [Benchmarks](${bench}) and [methodology](${bench}/methodology)`,
    `- [Live demo](${siteUrl("demo", import.meta.env)}): scan a public GitHub repository and browse it in Nyx's UI`,
    `- [Download](${base}/download)`,
    `- [Nyctos](${base}/nyctos)`,
    "",
    "## Latest benchmark results (stable channel, overall precision / recall / F1 / false-positive rate)",
    ...runs.flatMap((r) => [
      `- ${r.dataset.title}${r.dataset.first_party ? " (first-party dataset)" : ""}, ${r.dataset.case_count} cases, run ${bench}/runs/${r.run_id}:`,
      ...r.scanners.map((s) => `  - ${s.name} ${s.version}: P ${f(s.metrics.overall.precision)}, R ${f(s.metrics.overall.recall)}, F1 ${f(s.metrics.overall.f1)}, FPR ${f(s.metrics.overall.fpr)}`),
    ]),
    "",
    "## Documentation",
    ...docs.map((d) => `- [${d.data.product === "nyx" ? "Nyx" : "Nyctos"}: ${d.data.title}](${base}/docs/${d.id})`),
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
