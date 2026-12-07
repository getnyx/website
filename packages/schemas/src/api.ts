/** Request and response contracts of the GetNyx API worker. */
import { z } from "zod";
import { JOB_ID_RE, COMMIT_RE, REPO_RE, demoSummary } from "./demo";

export const createScanRequest = z
  .object({
    /** "owner/name" or a GitHub URL; parsed with parseRepository. */
    repository: z.string().min(3).max(300),
    /** Branch, tag or commit. The default branch when absent. */
    ref: z.string().max(200).optional(),
    turnstile_token: z.string().min(1).max(4096).optional(),
  })
  .strict();
export type CreateScanRequest = z.infer<typeof createScanRequest>;

export const jobStatus = z.enum(["queued", "dispatched", "running", "succeeded", "failed", "cancelled", "timed_out"]);
export type JobStatus = z.infer<typeof jobStatus>;
export const TERMINAL: ReadonlySet<JobStatus> = new Set(["succeeded", "failed", "cancelled", "timed_out"]);

export const scanJob = z.object({
  id: z.string().regex(JOB_ID_RE),
  repository: z.string().regex(REPO_RE),
  commit: z.string().regex(COMMIT_RE),
  /** The branch or tag the visitor asked for, or the default branch. */
  ref: z.string().nullable(),
  scanner_version: z.string(),
  provider: z.string(),
  status: jobStatus,
  /** "live": started by this request; "cached": an identical earlier scan was reused. */
  source: z.enum(["live", "cached"]),
  provider_run_url: z.string().nullable(),
  error: z.string().nullable(),
  summary: demoSummary.nullable(),
  /** Where the scan opens in Nyx's UI, once it has succeeded. */
  open_url: z.string().nullable(),
  created_at: z.string(),
  started_at: z.string().nullable(),
  completed_at: z.string().nullable(),
  updated_at: z.string(),
});
export type ScanJob = z.infer<typeof scanJob>;

export const demoConfig = z.object({
  live_scans: z.enum(["disabled", "authorized-only", "public"]),
  reason: z.string().nullable(),
  turnstile_site_key: z.string().nullable(),
  provider: z.string(),
  nyx_version: z.string(),
  limits: z.object({ max_repo_mb: z.number().int(), scans_per_ip_per_hour: z.number().int() }),
});
export type DemoConfig = z.infer<typeof demoConfig>;

/** Body of the signed callback sent by demo-scan.yml (getnyx/benchmarks scripts/demo_callback.py). */
export const jobCallback = z.object({
  kind: z.enum(["demo.completed", "demo.failed"]),
  job_id: z.string().regex(JOB_ID_RE),
  status: z.enum(["success", "failure", "cancelled", "skipped"]),
  github: z.object({
    repository: z.string().nullable(),
    run_id: z.number().int().nonnegative(),
    run_attempt: z.number().int().positive(),
  }),
  /** Present when the scan succeeded; the bundle was uploaded just before. */
  summary: demoSummary.nullable(),
});
export type JobCallback = z.infer<typeof jobCallback>;

export const apiError = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
export type ApiError = z.infer<typeof apiError>;
