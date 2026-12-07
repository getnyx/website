import { TERMINAL } from "@getnyx/schemas";
import type { Env } from "./env";
import { limits } from "./env";
import { getJob, transition, type JobRow } from "./jobs";
import { providerFor } from "./providers";

const lastSync = new Map<string, number>();

/**
 * Ask the provider what really happened to an open job, at most every 10 seconds
 * per job per isolate. Marks jobs timed out after JOB_TIMEOUT_MINUTES.
 */
export async function syncJob(env: Env, job: JobRow, fetcher: typeof fetch = fetch, force = false): Promise<JobRow> {
  if (TERMINAL.has(job.status) || job.provider === "fixture") return job;
  const now = Date.now();
  if (!force && now - (lastSync.get(job.id) ?? 0) < 10_000) return job;
  lastSync.set(job.id, now);
  const age = (now - new Date(job.created_at).getTime()) / 60_000;
  if (age > limits(env).jobTimeoutMinutes) {
    await transition(env.DB, job.id, "timed_out", { error: "The scan did not report back in time." }, "timed out");
    return (await getJob(env.DB, job.id)) ?? job;
  }
  try {
    const obs = await providerFor(env, fetcher).observe(job);
    if (!obs) return job;
    // Status only moves forward: a late "queued" observation never undoes "running".
    const status = obs.status === "dispatched" && job.status === "running" ? "running" : obs.status;
    const patch: Partial<JobRow> = {};
    if (obs.runId && obs.runId !== job.provider_run_id) patch.provider_run_id = obs.runId;
    if (obs.runUrl && obs.runUrl !== job.provider_run_url) patch.provider_run_url = obs.runUrl;
    if (status === "failed") patch.error = "The scan job failed. Its log is linked.";
    if (status === "cancelled") patch.error = "The scan job was cancelled.";
    // Success only ever comes from the signed callback with a validated result.
    if (status !== job.status || Object.keys(patch).length) await transition(env.DB, job.id, status, patch, obs.detail ?? null);
  } catch (e) {
    console.error("sync failed", job.id, e instanceof Error ? e.message : "unknown");
  }
  return (await getJob(env.DB, job.id)) ?? job;
}
