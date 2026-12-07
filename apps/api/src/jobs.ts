/** D1 access for demo scan jobs. All SQL uses bound parameters. */
import type { JobStatus, ScanJob } from "@getnyx/schemas";
import { TERMINAL } from "@getnyx/schemas";
import { nowIso } from "./http";

export type JobRow = {
  id: string;
  target: string;
  repository: string;
  commit_sha: string;
  preset: "default" | "full";
  scanner_version: string;
  config_digest: string;
  cache_key: string;
  provider: string;
  status: JobStatus;
  source: "live" | "cached";
  provider_run_id: string | null;
  provider_run_url: string | null;
  error: string | null;
  result_key: string | null;
  requester: "public" | "admin" | "fixture";
  created_at: string;
  started_at: string | null;
  completed_at: string | null;
  updated_at: string;
};

export function toPublic(r: JobRow): ScanJob {
  return {
    id: r.id,
    target: r.target,
    repository: r.repository,
    commit: r.commit_sha,
    preset: r.preset,
    scanner_version: r.scanner_version,
    config_digest: r.config_digest,
    provider: r.provider,
    status: r.status,
    source: r.source,
    provider_run_url: r.provider_run_url,
    error: r.error,
    created_at: r.created_at,
    started_at: r.started_at,
    completed_at: r.completed_at,
    updated_at: r.updated_at,
  };
}

export async function getJob(db: D1Database, id: string): Promise<JobRow | null> {
  return db.prepare("SELECT * FROM jobs WHERE id = ?1").bind(id).first<JobRow>();
}

export async function insertJob(db: D1Database, row: JobRow): Promise<void> {
  const cols = Object.keys(row) as (keyof JobRow)[];
  await db.batch([
    db.prepare(`INSERT INTO jobs (${cols.join(", ")}) VALUES (${cols.map((_, i) => `?${i + 1}`).join(", ")})`).bind(...cols.map((c) => row[c])),
    db.prepare("INSERT INTO job_events (job_id, status, detail, at) VALUES (?1, ?2, ?3, ?4)").bind(row.id, row.status, row.source === "cached" ? "reused an identical completed scan" : null, row.created_at),
  ]);
}

/**
 * Move a job to a new status. Terminal jobs never change again, and the update
 * only applies if the job is still in `from` (optimistic concurrency).
 */
export async function transition(
  db: D1Database,
  id: string,
  to: JobStatus,
  patch: Partial<Pick<JobRow, "provider_run_id" | "provider_run_url" | "error" | "result_key">> = {},
  detail: string | null = null,
): Promise<boolean> {
  const now = nowIso();
  const current = await getJob(db, id);
  if (!current || TERMINAL.has(current.status)) return false;
  if (current.status === to && Object.keys(patch).length === 0) return false;
  const sets: string[] = ["status = ?1", "updated_at = ?2"];
  const vals: unknown[] = [to, now];
  const add = (col: string, v: unknown) => {
    vals.push(v);
    sets.push(`${col} = ?${vals.length}`);
  };
  for (const [k, v] of Object.entries(patch)) add(k, v);
  if (to === "running" && !current.started_at) add("started_at", now);
  if (TERMINAL.has(to)) add("completed_at", now);
  vals.push(id, current.status);
  const res = await db
    .prepare(`UPDATE jobs SET ${sets.join(", ")} WHERE id = ?${vals.length - 1} AND status = ?${vals.length}`)
    .bind(...vals)
    .run();
  if (!res.meta.changes) return false;
  if (current.status !== to) {
    await db.prepare("INSERT INTO job_events (job_id, status, detail, at) VALUES (?1, ?2, ?3, ?4)").bind(id, to, detail, now).run();
  }
  return true;
}

export async function findReusable(db: D1Database, cacheKey: string, ttlHours: number): Promise<JobRow | null> {
  const since = new Date(Date.now() - ttlHours * 3600_000).toISOString();
  // A finished scan with a stored result, or one already in flight for the same key.
  return db
    .prepare(
      `SELECT * FROM jobs WHERE cache_key = ?1 AND (
         (status = 'succeeded' AND result_key IS NOT NULL AND completed_at >= ?2)
         OR status IN ('queued', 'dispatched', 'running'))
       ORDER BY created_at DESC LIMIT 1`,
    )
    .bind(cacheKey, since)
    .first<JobRow>();
}

/** Live scans that have not reached a terminal state (fixture jobs excluded). */
export async function countOpenLive(db: D1Database): Promise<number> {
  const r = await db
    .prepare("SELECT COUNT(*) AS n FROM jobs WHERE source = 'live' AND requester != 'fixture' AND status IN ('queued', 'dispatched', 'running')")
    .first<{ n: number }>();
  return r?.n ?? 0;
}

export async function countLiveSince(db: D1Database, sinceIso: string): Promise<number> {
  const r = await db.prepare("SELECT COUNT(*) AS n FROM jobs WHERE source = 'live' AND created_at >= ?1").bind(sinceIso).first<{ n: number }>();
  return r?.n ?? 0;
}

export async function events(db: D1Database, id: string, afterSeq = 0) {
  const r = await db
    .prepare("SELECT seq, status, detail, at FROM job_events WHERE job_id = ?1 AND seq > ?2 ORDER BY seq")
    .bind(id, afterSeq)
    .all<{ seq: number; status: JobStatus; detail: string | null; at: string }>();
  return r.results;
}

export async function openJobs(db: D1Database): Promise<JobRow[]> {
  const r = await db.prepare("SELECT * FROM jobs WHERE status IN ('queued', 'dispatched', 'running') ORDER BY created_at LIMIT 50").all<JobRow>();
  return r.results;
}
