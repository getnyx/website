/**
 * Pure helpers over published benchmark data. No I/O here, so the same code runs
 * at build time (Astro) and in the browser (dashboard islands).
 */
import {
  benchmarkIndex,
  benchmarkRun,
  benchmarkCases,
  type BenchmarkIndex,
  type BenchmarkRun,
  type BenchmarkCases,
  type IndexRun,
  type Metrics,
} from "@getnyx/schemas";

export type { BenchmarkIndex, BenchmarkRun, BenchmarkCases, IndexRun, Metrics };

export const parseIndex = (data: unknown): BenchmarkIndex => benchmarkIndex.parse(data);
export const parseRun = (data: unknown): BenchmarkRun => benchmarkRun.parse(data);
export const parseCases = (data: unknown): BenchmarkCases => benchmarkCases.parse(data);

export type Channel = "stable" | "nightly";

/** Newest run per dataset for a channel. Runs are already sorted newest first. */
export function latestPerDataset(index: BenchmarkIndex, channel: Channel): IndexRun[] {
  const seen = new Set<string>();
  const out: IndexRun[] = [];
  for (const r of index.runs) {
    if (r.channel !== channel || seen.has(r.dataset.id)) continue;
    seen.add(r.dataset.id);
    out.push(r);
  }
  return out.sort((a, b) => Number(a.dataset.first_party) - Number(b.dataset.first_party) || a.dataset.title.localeCompare(b.dataset.title));
}

export type BoardRow = IndexRun["scanners"][number] & { key: string; nightly: boolean; run_id: string; created_at: string };
export type Board = { dataset: IndexRun["dataset"]; stable: IndexRun | null; nightly: IndexRun | null; rows: BoardRow[] };

/**
 * One table per dataset: every scanner from the newest stable run, plus Nyx from
 * the newest nightly run. The other scanners are pinned to releases on both
 * channels, so their nightly rows would repeat the stable ones and are left out.
 * A dataset with only nightly runs shows the whole nightly run.
 */
export function boards(index: BenchmarkIndex): Board[] {
  const stable = new Map(latestPerDataset(index, "stable").map((r) => [r.dataset.id, r]));
  const nightly = new Map(latestPerDataset(index, "nightly").map((r) => [r.dataset.id, r]));
  const ids = [...new Set([...stable.keys(), ...nightly.keys()])];
  const row = (r: IndexRun, s: IndexRun["scanners"][number], isNightly: boolean): BoardRow => ({
    ...s,
    key: `${isNightly ? "nightly" : "stable"}:${s.id}`,
    nightly: isNightly,
    run_id: r.run_id,
    created_at: r.created_at,
  });
  return ids
    .map((id) => {
      const st = stable.get(id) ?? null;
      const ni = nightly.get(id) ?? null;
      const rows: BoardRow[] = st ? st.scanners.map((s) => row(st, s, false)) : [];
      if (ni) for (const s of ni.scanners) if (!st || s.id === "nyx") rows.push(row(ni, s, true));
      return { dataset: (st ?? ni)!.dataset, stable: st, nightly: ni, rows };
    })
    .sort((a, b) => Number(a.dataset.first_party) - Number(b.dataset.first_party) || a.dataset.title.localeCompare(b.dataset.title));
}

export function datasets(index: BenchmarkIndex): { id: string; title: string; first_party: boolean }[] {
  const m = new Map<string, { id: string; title: string; first_party: boolean }>();
  for (const r of index.runs) m.set(r.dataset.id, { id: r.dataset.id, title: r.dataset.title, first_party: r.dataset.first_party });
  return [...m.values()].sort((a, b) => Number(a.first_party) - Number(b.first_party) || a.title.localeCompare(b.title));
}

export type MetricKey = "f1" | "precision" | "recall" | "fpr" | "youden_j";
export const METRICS: { key: MetricKey; label: string; better: "higher" | "lower"; description: string }[] = [
  { key: "f1", label: "F1", better: "higher", description: "Harmonic mean of precision and recall." },
  { key: "precision", label: "Precision", better: "higher", description: "Share of flagged cases that are really vulnerable." },
  { key: "recall", label: "Recall", better: "higher", description: "Share of vulnerable cases that were flagged." },
  { key: "fpr", label: "False-positive rate", better: "lower", description: "Share of safe cases that were flagged." },
  { key: "youden_j", label: "Youden's J", better: "higher", description: "Recall minus false-positive rate (the OWASP Benchmark score)." },
];

/** Rank scanners by a metric; null values sort last. Ties keep input order. */
export function rank<T extends { metrics: Metrics }>(rows: T[], key: MetricKey): T[] {
  const better = METRICS.find((m) => m.key === key)?.better ?? "higher";
  return [...rows].sort((a, b) => {
    const x = a.metrics[key];
    const y = b.metrics[key];
    if (x === null && y === null) return 0;
    if (x === null) return 1;
    if (y === null) return -1;
    return better === "higher" ? y - x : x - y;
  });
}

export type HistoryPoint = { run_id: string; created_at: string; version: string; value: number | null; status: string };

/** Per-scanner history of one metric on one dataset and channel, oldest first. */
export function history(index: BenchmarkIndex, datasetId: string, channel: Channel, key: MetricKey): Map<string, HistoryPoint[]> {
  const out = new Map<string, HistoryPoint[]>();
  const runs = index.runs.filter((r) => r.dataset.id === datasetId && r.channel === channel).reverse();
  for (const r of runs) {
    for (const s of r.scanners) {
      const list = out.get(s.name) ?? [];
      list.push({
        run_id: r.run_id,
        created_at: r.created_at,
        version: s.version,
        value: s.status === "failed" ? null : s.metrics[key],
        status: s.status,
      });
      out.set(s.name, list);
    }
  }
  return out;
}

export type CaseFilter = {
  scanner?: string;
  outcome?: "TP" | "FP" | "TN" | "FN" | "ERROR" | "SKIP";
  category?: string;
  language?: string;
  suite?: string;
  disagreement?: boolean;
  query?: string;
};

export function filterCases(cases: BenchmarkCases["cases"], f: CaseFilter) {
  const q = f.query?.trim().toLowerCase();
  return cases.filter((c) => {
    if (f.category && (c.category ?? "safe-control") !== f.category) return false;
    if (f.language && c.language !== f.language) return false;
    if (f.suite && c.suite !== f.suite) return false;
    if (f.scanner && f.outcome && c.results[f.scanner]?.[0] !== f.outcome) return false;
    if (f.disagreement) {
      // A scanner that does not read the case's language has no opinion on it.
      const outs = new Set(Object.values(c.results).map((r) => r[0]).filter((o) => o !== "SKIP"));
      if (outs.size < 2) return false;
    }
    if (q && !c.id.toLowerCase().includes(q) && !c.path.toLowerCase().includes(q)) return false;
    return true;
  });
}

/** Human description of a case outcome, used in tables and tooltips. */
export const OUTCOME_LABEL: Record<string, string> = {
  TP: "Detected (true positive)",
  FN: "Missed (false negative)",
  FP: "False alarm (false positive)",
  TN: "Correctly quiet (true negative)",
  ERROR: "Scan failed",
  SKIP: "Not covered (language not supported)",
};

const LANGUAGE_NAME: Record<string, string> = {
  c: "C", cpp: "C++", csharp: "C#", go: "Go", java: "Java", javascript: "JavaScript", typescript: "TypeScript",
  php: "PHP", python: "Python", ruby: "Ruby", rust: "Rust",
};
export const languageName = (id: string) => LANGUAGE_NAME[id] ?? id;

/**
 * A short note for a scanner that was scored on only part of a dataset, such as
 * "Python only, 23 of 146 cases". Null when it covered every case.
 */
export function coverageNote(c: { languages: string[] | null; cases: number; of: number } | undefined, datasetLanguages?: string[]): string | null {
  if (!c || c.cases >= c.of) return null;
  const langs = (c.languages ?? []).filter((l) => !datasetLanguages || datasetLanguages.includes(l));
  const n = `${c.cases.toLocaleString("en-US")} of ${c.of.toLocaleString("en-US")} cases`;
  if (langs.length === 0 || langs.length > 2) return n;
  return `${langs.map(languageName).join(" and ")} only, ${n}`;
}

export function githubRunUrl(run: BenchmarkRun): string | null {
  const u = run.environment.github_run_url;
  return typeof u === "string" && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+/.test(u) ? u : null;
}
