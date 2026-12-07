/** Request and response contracts of the GetNyx API worker. */
import { z } from "zod";
import { JOB_ID_RE, TARGET_ID_RE, demoResult } from "./demo";

export const scanPreset = z.enum(["default", "full"]);

export const createScanRequest = z
  .object({
    target: z.string().regex(TARGET_ID_RE),
    preset: scanPreset.default("default"),
    turnstile_token: z.string().min(1).max(4096).optional(),
  })
  .strict();
export type CreateScanRequest = z.infer<typeof createScanRequest>;

export const jobStatus = z.enum(["queued", "dispatched", "running", "succeeded", "failed", "cancelled", "timed_out"]);
export type JobStatus = z.infer<typeof jobStatus>;
export const TERMINAL: ReadonlySet<JobStatus> = new Set(["succeeded", "failed", "cancelled", "timed_out"]);

export const scanJob = z.object({
  id: z.string().regex(JOB_ID_RE),
  target: z.string(),
  repository: z.string(),
  commit: z.string(),
  preset: scanPreset,
  scanner_version: z.string(),
  config_digest: z.string(),
  provider: z.string(),
  status: jobStatus,
  /** "live": started by this request; "cached": an identical earlier scan was reused. */
  source: z.enum(["live", "cached"]),
  provider_run_url: z.string().nullable(),
  error: z.string().nullable(),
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
  presets: z.array(z.object({ id: scanPreset, title: z.string(), description: z.string() })),
  provider: z.string(),
});
export type DemoConfig = z.infer<typeof demoConfig>;

/** Body of the signed callback sent by demo-scan.yml (scripts/demo_callback.py). */
export const jobCallback = z.object({
  kind: z.enum(["demo.completed", "demo.failed"]),
  job_id: z.string().regex(JOB_ID_RE),
  status: z.enum(["success", "failure", "cancelled", "skipped"]),
  github: z.object({
    repository: z.string().nullable(),
    run_id: z.number().int().nonnegative(),
    run_attempt: z.number().int().positive(),
  }),
  result: demoResult.nullable(),
});
export type JobCallback = z.infer<typeof jobCallback>;

export const apiError = z.object({ error: z.object({ code: z.string(), message: z.string() }) });
export type ApiError = z.infer<typeof apiError>;
