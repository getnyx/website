/**
 * The demo result document produced by getnyx/benchmarks
 * scripts/demo_normalize.py (schema_version "1"). The website renders only
 * this shape, never raw scanner output.
 */
import { z } from "zod";

export const JOB_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const ANY_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;
export const TARGET_ID_RE = /^[a-z0-9-]{1,40}$/;

/** Relative POSIX path inside the scanned repository. No absolute paths, no "..". */
export const repoPath = z
  .string()
  .min(1)
  .max(512)
  .refine((p) => !p.startsWith("/") && !p.split("/").includes("..") && !p.includes("\\") && !/[\u0000-\u001f]/.test(p), {
    message: "path must be a relative path inside the repository",
  });

export const severity = z.enum(["High", "Medium", "Low", "Info"]);
export type Severity = z.infer<typeof severity>;
export const confidence = z.enum(["High", "Medium", "Low"]).nullable();

export const flowStep = z.object({
  kind: z.enum(["source", "assignment", "call", "phi", "sink"]),
  path: repoPath,
  line: z.number().int().positive().nullable(),
  col: z.number().int().nonnegative().nullable(),
  snippet: z.string().max(400).nullable(),
  symbol: z.string().max(120).nullable(),
});
export type FlowStep = z.infer<typeof flowStep>;

export const demoFinding = z.object({
  id: z.string().max(120),
  rule: z.string().max(120),
  title: z.string().max(600).nullable(),
  explanation: z.string().max(600).nullable(),
  severity,
  confidence,
  category: z.string().max(40).nullable(),
  path: repoPath,
  line: z.number().int().positive().nullable(),
  col: z.number().int().nonnegative().nullable(),
  rank_score: z.number().nullable(),
  source_kind: z.string().max(40).nullable(),
  symbolic_verdict: z.string().max(40).nullable(),
  flow: z.array(flowStep).max(200),
  excerpt: z
    .object({ start_line: z.number().int().positive(), lines: z.array(z.string().max(400).nullable()).max(7) })
    .nullable(),
});
export type DemoFinding = z.infer<typeof demoFinding>;

export const demoTarget = z.object({
  id: z.string().regex(TARGET_ID_RE),
  title: z.string(),
  repository: z.string().regex(/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/),
  commit: z.string().regex(/^[0-9a-f]{40}$/),
  license: z.string(),
  languages: z.array(z.string()),
});
export type DemoTarget = z.infer<typeof demoTarget>;

export const demoResult = z
  .object({
    schema_version: z.literal("1"),
    origin: z.enum(["github-actions", "preloaded"]),
    job_id: z.string().regex(ANY_UUID_RE).nullable(),
    target: demoTarget,
    scanner: z.object({
      name: z.literal("nyx"),
      version: z.string().max(40).nullable(),
      action_ref: z.string().max(200).nullable(),
      preset: z.enum(["default", "full"]),
    }),
    run: z.object({
      url: z.string().regex(/^https:\/\/github\.com\/[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+\/actions\/runs\/\d+(\/attempts\/\d+)?$/).nullable(),
      started_at: z.string().nullable(),
      finished_at: z.string().nullable(),
      duration_s: z.number().nonnegative().nullable(),
    }),
    summary: z.object({
      total: z.number().int().nonnegative(),
      shown: z.number().int().nonnegative(),
      truncated: z.boolean(),
      dropped_outside_root: z.number().int().nonnegative(),
      by_severity: z.record(z.string(), z.number().int()),
      by_rule: z.record(z.string(), z.number().int()),
      files_with_findings: z.number().int().nonnegative(),
      chains: z.number().int().nonnegative(),
      /** Paths the demo pipeline mapped back to repository files (Nyx printed a module prefix). */
      paths_repaired: z.number().int().nonnegative().optional(),
    }),
    sarif: z.object({ version: z.string().nullable(), results: z.number().int() }).nullable(),
    dynamic_verification: z.string(),
    findings: z.array(demoFinding).max(5000),
    /** Added by the website when it serves a preloaded result. */
    provenance: z
      .object({ note: z.string(), generated_at: z.string(), environment: z.string() })
      .optional(),
  })
  .superRefine((d, ctx) => {
    if (d.findings.length !== d.summary.shown) ctx.addIssue({ code: "custom", message: "summary.shown must equal findings length" });
    if (d.origin === "github-actions" && (!d.job_id || !d.run.url))
      ctx.addIssue({ code: "custom", message: "a live result needs a job id and a run url" });
  });
export type DemoResult = z.infer<typeof demoResult>;
