import { Hono } from "hono";
import { streamSSE } from "hono/streaming";
import { createScanRequest, parseRepository, TERMINAL, JOB_ID_RE, demoConfig, type DemoConfig } from "@getnyx/schemas";
import type { AppEnv } from "../app";
import { liveMode, limits } from "../env";
import { ApiError, clientIp, nowIso, parseJson, readBody } from "../http";
import { clientKey, safeEqual, sha256Hex } from "../crypto";
import { verifyTurnstile } from "../turnstile";
import { hit } from "../ratelimit";
import { countLiveSince, countOpenLive, events, findReusable, getJob, insertJob, recentScans, toPublic, transition, type JobRow } from "../jobs";
import { providerFor } from "../providers";
import { resolveRepository } from "../repos";
import { syncJob } from "../sync";
import { snapshotBody, snapshotJobId, snapshotMeta } from "../snapshot";

export const scans = new Hono<AppEnv>();

const demoUrl = (env: AppEnv["Bindings"]) => env.DEMO_URL ?? "https://demo.getnyx.io";

scans.get("/demo/config", (c) => {
  const env = c.env;
  const mode = liveMode(env);
  const lim = limits(env);
  const body: DemoConfig = {
    live_scans: mode,
    reason: mode === "disabled" ? (env.LIVE_SCANS_REASON || "Scanning is switched off right now. The scans below still open.") : null,
    turnstile_site_key: mode === "public" ? (env.TURNSTILE_SITE_KEY ?? null) : null,
    provider: env.DEMO_PROVIDER === "fixture" ? "fixture" : "github-actions",
    nyx_version: env.NYX_VERSION ?? "0.9.0",
    limits: { max_repo_mb: lim.maxRepoMb, scans_per_ip_per_hour: lim.scansPerIpPerHour },
  };
  return c.json(demoConfig.parse(body), 200, { "cache-control": "public, max-age=60" });
});

/** The latest finished scan of each repository, for the demo's front page. */
scans.get("/demo/recent", async (c) => {
  const rows = await recentScans(c.env.DB, 12);
  return c.json({ scans: rows.map((r) => toPublic(r, demoUrl(c.env))) }, 200, { "cache-control": "public, max-age=30" });
});

function jobIdParam(id: string): string {
  if (!JOB_ID_RE.test(id)) throw new ApiError(404, "not_found", "No such scan.");
  return id;
}

scans.post("/scans", async (c) => {
  const env = c.env;
  const mode = liveMode(env);
  if (mode === "disabled") throw new ApiError(403, "live_scans_disabled", env.LIVE_SCANS_REASON || "Live scans are switched off.");

  const req = createScanRequest.safeParse(parseJson(await readBody(c.req.raw, 4096)));
  if (!req.success) throw new ApiError(400, "invalid_request", "Expected {repository, ref?, turnstile_token}.");
  const parsed = parseRepository(req.data.repository);
  if (!parsed) throw new ApiError(400, "bad_repository", "Enter a GitHub repository as owner/name or paste its URL.");
  const wantRef = req.data.ref?.trim() || parsed.ref;

  const ip = clientIp(c);
  let requester: JobRow["requester"] = "public";
  const auth = c.req.header("authorization");
  if (auth && env.ADMIN_TOKEN && auth.startsWith("Bearer ") && (await safeEqual(auth.slice(7), env.ADMIN_TOKEN))) {
    requester = "admin";
  } else if (mode === "authorized-only") {
    throw new ApiError(403, "authorization_required", "Live scans are limited to maintainers right now.");
  } else if (!(await verifyTurnstile(env, req.data.turnstile_token, ip, c.get("fetch")))) {
    throw new ApiError(403, "turnstile_failed", "The spam check did not pass. Please try again.");
  }
  if (env.DEMO_PROVIDER === "fixture") requester = "fixture";

  const lim = limits(env);
  const repo = await resolveRepository(env, c.get("fetch"), parsed.repository, wantRef, lim.maxRepoMb);
  const scanner_version = env.NYX_VERSION ?? "0.9.0";
  const config_digest = "sha256:" + (await sha256Hex(JSON.stringify({ nyx: scanner_version, workflow: env.GITHUB_WORKFLOW ?? "demo-scan.yml" })));
  const cache_key = await sha256Hex(JSON.stringify([repo.repository.toLowerCase(), repo.commit, scanner_version, config_digest]));

  // Idempotency: the same key from the same client returns the same job.
  const idem = c.req.header("idempotency-key");
  let idemHash: string | null = null;
  if (idem) {
    if (!/^[A-Za-z0-9_-]{8,128}$/.test(idem)) throw new ApiError(400, "bad_idempotency_key", "Idempotency-Key must be 8 to 128 URL-safe characters.");
    idemHash = await sha256Hex(`${await clientKey(ip, env.IP_HASH_KEY)}:${idem}`);
    const prior = await c.env.DB.prepare("SELECT job_id FROM idempotency WHERE key_hash = ?1 AND created_at >= ?2")
      .bind(idemHash, new Date(Date.now() - 86_400_000).toISOString())
      .first<{ job_id: string }>();
    if (prior) {
      const job = await getJob(c.env.DB, prior.job_id);
      if (job) return c.json({ job: toPublic(job, demoUrl(env)) }, 200);
    }
  }

  // Reuse an identical finished or in-flight scan instead of running another.
  const reusable = await findReusable(c.env.DB, cache_key, lim.cacheTtlHours);
  if (reusable) {
    if (reusable.status !== "succeeded") return c.json({ job: toPublic(reusable, demoUrl(env)) }, 200);
    const now = nowIso();
    const cached: JobRow = { ...reusable, id: crypto.randomUUID(), source: "cached", requester, created_at: now, updated_at: now };
    await insertJob(c.env.DB, cached);
    if (idemHash) await c.env.DB.prepare("INSERT OR IGNORE INTO idempotency (key_hash, job_id, created_at) VALUES (?1, ?2, ?3)").bind(idemHash, cached.id, now).run();
    return c.json({ job: toPublic(cached, demoUrl(env)) }, 200);
  }

  if (requester === "public") {
    const key = await clientKey(ip, env.IP_HASH_KEY);
    const perIp = await hit(c.env.DB, `scan:${key}`, 3600, lim.scansPerIpPerHour);
    if (!perIp.allowed) throw new ApiError(429, "rate_limited", "Too many scans from your network. Try again later.", { "retry-after": String(perIp.retryAfter) });
    const today = new Date().toISOString().slice(0, 10) + "T00:00:00.000Z";
    if ((await countLiveSince(c.env.DB, today)) >= lim.scansPerDay) throw new ApiError(429, "daily_cap", "The demo has run all its scans for today. The scans already made still open.", { "retry-after": "3600" });
  }

  // Global cap on scans running at once, for every requester: the runners are shared
  // with benchmark runs. Approximate under a burst (count, then insert), which the
  // per-IP and daily limits bound.
  if (requester !== "fixture" && (await countOpenLive(c.env.DB)) >= lim.maxConcurrentScans) {
    throw new ApiError(503, "at_capacity", "Two scans are already running. Try again in a few minutes.", { "retry-after": "120" });
  }

  const provider = providerFor(env, c.get("fetch"));
  const now = nowIso();
  const job: JobRow = {
    id: crypto.randomUUID(),
    target: repo.repository,
    repository: repo.repository,
    commit_sha: repo.commit,
    ref: repo.ref,
    preset: "default",
    scanner_version,
    config_digest,
    cache_key,
    provider: provider.name,
    status: "queued",
    source: "live",
    provider_run_id: null,
    provider_run_url: null,
    error: null,
    result_key: null,
    bundle_key: null,
    summary: null,
    requester,
    created_at: now,
    started_at: null,
    completed_at: null,
    updated_at: now,
  };
  await insertJob(c.env.DB, job);
  if (idemHash) await c.env.DB.prepare("INSERT OR IGNORE INTO idempotency (key_hash, job_id, created_at) VALUES (?1, ?2, ?3)").bind(idemHash, job.id, now).run();

  try {
    const run = await provider.dispatch(job);
    const patch = run ? { provider_run_id: run.runId, provider_run_url: run.runUrl } : {};
    await transition(c.env.DB, job.id, "dispatched", patch, `sent to ${provider.name}`);
    if (provider.name === "fixture") await completeWithFixture(c.env, job);
  } catch (e) {
    console.error("dispatch failed", job.id, e instanceof Error ? e.message : "unknown");
    await transition(c.env.DB, job.id, "failed", { error: "The scan could not be started." }, "dispatch failed");
  }
  const fresh = (await getJob(c.env.DB, job.id))!;
  return c.json({ job: toPublic(fresh, demoUrl(env)) }, 202, { location: `/api/scans/${job.id}` });
});

/**
 * Development only, without a GitHub token. No scan runs: the job succeeds at
 * once with no results, and the demo says so. With GITHUB_TOKEN set, local
 * development scans through GitHub Actions like production.
 */
async function completeWithFixture(env: AppEnv["Bindings"], job: JobRow) {
  await transition(env.DB, job.id, "succeeded", { bundle_key: "fixture" }, "development fixture: no scan ran");
}

scans.get("/scans/:id", async (c) => {
  const id = jobIdParam(c.req.param("id"));
  let job = await getJob(c.env.DB, id);
  if (!job) throw new ApiError(404, "not_found", "No such scan.");
  if (!TERMINAL.has(job.status)) job = await syncJob(c.env, job, c.get("fetch"));
  return c.json({ job: toPublic(job, demoUrl(c.env)) }, 200, { "cache-control": TERMINAL.has(job.status) ? "public, max-age=300" : "no-store" });
});

/**
 * Server-sent events with the job's recorded status changes. Each event is a row
 * from job_events: nothing is interpolated or estimated. The stream ends when the
 * job finishes or after about 20 seconds (which keeps each request inside the free
 * plan's 50 database queries); EventSource reconnects with Last-Event-ID.
 */
scans.get("/scans/:id/events", async (c) => {
  const id = jobIdParam(c.req.param("id"));
  const first = await getJob(c.env.DB, id);
  if (!first) throw new ApiError(404, "not_found", "No such scan.");
  const lastId = Number(c.req.header("last-event-id") ?? "0");
  let after = Number.isSafeInteger(lastId) && lastId > 0 ? lastId : 0;
  c.header("cache-control", "no-store");
  return streamSSE(c, async (stream) => {
    const deadline = Date.now() + 20_000;
    let job = first;
    for (;;) {
      for (const e of await events(c.env.DB, id, after)) {
        after = e.seq;
        await stream.writeSSE({ id: String(e.seq), event: "status", data: JSON.stringify(e) });
      }
      if (TERMINAL.has(job.status)) {
        await stream.writeSSE({ event: "end", data: JSON.stringify({ status: job.status }) });
        return;
      }
      if (Date.now() > deadline || stream.aborted) return;
      await stream.sleep(3000);
      job = (await getJob(c.env.DB, id)) ?? job;
      if (!TERMINAL.has(job.status)) job = await syncJob(c.env, job, c.get("fetch"));
    }
  });
});

/** The snapshot behind a finished scan, for the demo site. Snapshots never change. */
async function snapshotFor(c: { env: AppEnv["Bindings"]; req: { param: (n: string) => string } }) {
  const id = jobIdParam(c.req.param("id"));
  const job = await getJob(c.env.DB, id);
  const owner = job?.status === "succeeded" ? snapshotJobId(job.bundle_key) : null;
  const meta = owner ? await snapshotMeta(c.env.DB, owner) : null;
  if (!owner || !meta) throw new ApiError(404, "not_found", "This scan has no results to show.");
  return { owner, meta };
}

scans.get("/scans/:id/snapshot", async (c) => {
  const { meta } = await snapshotFor(c);
  const { nyx_version, scan_root, summary, omitted } = meta.header;
  return c.json({ nyx_version, scan_root, summary, omitted: omitted ?? {} }, 200, { "cache-control": "public, max-age=86400" });
});

/**
 * One of Nyx's answers from the snapshot, by its key (an API path without /api,
 * with its query sorted). The body is gzip as stored; X-Nyx-Status is the status
 * Nyx answered with.
 */
scans.get("/scans/:id/snapshot/entry", async (c) => {
  const { owner, meta } = await snapshotFor(c);
  const key = c.req.query("key") ?? "";
  const entry = Object.hasOwn(meta.header.entries, key) ? meta.header.entries[key] : undefined;
  if (!entry) throw new ApiError(404, "not_captured", "Nyx's answer to this was not kept for the demo.");
  const body = await snapshotBody(c.env.DB, owner, meta, entry);
  return new Response(body, {
    status: 200,
    headers: {
      "content-type": entry[1],
      "content-encoding": "gzip",
      "x-nyx-status": String(entry[0]),
      "cache-control": "public, max-age=86400",
    },
    // Pass the stored gzip through as it is (Workers runtime option).
    ...({ encodeBody: "manual" } as ResponseInit),
  });
});
