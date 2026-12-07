/** Read-only benchmark data, served from the bundles getnyx/benchmarks uploads to R2. */
import { Hono } from "hono";
import { RUN_ID_RE } from "@getnyx/schemas";
import type { AppEnv } from "../app";
import { ApiError } from "../http";

export const benchmarks = new Hono<AppEnv>();

async function serve(bucket: R2Bucket, key: string, cache: string): Promise<Response> {
  const obj = await bucket.get(key);
  if (!obj) throw new ApiError(404, "not_found", "Not published.");
  return new Response(obj.body, {
    headers: { "content-type": "application/json; charset=utf-8", "cache-control": cache, etag: obj.httpEtag },
  });
}

benchmarks.get("/benchmarks", (c) => serve(c.env.ARTIFACTS, "benchmarks/index.json", "public, max-age=300"));

benchmarks.get("/benchmarks/:id", (c) => {
  const id = c.req.param("id");
  if (!RUN_ID_RE.test(id)) throw new ApiError(404, "not_found", "No such run.");
  // Bundles are immutable once published.
  return serve(c.env.ARTIFACTS, `benchmarks/runs/${id}/run.json`, "public, max-age=31536000, immutable");
});

benchmarks.get("/benchmarks/:id/cases", (c) => {
  const id = c.req.param("id");
  if (!RUN_ID_RE.test(id)) throw new ApiError(404, "not_found", "No such run.");
  return serve(c.env.ARTIFACTS, `benchmarks/runs/${id}/cases.json`, "public, max-age=31536000, immutable");
});

benchmarks.get("/scanners", async (c) => {
  const obj = await c.env.ARTIFACTS.get("benchmarks/index.json");
  if (!obj) throw new ApiError(404, "not_found", "Not published.");
  const index = (await obj.json()) as { runs: { channel: string; created_at: string; scanners: { id: string; name: string; version: string }[] }[] };
  const latest = new Map<string, { id: string; name: string; stable: string | null; nightly: string | null; seen: string }>();
  for (const r of index.runs) {
    for (const s of r.scanners) {
      const e = latest.get(s.id) ?? { id: s.id, name: s.name, stable: null, nightly: null, seen: r.created_at };
      if (r.channel === "stable" && !e.stable) e.stable = s.version;
      if (r.channel === "nightly" && !e.nightly) e.nightly = s.version;
      latest.set(s.id, e);
    }
  }
  return c.json({ scanners: [...latest.values()].map(({ seen: _s, ...x }) => x) }, 200, { "cache-control": "public, max-age=300" });
});
