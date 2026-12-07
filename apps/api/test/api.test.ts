import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { BASE_ENV, client, preloaded, reset, scanBody, sign, startProxy, type Proxy } from "./helpers";

let proxy: Proxy;
beforeAll(async () => {
  proxy = await startProxy();
}, 60_000);
afterAll(async () => {
  await proxy?.dispose();
});
beforeEach(async () => {
  await reset(proxy);
});

const json = { "content-type": "application/json" };
const admin = { ...json, authorization: "Bearer admin-token" };

async function adminScan(proxyVars = {}, target = "juice-shop", preset = "default") {
  const api = client(proxy, { LIVE_SCANS: "authorized-only", ...proxyVars });
  const res = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody(target, preset) });
  return { api, res, body: (await res.json()) as any };
}

/** A result body that describes exactly the job, built from the committed preloaded scan. */
function resultFor(job: any, runId: number) {
  const r = preloaded(job.target);
  r.origin = "github-actions";
  r.job_id = job.id;
  r.scanner.preset = job.preset;
  r.run = { url: `https://github.com/getnyx/benchmarks/actions/runs/${runId}`, started_at: null, finished_at: null, duration_s: 1 };
  return r;
}

function callback(job: any, runId: number, overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    kind: "demo.completed",
    job_id: job.id,
    status: "success",
    github: { repository: "getnyx/benchmarks", run_id: runId, run_attempt: 1 },
    result: resultFor(job, runId),
    ...overrides,
  });
}

describe("kill switch", () => {
  it("defaults to disabled and refuses scans", async () => {
    const api = client(proxy, { LIVE_SCANS: undefined });
    const cfg = (await (await api.request("/api/demo/config")).json()) as any;
    expect(cfg.live_scans).toBe("disabled");
    expect(cfg.reason).toBeTruthy();
    const res = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() });
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("live_scans_disabled");
    expect(api.calls).toHaveLength(0);
  });

  it("treats unknown values as disabled", async () => {
    const api = client(proxy, { LIVE_SCANS: "yes" });
    expect(((await (await api.request("/api/demo/config")).json()) as any).live_scans).toBe("disabled");
  });
});

describe("authorized-only mode", () => {
  it("refuses requests without the admin token", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only" }, { turnstile: true });
    const res = await api.request("/api/scans", { method: "POST", headers: json, body: scanBody() });
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("authorization_required");
    const wrong = await api.request("/api/scans", { method: "POST", headers: { ...json, authorization: "Bearer nope" }, body: scanBody() });
    expect(wrong.status).toBe(403);
  });

  it("dispatches the pinned target to GitHub Actions with the admin token", async () => {
    const { api, res, body } = await adminScan();
    expect(res.status).toBe(202);
    expect(body.job.status).toBe("dispatched");
    expect(body.job.commit).toBe("bbcf269708853b5b0456566e66f812e9104117cc");
    const dispatch = api.calls.find((c) => c.url.endsWith("/actions/workflows/demo-scan.yml/dispatches"))!;
    expect(dispatch.url).toBe("https://api.github.com/repos/getnyx/benchmarks/actions/workflows/demo-scan.yml/dispatches");
    expect(JSON.parse(dispatch.body)).toEqual({ ref: "main", inputs: { job_id: body.job.id, target: "juice-shop", preset: "default" }, return_run_details: true });
  });

  it("links the job to its run when GitHub returns the run id, then follows that run directly", async () => {
    const html = "https://github.com/getnyx/benchmarks/actions/runs/777";
    const api = client(proxy, { LIVE_SCANS: "authorized-only" }, { dispatch: [{ status: 200, body: { workflow_run_id: 777, run_url: "https://api.github.com/repos/getnyx/benchmarks/actions/runs/777", html_url: html } }] });
    const res = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() });
    const body = (await res.json()) as any;
    expect(body.job.status).toBe("dispatched");
    expect(body.job.provider_run_url).toBe(html);
    const later = client(proxy, {}, { run: { id: 777, html_url: html, status: "in_progress", conclusion: null, display_title: `demo-scan ${body.job.id} juice-shop`, created_at: body.job.created_at } });
    const status = (await (await later.request(`/api/scans/${body.job.id}`)).json()) as any;
    expect(status.job.status).toBe("running");
    expect(later.calls.some((c) => c.url === "https://api.github.com/repos/getnyx/benchmarks/actions/runs/777")).toBe(true);
    expect(later.calls.some((c) => c.url.includes("/runs?"))).toBe(false);
  });

  it("ignores a returned run URL that points at another repository", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only" }, { dispatch: [{ status: 200, body: { workflow_run_id: 9, html_url: "https://github.com/evil/repo/actions/runs/9" } }] });
    const body = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() })).json()) as any;
    expect(body.job.status).toBe("dispatched");
    expect(body.job.provider_run_url).toBeNull();
  });

  it("retries a transient dispatch failure with backoff, but not a refusal", async () => {
    const flaky = client(proxy, { LIVE_SCANS: "authorized-only" }, { dispatch: ["network-error", 502, 204] });
    const ok = (await (await flaky.request("/api/scans", { method: "POST", headers: admin, body: scanBody("juice-shop") })).json()) as any;
    expect(ok.job.status).toBe("dispatched");
    expect(flaky.calls.filter((c) => c.url.endsWith("/dispatches"))).toHaveLength(3);
    const refused = client(proxy, { LIVE_SCANS: "authorized-only" }, { dispatch: [422, 204] });
    const no = (await (await refused.request("/api/scans", { method: "POST", headers: admin, body: scanBody("nodegoat") })).json()) as any;
    expect(no.job.status).toBe("failed");
    expect(refused.calls.filter((c) => c.url.endsWith("/dispatches"))).toHaveLength(1);
  });

  it("refuses new scans while the concurrency cap is reached", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only", MAX_CONCURRENT_SCANS: "1" });
    expect((await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("juice-shop") })).status).toBe(202);
    const busy = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("nodegoat") });
    expect(busy.status).toBe(503);
    expect(busy.headers.get("retry-after")).toBe("120");
    expect(((await busy.json()) as any).error.code).toBe("at_capacity");
  });

  it("marks the job failed when GitHub refuses the dispatch", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only" }, { dispatchStatus: 422 });
    const res = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() });
    const body = (await res.json()) as any;
    expect(body.job.status).toBe("failed");
    expect(body.job.error).toBe("The scan could not be started.");
  });
});

describe("request validation", () => {
  it("rejects targets outside the allowlist and malformed bodies", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only" });
    const unknown = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("torvalds-linux") });
    expect(unknown.status).toBe(400);
    expect(((await unknown.json()) as any).error.code).toBe("unknown_target");
    const extra = await api.request("/api/scans", { method: "POST", headers: admin, body: JSON.stringify({ target: "juice-shop", ref: "evil" }) });
    expect(extra.status).toBe(400);
    const notJson = await api.request("/api/scans", { method: "POST", headers: admin, body: "{" });
    expect(notJson.status).toBe(400);
    const huge = await api.request("/api/scans", { method: "POST", headers: admin, body: JSON.stringify({ target: "juice-shop", turnstile_token: "x".repeat(5000) }) });
    expect(huge.status).toBe(413);
    expect(api.calls).toHaveLength(0);
  });

  it("returns 404 for job ids that are not UUIDv4", async () => {
    const api = client(proxy);
    expect((await api.request("/api/scans/../../etc")).status).toBe(404);
    expect((await api.request("/api/scans/123")).status).toBe(404);
  });
});

describe("public mode", () => {
  it("requires a passing Turnstile check", async () => {
    const api = client(proxy, { LIVE_SCANS: "public" }, { turnstile: false });
    const res = await api.request("/api/scans", { method: "POST", headers: json, body: scanBody() });
    expect(res.status).toBe(403);
    expect(((await res.json()) as any).error.code).toBe("turnstile_failed");
    expect(api.calls.some((c) => c.url.includes("/dispatches"))).toBe(false);
  });

  it("fails closed when the Turnstile secret is missing", async () => {
    const api = client(proxy, { LIVE_SCANS: "public", TURNSTILE_SECRET: undefined }, { turnstile: true });
    expect((await api.request("/api/scans", { method: "POST", headers: json, body: scanBody() })).status).toBe(403);
  });

  it("rate limits each network per hour", async () => {
    const api = client(proxy, { LIVE_SCANS: "public", SCANS_PER_IP_PER_HOUR: "2", MAX_CONCURRENT_SCANS: "10" }, { turnstile: true });
    const post = (target: string, ip?: string) => api.request("/api/scans", { method: "POST", headers: json, body: scanBody(target), ip });
    expect((await post("juice-shop")).status).toBe(202);
    expect((await post("nodegoat")).status).toBe(202);
    const third = await post("webgoat");
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toMatch(/^\d+$/);
    expect((await post("webgoat", "198.51.100.9")).status).toBe(202);
    const stored = await proxy.env.DB.prepare("SELECT key FROM rate_limits").all<{ key: string }>();
    expect(stored.results.every((r) => !r.key.includes("203.0.113.7"))).toBe(true);
  });

  it("stops at the daily cap", async () => {
    const api = client(proxy, { LIVE_SCANS: "public", SCANS_PER_DAY: "1" }, { turnstile: true });
    expect((await api.request("/api/scans", { method: "POST", headers: json, body: scanBody("juice-shop") })).status).toBe(202);
    const res = await api.request("/api/scans", { method: "POST", headers: json, body: scanBody("nodegoat"), ip: "198.51.100.9" });
    expect(res.status).toBe(429);
    expect(((await res.json()) as any).error.code).toBe("daily_cap");
  });
});

describe("idempotency and caching", () => {
  it("returns the same job for a repeated Idempotency-Key", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only" });
    const headers = { ...admin, "idempotency-key": "retry-key-0001" };
    const a = (await (await api.request("/api/scans", { method: "POST", headers, body: scanBody() })).json()) as any;
    const b = (await (await api.request("/api/scans", { method: "POST", headers, body: scanBody() })).json()) as any;
    expect(b.job.id).toBe(a.job.id);
    expect(api.calls.filter((c) => c.url.includes("/dispatches"))).toHaveLength(1);
    const bad = await api.request("/api/scans", { method: "POST", headers: { ...admin, "idempotency-key": "a b" }, body: scanBody() });
    expect(bad.status).toBe(400);
  });

  it("joins an identical scan that is still running instead of dispatching another", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only" });
    const a = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() })).json()) as any;
    const b = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() })).json()) as any;
    expect(b.job.id).toBe(a.job.id);
    const c = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("juice-shop", "full") })).json()) as any;
    expect(c.job.id).not.toBe(a.job.id);
  });
});

describe("signed completion callback", () => {
  it("accepts a valid result, serves it, replays harmlessly and reuses it as a cached scan", async () => {
    const { api, body } = await adminScan();
    const job = body.job;
    const payload = callback(job, 4242);
    const headers = sign("callback-secret", payload);
    const res = await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers, body: payload });
    expect(res.status).toBe(200);

    const status = (await (await api.request(`/api/scans/${job.id}`)).json()) as any;
    expect(status.job.status).toBe("succeeded");
    expect(status.job.provider_run_url).toBe("https://github.com/getnyx/benchmarks/actions/runs/4242");

    const results = await api.request(`/api/scans/${job.id}/results`);
    expect(results.status).toBe(200);
    const doc = (await results.json()) as any;
    expect(doc.origin).toBe("github-actions");
    expect(doc.job_id).toBe(job.id);

    const replay = await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers, body: payload });
    expect(((await replay.json()) as any).replay).toBe(true);

    const again = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() })).json()) as any;
    expect(again.job.source).toBe("cached");
    expect(again.job.status).toBe("succeeded");
    expect(again.job.id).not.toBe(job.id);
    expect((await api.request(`/api/scans/${again.job.id}/results`)).status).toBe(200);
    expect(api.calls.filter((c) => c.url.includes("/dispatches"))).toHaveLength(1);
  });

  it("rejects bad, stale or missing signatures", async () => {
    const { api, body } = await adminScan();
    const payload = callback(body.job, 1);
    const wrongKey = sign("other-secret", payload);
    expect((await api.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: wrongKey, body: payload })).status).toBe(401);
    const stale = sign("callback-secret", payload, Math.floor(Date.now() / 1000) - 3600);
    expect((await api.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: stale, body: payload })).status).toBe(401);
    const tampered = sign("callback-secret", payload);
    expect((await api.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: tampered, body: payload.replace("4242", "4243") + " " })).status).toBe(401);
    expect((await api.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: json, body: payload })).status).toBe(401);
    const missing = client(proxy, { CALLBACK_SECRET: undefined });
    expect((await missing.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: sign("callback-secret", payload), body: payload })).status).toBe(503);
  });

  it("rejects callbacks from another repository and results for another target", async () => {
    const { api, body } = await adminScan();
    const job = body.job;
    const foreign = callback(job, 7, { github: { repository: "someone/fork", run_id: 7, run_attempt: 1 } });
    expect((await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers: sign("callback-secret", foreign), body: foreign })).status).toBe(422);

    const r = resultFor(job, 7);
    r.target = preloaded("nodegoat").target;
    const swapped = callback(job, 7, { result: r });
    const res = await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers: sign("callback-secret", swapped), body: swapped });
    expect(res.status).toBe(422);
    const status = (await (await api.request(`/api/scans/${job.id}`)).json()) as any;
    expect(status.job.status).toBe("failed");
    expect((await api.request(`/api/scans/${job.id}/results`)).status).toBe(409);
  });

  it("records a failed run and ignores later callbacks", async () => {
    const { api, body } = await adminScan();
    const job = body.job;
    const failed = JSON.stringify({ kind: "demo.failed", job_id: job.id, status: "failure", github: { repository: "getnyx/benchmarks", run_id: 9, run_attempt: 1 }, result: null });
    expect((await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers: sign("callback-secret", failed), body: failed })).status).toBe(200);
    const late = callback(job, 9);
    const res = await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers: sign("callback-secret", late), body: late });
    expect(((await res.json()) as any).ignored).toBeTruthy();
    expect(((await (await api.request(`/api/scans/${job.id}`)).json()) as any).job.status).toBe("failed");
  });
});

describe("status from GitHub", () => {
  it("never reports success from the run list alone", async () => {
    const { body } = await adminScan();
    const job = body.job;
    const api = client(proxy, {}, {
      runs: [{ id: 55, html_url: "https://github.com/getnyx/benchmarks/actions/runs/55", status: "completed", conclusion: "success", display_title: `demo-scan ${job.id} juice-shop`, created_at: job.created_at }],
    });
    const status = (await (await api.request(`/api/scans/${job.id}`)).json()) as any;
    expect(status.job.status).toBe("running");
    expect(status.job.provider_run_url).toBe("https://github.com/getnyx/benchmarks/actions/runs/55");
  });

  it("ignores runs whose title names another job", async () => {
    const { body } = await adminScan();
    const api = client(proxy, {}, {
      runs: [{ id: 56, html_url: "https://github.com/getnyx/benchmarks/actions/runs/56", status: "completed", conclusion: "failure", display_title: "demo-scan 00000000-0000-4000-8000-000000000000 juice-shop", created_at: body.job.created_at }],
    });
    expect(((await (await api.request(`/api/scans/${body.job.id}`)).json()) as any).job.status).toBe("dispatched");
  });
});

describe("server-sent events", () => {
  it("replays recorded status changes, resumes after Last-Event-ID, and ends on a final state", async () => {
    const { api, body } = await adminScan();
    const job = body.job;
    const payload = callback(job, 77);
    await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers: sign("callback-secret", payload), body: payload });

    const text = await (await api.request(`/api/scans/${job.id}/events`)).text();
    const statusEvents = (t: string) => [...t.matchAll(/event: status\ndata: .*"status":"(\w+)"/g)].map((m) => m[1]);
    const statuses = statusEvents(text);
    expect(statuses).toEqual(["queued", "dispatched", "succeeded"]);
    expect(text).toContain("event: end");

    const ids = [...text.matchAll(/^id: (\d+)$/gm)].map((m) => m[1]!);
    const resumed = await (await api.request(`/api/scans/${job.id}/events`, { headers: { "last-event-id": ids[1]! } })).text();
    expect(statusEvents(resumed)).toEqual(["succeeded"]);
  });
});

describe("fixture provider", () => {
  it("is refused outside development", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only", DEMO_PROVIDER: "fixture", ENVIRONMENT: "production" });
    const res = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() });
    expect(res.status).toBe(500);
  });

  it("in development, stores the committed result labelled as a fixture", async () => {
    await proxy.env.ARTIFACTS.put("preloaded/juice-shop.json", JSON.stringify(preloaded("juice-shop")));
    const api = client(proxy, { LIVE_SCANS: "authorized-only", DEMO_PROVIDER: "fixture", ENVIRONMENT: "development" });
    const body = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() })).json()) as any;
    expect(body.job.status).toBe("succeeded");
    expect(body.job.provider).toBe("fixture");
    const doc = (await (await api.request(`/api/scans/${body.job.id}/results`)).json()) as any;
    expect(doc.provenance.note).toMatch(/No scan ran/);
    expect(api.calls).toHaveLength(0);
  });
});

describe("contact form", () => {
  const form = { name: "Ada", email: "ada@example.com", company: "Example", repos: "11-100", message: "Interested in early access.", "cf-turnstile-response": "tok" };

  it("stores a valid request after Turnstile passes", async () => {
    const api = client(proxy, {}, { turnstile: true });
    const res = await api.request("/api/contact", { method: "POST", headers: { ...json, accept: "application/json" }, body: JSON.stringify(form) });
    expect(res.status).toBe(200);
    const row = await proxy.env.DB.prepare("SELECT email FROM contact_requests").first<{ email: string }>();
    expect(row?.email).toBe("ada@example.com");
  });

  it("redirects a plain form post back to the enterprise page", async () => {
    const api = client(proxy, { MARKETING_URL: "https://getnyx.io" }, { turnstile: true });
    const res = await api.request("/api/contact", { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams(form).toString() });
    expect(res.status).toBe(303);
    expect(res.headers.get("location")).toBe("https://getnyx.io/enterprise?sent=1");
  });

  it("rejects the honeypot, bad input and failed Turnstile", async () => {
    const api = client(proxy, {}, { turnstile: true });
    const honeypot = await api.request("/api/contact", { method: "POST", headers: json, body: JSON.stringify({ ...form, website: "http://spam" }) });
    expect(honeypot.status).toBe(400);
    const badEmail = await api.request("/api/contact", { method: "POST", headers: json, body: JSON.stringify({ ...form, email: "nope" }) });
    expect(badEmail.status).toBe(400);
    const denied = client(proxy, {}, { turnstile: false });
    expect((await denied.request("/api/contact", { method: "POST", headers: json, body: JSON.stringify(form) })).status).toBe(403);
    expect(await proxy.env.DB.prepare("SELECT count(*) AS n FROM contact_requests").first("n")).toBe(0);
  });

  it("rate limits repeated messages", async () => {
    const api = client(proxy, { CONTACTS_PER_IP_PER_HOUR: "1" }, { turnstile: true });
    const post = () => api.request("/api/contact", { method: "POST", headers: json, body: JSON.stringify(form) });
    expect((await post()).status).toBe(303);
    expect((await post()).status).toBe(429);
  });
});

describe("benchmarks", () => {
  const index = JSON.stringify({ schema_version: "1", runs: [{ run_id: "x", channel: "stable", created_at: "2026-12-07T00:00:00Z", scanners: [{ id: "nyx", name: "Nyx", version: "0.9.0" }] }] });
  const digest = createHash("sha256").update(index).digest("hex");

  it("serves the published index and derives scanner versions", async () => {
    await proxy.env.ARTIFACTS.put("benchmarks/index.json", index);
    const api = client(proxy);
    expect((await api.request("/api/benchmarks")).status).toBe(200);
    const scanners = (await (await api.request("/api/scanners")).json()) as any;
    expect(scanners.scanners).toEqual([{ id: "nyx", name: "Nyx", stable: "0.9.0", nightly: null }]);
    expect((await api.request("/api/benchmarks/..%2F..%2Fsecret")).status).toBe(404);
  });

  it("records a signed publication notice only when the R2 index matches", async () => {
    await proxy.env.ARTIFACTS.put("benchmarks/index.json", index);
    const api = client(proxy);
    const ok = JSON.stringify({ kind: "benchmarks.published", index_sha256: digest, run_ids: ["x"] });
    expect((await api.request("/internal/benchmarks/published", { method: "POST", headers: sign("ingest-secret", ok), body: ok })).status).toBe(200);
    const wrong = JSON.stringify({ kind: "benchmarks.published", index_sha256: "0".repeat(64), run_ids: [] });
    expect((await api.request("/internal/benchmarks/published", { method: "POST", headers: sign("ingest-secret", wrong), body: wrong })).status).toBe(409);
    expect((await api.request("/internal/benchmarks/published", { method: "POST", headers: sign("callback-secret", ok), body: ok })).status).toBe(401);
  });
});

describe("headers", () => {
  it("allows only configured origins and sets security headers", async () => {
    const api = client(proxy);
    const good = await api.request("/api/health", { headers: { origin: "https://demo.getnyx.io" } });
    expect(good.headers.get("access-control-allow-origin")).toBe("https://demo.getnyx.io");
    const bad = await api.request("/api/health", { headers: { origin: "https://evil.example" } });
    expect(bad.headers.get("access-control-allow-origin")).toBeNull();
    expect(good.headers.get("x-content-type-options")).toBe("nosniff");
    expect(BASE_ENV.LIVE_SCANS).toBe("disabled");
  });
});
