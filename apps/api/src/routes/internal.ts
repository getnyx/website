/**
 * Signed machine-to-machine endpoints. Each request must carry a fresh HMAC
 * signature and, for callbacks, a delivery id that has not been seen before.
 */
import { Hono } from "hono";
import { jobCallback, JOB_ID_RE, TERMINAL } from "@getnyx/schemas";
import { z } from "zod";
import type { AppEnv } from "../app";
import { ApiError, nowIso, parseJson, readBody } from "../http";
import { sha256Hex, verifySignature } from "../crypto";
import { getJob, transition } from "../jobs";

export const internal = new Hono<AppEnv>();

const MAX_CALLBACK = 64 * 1024;
const MAX_BUNDLE = 50 * 1024 * 1024;
const bundleKey = (id: string) => `bundles/${id}.tar.gz`;
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

async function verified(c: { req: { header: (n: string) => string | undefined; raw: Request } }, secret: string | undefined, max: number) {
  if (!secret) throw new ApiError(503, "not_configured", "This endpoint is not configured.");
  const body = await readBody(c.req.raw, max);
  const v = await verifySignature({
    secret,
    timestamp: c.req.header("x-nyx-timestamp") ?? null,
    signature: c.req.header("x-nyx-signature") ?? null,
    body,
    nowSeconds: Math.floor(Date.now() / 1000),
  });
  if (!v.ok) throw new ApiError(401, "bad_signature", "Signature check failed.");
  return body;
}

/** Record a delivery id once. Returns false if it was already used (a replay). */
async function claimDelivery(db: D1Database, id: string, kind: string): Promise<boolean> {
  const r = await db.prepare("INSERT OR IGNORE INTO deliveries (id, kind, received_at) VALUES (?1, ?2, ?3)").bind(id, kind, nowIso()).run();
  return (r.meta.changes ?? 0) > 0;
}

/**
 * The scan's packed `nyx serve` state (config and SQLite data), uploaded by
 * demo-scan.yml just before its completion callback. The demo container
 * restores it and serves the real Nyx UI from it.
 */
internal.put("/jobs/:id/bundle", async (c) => {
  const id = c.req.param("id");
  if (!JOB_ID_RE.test(id)) throw new ApiError(404, "not_found", "No such job.");
  const body = await verified(c, c.env.CALLBACK_SECRET, MAX_BUNDLE);
  const delivery = c.req.header("x-nyx-delivery") ?? "";
  if (!UUID_RE.test(delivery)) throw new ApiError(400, "bad_delivery", "X-Nyx-Delivery must be a UUID.");
  const job = await getJob(c.env.DB, id);
  if (!job || job.source !== "live" || job.provider !== "github-actions") throw new ApiError(404, "not_found", "No such job.");
  if (TERMINAL.has(job.status)) throw new ApiError(409, "job_finished", "This job has already finished.");
  // gzip magic bytes: reject anything that is plainly not a tar.gz.
  if (body.byteLength < 2 || body[0] !== 0x1f || body[1] !== 0x8b) throw new ApiError(422, "not_gzip", "The bundle must be a .tar.gz.");
  // No replay bookkeeping: the signature covers the body, so a replay within the
  // signature's five minutes can only write the same bytes again.
  await c.env.ARTIFACTS.put(bundleKey(id), body, {
    httpMetadata: { contentType: "application/gzip" },
    customMetadata: { job: id, sha256: await sha256Hex(body) },
  });
  return c.json({ ok: true }, 200);
});

internal.post("/jobs/:id/complete", async (c) => {
  const id = c.req.param("id");
  if (!JOB_ID_RE.test(id)) throw new ApiError(404, "not_found", "No such job.");
  const body = await verified(c, c.env.CALLBACK_SECRET, MAX_CALLBACK);
  const delivery = c.req.header("x-nyx-delivery") ?? "";
  if (!UUID_RE.test(delivery)) throw new ApiError(400, "bad_delivery", "X-Nyx-Delivery must be a UUID.");

  const parsed = jobCallback.safeParse(parseJson(body));
  if (!parsed.success) throw new ApiError(422, "invalid_callback", "Callback body does not match the schema.");
  const cb = parsed.data;
  if (cb.job_id !== id) throw new ApiError(422, "job_mismatch", "Body is for another job.");

  const job = await getJob(c.env.DB, id);
  if (!job || job.source !== "live" || job.provider !== "github-actions") throw new ApiError(404, "not_found", "No such job.");
  const expectedRepo = `${c.env.GITHUB_OWNER}/${c.env.GITHUB_REPO}`;
  if (cb.github.repository !== expectedRepo) throw new ApiError(422, "wrong_repository", "Callback came from an unexpected repository.");
  if (job.provider_run_id && String(cb.github.run_id) !== job.provider_run_id) throw new ApiError(422, "wrong_run", "Callback came from an unexpected run.");
  if (!(await claimDelivery(c.env.DB, delivery, "demo-callback"))) return c.json({ ok: true, replay: true }, 200);
  if (TERMINAL.has(job.status)) return c.json({ ok: true, ignored: "job already finished" }, 200);

  const runUrl = `https://github.com/${expectedRepo}/actions/runs/${cb.github.run_id}`;
  const runPatch = { provider_run_id: String(cb.github.run_id), provider_run_url: runUrl };

  if (cb.kind === "demo.failed" || !cb.summary) {
    const to = cb.status === "cancelled" ? "cancelled" : "failed";
    await transition(c.env.DB, id, to, { ...runPatch, error: to === "cancelled" ? "The scan job was cancelled." : "The scan failed. Its log is linked." }, `callback: ${cb.status}`);
    return c.json({ ok: true }, 200);
  }

  const key = bundleKey(id);
  if (!(await c.env.ARTIFACTS.head(key))) {
    await transition(c.env.DB, id, "failed", { ...runPatch, error: "The scan finished but its results never arrived." }, "no bundle uploaded");
    throw new ApiError(409, "missing_bundle", "Upload the bundle before completing the job.");
  }
  await transition(c.env.DB, id, "succeeded", { ...runPatch, bundle_key: key, summary: JSON.stringify(cb.summary) }, "scan finished");
  return c.json({ ok: true }, 200);
});

const published = z.object({
  kind: z.literal("benchmarks.published"),
  index_sha256: z.string().regex(/^[0-9a-f]{64}$/),
  run_ids: z.array(z.string().max(120)).max(50),
});

/** Notice from getnyx/benchmarks that new results are in R2. The data itself is read from R2, not from this body. */
internal.post("/benchmarks/published", async (c) => {
  const body = await verified(c, c.env.INGEST_SECRET, 64 * 1024);
  const p = published.safeParse(parseJson(body));
  if (!p.success) throw new ApiError(422, "invalid_notice", "Notice does not match the schema.");
  // Replay protection without a delivery id: the signature itself is single-use.
  const sigId = await sha256Hex(c.req.header("x-nyx-signature") ?? "");
  if (!(await claimDelivery(c.env.DB, sigId, "benchmarks-published"))) return c.json({ ok: true, replay: true }, 200);
  const obj = await c.env.ARTIFACTS.get("benchmarks/index.json");
  if (!obj) throw new ApiError(409, "missing_index", "benchmarks/index.json is not in R2 yet.");
  const digest = await sha256Hex(await obj.arrayBuffer());
  if (digest !== p.data.index_sha256) throw new ApiError(409, "digest_mismatch", "R2 index does not match the notice.");
  await c.env.DB.prepare("INSERT OR IGNORE INTO benchmark_publications (index_sha256, run_ids, received_at) VALUES (?1, ?2, ?3)")
    .bind(digest, JSON.stringify(p.data.run_ids), nowIso())
    .run();
  return c.json({ ok: true }, 200);
});
