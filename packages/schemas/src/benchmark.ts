/**
 * Data contracts for benchmark bundles published by getnyx/benchmarks.
 * These mirror nyxbench (BUNDLE_SCHEMA_VERSION "1"); the website refuses any
 * bundle that does not parse, so a harness change cannot silently corrupt a page.
 */
import { z } from "zod";

const rate = z.number().min(0).max(1).nullable();
const sha = z.string().regex(/^[0-9a-f]{40}$/);
const digest = z.string().regex(/^(sha256:)?[0-9a-f]{64}$/);
export const RUN_ID_RE = /^\d{8}-\d{6}-(stable|nightly)-[a-z0-9-]+-[0-9a-f]{8}$/;
export const runId = z.string().regex(RUN_ID_RE);

export const metrics = z
  .object({
    tp: z.number().int().nonnegative(),
    fp: z.number().int().nonnegative(),
    tn: z.number().int().nonnegative(),
    fn: z.number().int().nonnegative(),
    errors: z.number().int().nonnegative(),
    /** Cases in languages the scanner does not read; older bundles omit it. */
    skipped: z.number().int().nonnegative().default(0),
    cases: z.number().int().nonnegative(),
    precision: rate,
    recall: rate,
    f1: rate,
    fpr: rate,
    youden_j: z.number().min(-1).max(1).nullable(),
  })
  .superRefine((m, ctx) => {
    if (m.tp + m.fp + m.tn + m.fn !== m.cases) ctx.addIssue({ code: "custom", message: "tp+fp+tn+fn must equal cases" });
    // Precision is undefined with no positive predictions, and (since harness
    // 0.2.0) also when no safe case was scored; older bundles report 1.0 there.
    if (m.tp + m.fp === 0 && m.precision !== null) ctx.addIssue({ code: "custom", message: "precision must be null with no positive predictions" });
    if (m.tp + m.fp > 0 && m.fp + m.tn > 0 && m.precision === null) ctx.addIssue({ code: "custom", message: "precision is missing" });
    if ((m.tp + m.fn === 0) !== (m.recall === null)) ctx.addIssue({ code: "custom", message: "recall must be null exactly when undefined" });
    if ((m.fp + m.tn === 0) !== (m.fpr === null)) ctx.addIssue({ code: "custom", message: "fpr must be null exactly when undefined" });
  });
export type Metrics = z.infer<typeof metrics>;

export const breakdown = z.object({
  overall: metrics,
  by_category: z.record(z.string(), metrics),
  by_language: z.record(z.string(), metrics),
  by_suite: z.record(z.string(), metrics),
});

export const failure = z.object({
  suite: z.string(),
  repeat: z.number().int(),
  status: z.enum(["failed", "timeout", "crashed", "malformed_output"]),
  exit_code: z.number().int().nullable(),
  error: z.string().nullable().optional(),
  stderr_tail: z.string().nullable().optional(),
});

/** Which cases a scanner was scored on: languages it reads (null: all of them). */
export const coverage = z.object({ languages: z.array(z.string()).nullable(), cases: z.number().int().nonnegative(), of: z.number().int().positive() });
export type Coverage = z.infer<typeof coverage>;

export const scannerResult = z.object({
  id: z.string().regex(/^[a-z0-9-]+$/),
  name: z.string(),
  homepage: z.string().url().optional(),
  license: z.string().optional(),
  version: z.string(),
  commit: sha.nullable(),
  channel: z.enum(["stable", "nightly"]),
  artifact: z.object({
    source: z.string(),
    sha256: digest.nullable(),
    install_seconds: z.number().nullable(),
    plugin: z.string().optional(),
    plugin_sha256: digest.optional(),
  }),
  coverage: coverage.optional(),
  ruleset: z.record(z.string(), z.unknown()),
  config: z.record(z.string(), z.unknown()).nullable(),
  status: z.enum(["ok", "partial", "failed"]),
  failures: z.array(failure),
  timing: z.object({
    scan_seconds_median: z.number().nonnegative().nullable(),
    scan_seconds_min: z.number().nonnegative().nullable(),
    scan_seconds_max: z.number().nonnegative().nullable(),
    scan_seconds_stdev: z.number().nonnegative().nullable(),
    samples: z.array(z.number().nonnegative()),
    user_cpu_seconds: z.number().nonnegative(),
    system_cpu_seconds: z.number().nonnegative(),
  }),
  memory: z.object({ peak_rss_bytes: z.number().int().nullable(), peak_tree_rss_bytes: z.number().int().nullable() }),
  findings: z.object({
    findings_total: z.number().int().nonnegative(),
    security_findings: z.number().int().nonnegative(),
    unscored_findings: z.number().int().nonnegative(),
    unclassified_on_cases: z.number().int().nonnegative(),
  }),
  deterministic: z.boolean().nullable(),
  metrics: breakdown,
  file_level_metrics: metrics,
});
export type ScannerResult = z.infer<typeof scannerResult>;

export const datasetInfo = z.object({
  id: z.string(),
  title: z.string(),
  upstream: z.string(),
  license: z.string(),
  first_party: z.boolean(),
  languages: z.array(z.string()),
  scoring_mode: z.enum(["class", "file"]),
  scoring: z.string(),
  description: z.string(),
  commit: sha,
  version: z.string().nullable(),
  pinned: z.boolean(),
  case_count: z.number().int().positive(),
  vulnerable: z.number().int().nonnegative(),
  safe: z.number().int().nonnegative(),
  staging_seconds: z.number().nonnegative(),
  suites: z.array(z.object({ id: z.string(), language: z.string().nullable(), cases: z.number().int(), classes: z.array(z.string()) })),
});

export const environment = z
  .object({
    runner: z.string(),
    os: z.string(),
    arch: z.string(),
    cpu_model: z.string().nullable().optional(),
    github_run_url: z.string().url().nullable().optional(),
  })
  .passthrough();

/** A scanner left out of a run on purpose, with the reason (for example a licence that forbids it). */
export const excludedScanner = z.object({ id: z.string(), name: z.string(), reason: z.string() });

export const benchmarkRun = z
  .object({
    schema_version: z.literal("1"),
    run_id: runId,
    created_at: z.string().datetime(),
    channel: z.enum(["stable", "nightly"]),
    status: z.enum(["complete", "partial"]),
    label: z.string().nullable(),
    harness: z.object({ version: z.string(), commit: sha.nullable() }),
    cache_key: z.string(),
    environment,
    dataset: datasetInfo,
    measurement: z.object({
      repeats: z.number().int().positive(),
      threads: z.number().int().positive(),
      timeout_seconds: z.number().positive(),
      sequential: z.boolean(),
      scan_kind: z.enum(["cold", "warm", "incremental"]),
      notes: z.string(),
    }),
    scanners: z.array(scannerResult).min(1),
    files: z.object({ cases: z.string(), findings: z.record(z.string(), z.string()) }),
    excluded_scanners: z.array(excludedScanner).optional(),
  })
  .superRefine((run, ctx) => {
    if (run.dataset.vulnerable + run.dataset.safe !== run.dataset.case_count)
      ctx.addIssue({ code: "custom", message: "vulnerable + safe must equal case_count" });
    for (const s of run.scanners) {
      const o = s.metrics.overall;
      if (o.cases + o.errors + o.skipped !== run.dataset.case_count)
        ctx.addIssue({ code: "custom", message: `${s.id}: scored + errored + skipped cases must equal case_count` });
      if (s.status !== "ok" && s.failures.length === 0)
        ctx.addIssue({ code: "custom", message: `${s.id}: non-ok status without failures` });
    }
  });
export type BenchmarkRun = z.infer<typeof benchmarkRun>;

export const caseOutcome = z.enum(["TP", "FP", "TN", "FN", "ERROR", "SKIP"]);
export const benchmarkCases = z.object({
  schema_version: z.literal("1"),
  run_id: runId,
  scanners: z.array(z.string()),
  fields: z.array(z.string()),
  cases: z.array(
    z.object({
      id: z.string(),
      suite: z.string(),
      path: z.string(),
      language: z.string(),
      category: z.string().nullable(),
      cwe: z.number().int().nullable(),
      vulnerable: z.boolean(),
      results: z.record(z.string(), z.tuple([caseOutcome, caseOutcome, z.array(z.string())])),
    }),
  ),
});
export type BenchmarkCases = z.infer<typeof benchmarkCases>;

export const indexScanner = z.object({
  id: z.string(),
  name: z.string(),
  version: z.string(),
  /** Source commit of the scanner build, when known (nightly builds report the last release's version). */
  commit: sha.nullable().optional(),
  status: z.enum(["ok", "partial", "failed"]),
  metrics,
  coverage: coverage.optional(),
  scan_seconds_median: z.number().nullable(),
  peak_rss_bytes: z.number().int().nullable(),
});
export const indexRun = z.object({
  run_id: runId,
  created_at: z.string().datetime(),
  channel: z.enum(["stable", "nightly"]),
  status: z.enum(["complete", "partial"]),
  label: z.string().nullable(),
  runner: z.string().nullable().optional(),
  dataset: z.object({
    id: z.string(),
    title: z.string(),
    first_party: z.boolean(),
    commit: sha,
    version: z.string().nullable(),
    case_count: z.number().int(),
    /** Absent in older indexes. A dataset with no safe cases is recall-only. */
    vulnerable: z.number().int().optional(),
    safe: z.number().int().optional(),
    scoring_mode: z.enum(["class", "file"]),
  }),
  scanners: z.array(indexScanner),
  excluded_scanners: z.array(excludedScanner).optional(),
});
export const benchmarkIndex = z.object({ schema_version: z.literal("1"), runs: z.array(indexRun) });
export type BenchmarkIndex = z.infer<typeof benchmarkIndex>;
export type IndexRun = z.infer<typeof indexRun>;
