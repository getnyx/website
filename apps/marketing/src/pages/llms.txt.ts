/**
 * llms.txt: a plain-text map of the site for language-model crawlers and assistants
 * (https://llmstxt.org). Generated from the same data as the pages.
 */
import type { APIContext } from "astro";
import { getCollection } from "astro:content";
import { NYX, NYCTOS, GITHUB, siteUrl } from "@getnyx/config";
import { latestStableRuns } from "../lib/data";
import { languages } from "../lib/languages";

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
    `Install: \`${NYX.install}\`. Source: ${GITHUB.nyx}. Benchmarks: ${bench}.`,
    "",
    "## Key pages",
    `- [Nyx](${base}/nyx): what the scanner finds and how to run it`,
    `- [Architecture](${base}/architecture): two-pass SSA taint analysis and its bounds`,
    `- [Languages](${base}/languages): maturity tier per language`,
    `- [Benchmarks and methodology](${base}/benchmarks)`,
    `- [Nyx vs Semgrep CE](${base}/compare/semgrep)`,
    `- [Nyx vs OpenGrep](${base}/compare/opengrep)`,
    `- [Download](${base}/download)`,
    `- [Nyctos](${base}/nyctos)`,
    "",
    "## Latest benchmark results (stable channel, overall precision / recall / F1 / false-positive rate)",
    ...runs.flatMap((r) => [
      `- ${r.dataset.title}${r.dataset.first_party ? " (first-party dataset)" : ""}, ${r.dataset.case_count} cases, run ${bench}/runs/${r.run_id}:`,
      ...r.scanners.map((s) => `  - ${s.name} ${s.version}: P ${f(s.metrics.overall.precision)}, R ${f(s.metrics.overall.recall)}, F1 ${f(s.metrics.overall.f1)}, FPR ${f(s.metrics.overall.fpr)}`),
    ]),
    "",
    "## Languages",
    ...languages().map((l) => `- [${l.name}](${base}/languages/${l.slug}): ${l.tier}`),
    "",
    "## Documentation",
    ...docs.map((d) => `- [${d.data.product === "nyx" ? "Nyx" : "Nyctos"}: ${d.data.title}](${base}/docs/${d.id})`),
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
