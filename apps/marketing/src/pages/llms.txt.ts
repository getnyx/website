/**
 * llms.txt: a plain-text map of the site for language-model crawlers and assistants
 * (https://llmstxt.org). Generated from the same data as the pages.
 */
import type { APIContext } from "astro";
import { getCollection } from "astro:content";
import { NYX, NYCTOS, GITHUB, siteUrl } from "@getnyx/config";
import { benchmarkIndex } from "../lib/data";
import { docsFor, PRODUCT_TITLE } from "../lib/docs";
import { postMetadata } from "../lib/search";
import { boards, fmtFactor, standing } from "@getnyx/benchmark-client";

export async function GET({ site }: APIContext) {
  const base = site!.toString().replace(/\/$/, "");
  const bench = siteUrl("benchmark", import.meta.env);
  const demo = siteUrl("demo", import.meta.env);
  const docs = [...await docsFor("nyx"), ...await docsFor("nyctos")];
  const posts = (await getCollection("blog")).sort((a, b) => b.data.date.getTime() - a.data.date.getTime());
  const results = new Map(boards(benchmarkIndex).map((board) => [board.dataset.id, board]));
  const f = (v: number | null) => (v === null ? "n/a" : v.toFixed(3));
  const lines = [
    "# GetNyx",
    "",
    `> Nyx is an open-source static application security testing (SAST) tool written in Rust. The scanner runs locally or in CI. The current release is Nyx ${NYX.version} (${NYX.released}), licensed under ${NYX.license}.`,
    "",
    "## Nyx",
    `- [Project overview](${base}/) and [source repository](${GITHUB.nyx}). The Rust package is [${NYX.crate}](${NYX.crates}).`,
    `- [Download](${base}/download) for Linux, macOS and Windows. No account is required for local use.`,
    `- [Language support](${base}/docs/nyx/language-maturity) covers ${NYX.stableLanguages.join(", ")}. Preview languages include ${NYX.previewLanguages.join(", ")}.`,
    `- [How Nyx works](${base}/docs/nyx/how-it-works) describes cross-file analysis and how Nyx reports a recorded code path.`,
    `- [Report formats](${base}/docs/nyx/output) include terminal, JSON and SARIF.`,
    `- [Browser UI guide](${base}/docs/nyx/serve) and [read-only ledger-service sample](${demo}/ledger-service). Check [public demo availability](${demo}/) before submitting a repository.`,
    `- [Nyctos](${base}/nyctos) is a separate, early-stage project formerly called ${NYCTOS.formerName}. Its current version is ${NYCTOS.version} (${NYCTOS.license}).`,
    "",
    "## Benchmarks",
    `- [Leaderboard](${bench}/), [methodology](${bench}/methodology) and [all scores with source runs](${bench}/llms.txt). The Nyx project maintains these comparisons. Stable and nightly are separate builds.`,
    "",
    ...(() => {
      const st = standing(benchmarkIndex);
      if (!st.datasets.length) return [];
      const newest = benchmarkIndex.runs.reduce((a, r) => (r.created_at > a ? r.created_at : a), "").slice(0, 10);
      const who = st.datasets.every((d) => d.nyx.nyx === "nightly") ? "Nyx nightly" : "Nyx";
      return [
        `### Independent datasets (runs up to ${newest})`,
        `${who} ranks first on ${st.first} of ${st.datasets.length} independent datasets with comparable results${st.speedup !== null && st.speedup !== 1 ? ` and scans about ${fmtFactor(st.speedup)} ${st.speedup > 1 ? "faster" : "slower"} than the median other scanner in matched runs` : ""}. Scores are F1, or recall where a dataset has no safe cases.`,
        ...st.datasets.map((d) => {
          const board = results.get(d.dataset.id)!;
          const run = (d.nyx.nyx === "nightly" ? board.nightly : board.stable)!;
          return `- [${d.dataset.title}](${bench}/datasets/${d.dataset.id}) — [Nyx ${run.channel}, ${run.created_at.slice(0, 10)}](${bench}/runs/${run.run_id}), ${d.metric === "f1" ? "F1" : "recall"} ${f(d.nyx.value)} (rank ${d.rank} of ${d.field}).`;
        }),
        "",
      ];
    })(),
    "## Documentation",
    `- [All guides](${base}/docs) and [full documentation in Markdown](${base}/llms-full.txt)`,
    ...docs.map((d) => `- [${PRODUCT_TITLE[d.data.product]} — ${d.data.title}](${base}/docs/${d.id})`),
    "",
    "## Releases and engineering notes",
    `- [Blog](${base}/blog) and [RSS feed](${base}/rss.xml)`,
    ...posts.map((post) => `- [${postMetadata(post).title}](${base}/blog/${post.id}) (${post.data.date.toISOString().slice(0, 10)})`),
    "",
  ];
  return new Response(lines.join("\n"), { headers: { "content-type": "text/plain; charset=utf-8" } });
}
