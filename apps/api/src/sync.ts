import { TERMINAL } from "@getnyx/schemas";
import type { Env } from "./env";
import { limits } from "./env";
import { getJob, transition, type JobRow } from "./jobs";
import { providerFor } from "./providers";
import { GitHubActionsProvider } from "./providers/github";
import { MAX_SNAPSHOT_BYTES, parseSnapshot, SnapshotError, snapshotKey, storeSnapshot, unzipFile } from "./snapshot";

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
    if (status !== job.status || Object.keys(patch).length) await transition(env.DB, job.id, status, patch, obs.detail ?? null);
    // Success only ever comes from a snapshot that downloads and checks out.
    if (obs.finished) await collect(env, (await getJob(env.DB, job.id)) ?? job, fetcher);
  } catch (e) {
    console.error("sync failed", job.id, e instanceof Error ? e.message : "unknown");
  }
  return (await getJob(env.DB, job.id)) ?? job;
}

/** Download a finished run's snapshot, store it, and mark the job succeeded (or failed if it is missing or bad). */
async function collect(env: Env, job: JobRow, fetcher: typeof fetch): Promise<void> {
  if (TERMINAL.has(job.status)) return;
  const provider = providerFor(env, fetcher);
  if (!(provider instanceof GitHubActionsProvider)) return;
  const fail = (error: string, detail: string) => transition(env.DB, job.id, "failed", { error }, detail);
  let zip: Uint8Array | null;
  try {
    zip = await provider.fetchArtifact(job, MAX_SNAPSHOT_BYTES + 1_000_000);
  } catch (e) {
    // Network trouble: try again on the next poll; the job times out if it never works.
    console.error("artifact download failed", job.id, e instanceof Error ? e.message : "unknown");
    return;
  }
  if (!zip) {
    await fail("The scan finished but its results never arrived.", "run has no snapshot artifact");
    return;
  }
  try {
    const bin = await unzipFile(zip, "snapshot.bin");
    if (!bin) throw new SnapshotError("artifact has no snapshot.bin");
    const { header, headerText, bodies } = parseSnapshot(bin);
    await storeSnapshot(env.DB, job.id, header, headerText, bodies);
    await transition(env.DB, job.id, "succeeded", { bundle_key: snapshotKey(job.id), summary: JSON.stringify(header.summary) }, "scan finished");
  } catch (e) {
    if (!(e instanceof SnapshotError)) throw e;
    console.error("bad snapshot", job.id, e.message);
    await fail("The scan finished but its results could not be read.", `bad snapshot: ${e.message}`);
  }
}
