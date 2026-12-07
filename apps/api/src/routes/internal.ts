/**
 * Signed machine-to-machine endpoints. Each request must carry a fresh HMAC
 * signature. (Demo scans need none: the API fetches each run's snapshot from
 * GitHub itself, see sync.ts.)
 */
import { Hono } from "hono";
import { z } from "zod";
import type { AppEnv } from "../app";
import { ApiError, nowIso, parseJson, readBody } from "../http";
import { sha256Hex, verifySignature } from "../crypto";

export const internal = new Hono<AppEnv>();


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
  if (!c.env.ARTIFACTS) throw new ApiError(503, "not_configured", "No R2 bucket is bound.");
  const obj = await c.env.ARTIFACTS.get("benchmarks/index.json");
  if (!obj) throw new ApiError(409, "missing_index", "benchmarks/index.json is not in R2 yet.");
  const digest = await sha256Hex(await obj.arrayBuffer());
  if (digest !== p.data.index_sha256) throw new ApiError(409, "digest_mismatch", "R2 index does not match the notice.");
  await c.env.DB.prepare("INSERT OR IGNORE INTO benchmark_publications (index_sha256, run_ids, received_at) VALUES (?1, ?2, ?3)")
    .bind(digest, JSON.stringify(p.data.run_ids), nowIso())
    .run();
  return c.json({ ok: true }, 200);
});
