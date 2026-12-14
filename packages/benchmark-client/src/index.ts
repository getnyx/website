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

/** Newest run per dataset for a channel and, optionally, a scanner. Runs are already sorted newest first. */
export function latestPerDataset(index: BenchmarkIndex, channel: Channel, scannerId?: string): IndexRun[] {
  const seen = new Set<string>();
  const out: IndexRun[] = [];
  for (const r of index.runs) {
    if (r.channel !== channel || seen.has(r.dataset.id)) continue;
    if (scannerId !== undefined && !r.scanners.some((s) => s.id === scannerId)) continue;
    seen.add(r.dataset.id);
    out.push(r);
  }
  return out.sort((a, b) => Number(a.dataset.first_party) - Number(b.dataset.first_party) || a.dataset.title.localeCompare(b.dataset.title));
}

export type BoardRow = IndexRun["scanners"][number] & { key: string; nightly: boolean; run_id: string; created_at: string };
export type Board = { dataset: IndexRun["dataset"]; stable: IndexRun | null; nightly: IndexRun | null; rows: BoardRow[] };

/**
 * One table per dataset: every scanner from the newest stable run, plus Nyx from
 * the newest nightly run that includes Nyx. The other scanners are pinned to
 * releases on both channels, so their nightly rows would repeat the stable ones.
 * A dataset with only nightly runs shows the whole nightly run.
 */
export function boards(index: BenchmarkIndex): Board[] {
  const stable = new Map(latestPerDataset(index, "stable").map((r) => [r.dataset.id, r]));
  const nightly = new Map(latestPerDataset(index, "nightly").map((r) => [r.dataset.id, r]));
  const nightlyNyx = new Map(latestPerDataset(index, "nightly", "nyx").map((r) => [r.dataset.id, r]));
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
      const ni = (st ? nightlyNyx.get(id) : undefined) ?? nightly.get(id) ?? null;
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

export function scoresAllCases(status: string, metrics: Metrics, total: number): boolean {
  return status === "ok" && metrics.cases === total && metrics.errors === 0 && (metrics.skipped ?? 0) === 0;
}

export function sameDataset(a: IndexRun["dataset"], b: IndexRun["dataset"]): boolean {
  return a.id === b.id && a.commit === b.commit && a.scoring_mode === b.scoring_mode &&
    a.case_count === b.case_count && a.vulnerable === b.vulnerable && a.safe === b.safe;
}

export function comparableRow(row: BoardRow, board: Board): boolean {
  const run = row.nightly ? board.nightly : board.stable;
  return !!run && sameDataset(run.dataset, board.dataset) && scoresAllCases(row.status, row.metrics, run.dataset.case_count);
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

export function scoredNote(metrics: Metrics, total: number, coverage?: Parameters<typeof coverageNote>[0], languages?: string[]): string | null {
  if (metrics.cases === total) return null;
  return coverage?.cases === metrics.cases && coverage.of === total ? coverageNote(coverage, languages) :
    `${metrics.cases.toLocaleString("en-US")} of ${total.toLocaleString("en-US")} cases`;
}

export function githubRunUrl(run: BenchmarkRun): string | null {
  const u = run.environment.github_run_url;
  return typeof u === "string" && /^https:\/\/github\.com\/[\w.-]+\/[\w.-]+\/actions\/runs\/\d+/.test(u) ? u : null;
}

/** One scanner's place on one dataset, for the overview charts. */
export type StandingEntry = { id: string; name: string; nyx: "stable" | "nightly" | null; value: number | null; seconds: number | null; full: boolean; cases: number; total: number };
export type DatasetStanding = {
  dataset: IndexRun["dataset"];
  /** F1, or recall on a dataset with no safe cases. */
  metric: "f1" | "recall";
  /** The Nyx row being compared: nightly when there is one, else stable. */
  nyx: StandingEntry;
  /** Nyx's place among scanners scored on every case (1 is best), and how many there were. */
  rank: number;
  field: number;
  /** Best other scanner scored on every case. */
  best: StandingEntry | null;
  /** Other scanners' median scan time over Nyx's (2 means Nyx took half as long). */
  speedup: number | null;
  entries: StandingEntry[];
};
export type Standing = {
  channel: "stable" | "nightly";
  datasets: DatasetStanding[];
  first: number;
  avgRank: number | null;
  avgField: number | null;
  /** Geometric mean of the per-dataset speedups. */
  speedup: number | null;
};

const median = (xs: number[]) => {
  const s = [...xs].sort((a, b) => a - b);
  return s.length === 0 ? null : s.length % 2 ? s[(s.length - 1) / 2]! : (s[s.length / 2 - 1]! + s[s.length / 2]!) / 2;
};

/**
 * How Nyx (nightly where it has run, otherwise the release) places against the
 * other scanners on each dataset. Ranks count only scanners scored on every
 * case and runs that finished, so single-language tools never sit above or below
 * Nyx on a subset. First-party datasets are left out unless asked for.
 */
export function standing(index: BenchmarkIndex, opts: { firstParty?: boolean } = {}): Standing {
  const out: DatasetStanding[] = [];
  let anyNightly = false;
  for (const b of boards(index)) {
    if (b.dataset.first_party && !opts.firstParty) continue;
    const metric: "f1" | "recall" = b.dataset.safe === 0 ? "recall" : "f1";
    const builds = b.rows.filter((r) => r.id === "nyx" && comparableRow(r, b) && r.metrics[metric] !== null);
    const nyx = builds.find((r) => r.nightly) ?? builds[0];
    if (!nyx) continue;
    const others = b.rows.filter((r) => r.id !== "nyx");
    const rankedOthers = others.filter((r) => comparableRow(r, b) && r.metrics[metric] !== null);
    if (!rankedOthers.length) continue;
    anyNightly ||= nyx.nightly;
    const entry = (r: BoardRow): StandingEntry => ({
      id: r.id,
      name: r.name,
      nyx: r.id === "nyx" ? (r.nightly ? "nightly" : "stable") : null,
      value: r.status === "failed" ? null : r.metrics[metric],
      seconds: r.scan_seconds_median,
      full: comparableRow(r, b),
      cases: r.metrics.cases,
      total: (r.nightly ? b.nightly : b.stable)!.dataset.case_count,
    });
    const nyxEntry = entry(nyx);
    const otherEntries = others.map(entry);
    const v = nyx.metrics[metric]!;
    const rankOf = 1 + rankedOthers.filter((r) => r.metrics[metric]! > v + 1e-9).length;
    const best = entry(rank(rankedOthers, metric)[0]!);
    const timedRun = nyx.nightly ? b.nightly! : b.stable!;
    const otherTimes = timedRun.scanners
      .filter((r) => r.id !== "nyx" && scoresAllCases(r.status, r.metrics, timedRun.dataset.case_count))
      .map((r) => r.scan_seconds_median).filter((t): t is number => t !== null && t > 0);
    const mt = median(otherTimes);
    const speedup = mt !== null && nyxEntry.seconds ? mt / nyxEntry.seconds : null;
    const stableNyx = b.rows.find((r) => r.id === "nyx" && !r.nightly);
    const entries = [nyxEntry, ...(nyx.nightly && stableNyx ? [entry(stableNyx)] : []), ...otherEntries];
    out.push({ dataset: b.dataset, metric, nyx: nyxEntry, rank: rankOf, field: rankedOthers.length + 1, best, speedup, entries });
  }
  const ranked = out.filter((d) => d.nyx.value !== null);
  const speeds = out.map((d) => d.speedup).filter((s): s is number => s !== null && s > 0);
  return {
    channel: anyNightly ? "nightly" : "stable",
    datasets: out,
    first: ranked.filter((d) => d.rank === 1).length,
    avgRank: ranked.length ? ranked.reduce((a, d) => a + d.rank, 0) / ranked.length : null,
    avgField: ranked.length ? ranked.reduce((a, d) => a + d.field, 0) / ranked.length : null,
    speedup: speeds.length ? Math.exp(speeds.reduce((a, s) => a + Math.log(s), 0) / speeds.length) : null,
  };
}

const SHORT_TITLE: Record<string, string> = {
  "owasp-java": "OWASP Java",
  "owasp-python": "OWASP Python",
  "benchproctor-js-ts": "BenchProctor JS/TS",
  "benchproctor-go": "BenchProctor Go",
  "benchproctor-rust": "BenchProctor Rust",
  "benchproctor-python": "BenchProctor Python",
  "juliet-c-cpp": "Juliet C/C++",
  "snyk-vulnbench": "Snyk VulnBench",
  "nyx-corpus": "Nyx corpus",
  "cve-replay": "CVE replay",
};
/** A dataset's name short enough for a chart row. */
export const shortTitle = (d: { id: string; title: string }) => SHORT_TITLE[d.id] ?? d.title.replace(/\s*\(.*\)\s*$/, "");

/** Readable names for the harness's weakness classes. */
export const CATEGORY_LABELS: Record<string, string> = {
  auth: "Authentication",
  buffer_overflow: "Buffer overflow",
  cmdi: "Command injection",
  codeinj: "Code injection",
  data_exfil: "Data exfiltration",
  deserial: "Unsafe deserialization",
  format_string: "Format string",
  insecure_config: "Insecure configuration",
  intoverflow: "Integer overflow",
  ldapi: "LDAP injection",
  memory_safety: "Memory safety",
  null_deref: "Null dereference",
  path_traversal: "Path traversal",
  prototype_pollution: "Prototype pollution",
  redirect: "Open redirect",
  resource: "Resource exhaustion",
  "safe-control": "Safe controls",
  secrets: "Hard-coded secrets",
  securecookie: "Insecure cookie",
  sqli: "SQL injection",
  ssrf: "Server-side request forgery",
  trustbound: "Trust boundary",
  weakcipher: "Weak cipher",
  weakhash: "Weak hash",
  weakrand: "Weak randomness",
  xpathi: "XPath injection",
  xss: "Cross-site scripting",
  xxe: "XML external entities",
};

/** A ratio as "4.1×"; below 1 it is shown inverted, so 0.5 reads "2.0×" (slower). */
export function fmtFactor(x: number): string {
  if (x >= 1) return `${x >= 10 ? Math.round(x) : x.toFixed(1)}×`;
  return `${(1 / x).toFixed(1)}×`;
}
