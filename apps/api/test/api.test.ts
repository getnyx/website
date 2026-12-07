import { afterAll, beforeAll, beforeEach, describe, expect, it } from "vitest";
import { createHash } from "node:crypto";
import { BASE_ENV, BUNDLE, client, commitFor, reset, scanBody, sign, signBytes, startProxy, type Proxy } from "./helpers";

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

async function adminScan(vars = {}, repository = "juice-shop/juice-shop", script: Parameters<typeof client>[2] = {}) {
  const api = client(proxy, { LIVE_SCANS: "authorized-only", ...vars }, script);
  const res = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody(repository) });
  return { api, res, body: (await res.json()) as any };
}

const summary = {
  schema_version: "2",
  nyx_version: "0.9.0",
  scan_id: "3dce0307-1111-4222-8333-444455556666",
  started_at: "2026-12-07T10:00:00Z",
  finished_at: "2026-12-07T10:00:01Z",
  duration_s: 0.62,
  files_scanned: 102,
  languages: ["javascript"],
  findings: { total: 27, high: 9, medium: 12, low: 6 },
};

function callback(job: any, runId: number, overrides: Record<string, unknown> = {}) {
  return JSON.stringify({
    kind: "demo.completed",
    job_id: job.id,
    status: "success",
    github: { repository: "getnyx/benchmarks", run_id: runId, run_attempt: 1 },
    summary,
    ...overrides,
  });
}

async function uploadBundle(api: ReturnType<typeof client>, job: any, body: Uint8Array = BUNDLE) {
  return api.request(`/internal/jobs/${job.id}/bundle`, { method: "PUT", headers: signBytes("callback-secret", body), body });
}

async function finish(api: ReturnType<typeof client>, job: any, runId = 4242) {
  expect((await uploadBundle(api, job)).status).toBe(200);
  const payload = callback(job, runId);
  return api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers: sign("callback-secret", payload), body: payload });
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

  it("stays off until the GitHub token and Turnstile keys exist", async () => {
    const live = async (vars: Record<string, string | undefined>) =>
      ((await (await client(proxy, { LIVE_SCANS: "public", ...vars }).request("/api/demo/config")).json()) as any).live_scans;
    expect(await live({})).toBe("public");
    expect(await live({ GITHUB_TOKEN: undefined })).toBe("disabled");
    expect(await live({ TURNSTILE_SECRET: undefined })).toBe("disabled");
    expect(await live({ TURNSTILE_SITE_KEY: undefined })).toBe("disabled");
    expect(await live({ GITHUB_TOKEN: undefined, DEMO_PROVIDER: "fixture", ENVIRONMENT: "development", TURNSTILE_SECRET: undefined })).toBe("public");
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

  it("resolves the repository to one commit and dispatches it to GitHub Actions", async () => {
    const { api, res, body } = await adminScan();
    expect(res.status).toBe(202);
    expect(body.job.status).toBe("dispatched");
    expect(body.job.repository).toBe("juice-shop/juice-shop");
    expect(body.job.ref).toBe("main");
    expect(body.job.commit).toBe(commitFor("juice-shop/juice-shop", "main"));
    expect(body.job.open_url).toBeNull();
    const dispatch = api.calls.find((c) => c.url.endsWith("/actions/workflows/demo-scan.yml/dispatches"))!;
    expect(dispatch.url).toBe("https://api.github.com/repos/getnyx/benchmarks/actions/workflows/demo-scan.yml/dispatches");
    expect(JSON.parse(dispatch.body)).toEqual({
      ref: "main",
      inputs: { job_id: body.job.id, repository: "juice-shop/juice-shop", commit: body.job.commit },
      return_run_details: true,
    });
  });

  it("accepts a pasted URL with a branch and uses GitHub's spelling of the name", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only" }, { repos: { "Owner/Repo": { full_name: "owner/repo" } } });
    const res = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("https://github.com/Owner/Repo/tree/develop") });
    const body = (await res.json()) as any;
    expect(res.status).toBe(202);
    expect(body.job.repository).toBe("owner/repo");
    expect(body.job.ref).toBe("develop");
    expect(body.job.commit).toBe(commitFor("owner/repo", "develop"));
  });

  it("links the job to its run when GitHub returns the run id, then follows that run directly", async () => {
    const html = "https://github.com/getnyx/benchmarks/actions/runs/777";
    const { body } = await adminScan({}, "juice-shop/juice-shop", { dispatch: [{ status: 200, body: { workflow_run_id: 777, run_url: "https://api.github.com/repos/getnyx/benchmarks/actions/runs/777", html_url: html } }] });
    expect(body.job.status).toBe("dispatched");
    expect(body.job.provider_run_url).toBe(html);
    const later = client(proxy, {}, { run: { id: 777, html_url: html, status: "in_progress", conclusion: null, display_title: `demo-scan ${body.job.id} juice-shop/juice-shop`, created_at: body.job.created_at } });
    const status = (await (await later.request(`/api/scans/${body.job.id}`)).json()) as any;
    expect(status.job.status).toBe("running");
    expect(later.calls.some((c) => c.url === "https://api.github.com/repos/getnyx/benchmarks/actions/runs/777")).toBe(true);
    expect(later.calls.some((c) => c.url.includes("/runs?"))).toBe(false);
  });

  it("ignores a returned run URL that points at another repository", async () => {
    const { body } = await adminScan({}, "juice-shop/juice-shop", { dispatch: [{ status: 200, body: { workflow_run_id: 9, html_url: "https://github.com/evil/repo/actions/runs/9" } }] });
    expect(body.job.status).toBe("dispatched");
    expect(body.job.provider_run_url).toBeNull();
  });

  it("retries a transient dispatch failure with backoff, but not a refusal", async () => {
    const flaky = client(proxy, { LIVE_SCANS: "authorized-only" }, { dispatch: ["network-error", 502, 204] });
    const ok = (await (await flaky.request("/api/scans", { method: "POST", headers: admin, body: scanBody("a/one") })).json()) as any;
    expect(ok.job.status).toBe("dispatched");
    expect(flaky.calls.filter((c) => c.url.endsWith("/dispatches"))).toHaveLength(3);
    const refused = client(proxy, { LIVE_SCANS: "authorized-only" }, { dispatch: [422, 204] });
    const no = (await (await refused.request("/api/scans", { method: "POST", headers: admin, body: scanBody("a/two") })).json()) as any;
    expect(no.job.status).toBe("failed");
    expect(no.job.error).toBe("The scan could not be started.");
    expect(refused.calls.filter((c) => c.url.endsWith("/dispatches"))).toHaveLength(1);
  });

  it("refuses new scans while the concurrency cap is reached", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only", MAX_CONCURRENT_SCANS: "1" });
    expect((await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("a/one") })).status).toBe(202);
    const busy = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("a/two") });
    expect(busy.status).toBe(503);
    expect(busy.headers.get("retry-after")).toBe("120");
    expect(((await busy.json()) as any).error.code).toBe("at_capacity");
  });
});

describe("repository checks", () => {
  const post = async (repository: string, repos: Record<string, any> = {}, vars = {}) => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only", ...vars }, { repos });
    const res = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody(repository) });
    return { res, code: res.status === 202 ? null : ((await res.json()) as any).error.code, api };
  };

  it("rejects input that is not a GitHub repository without calling GitHub", async () => {
    for (const bad of ["torvalds", "https://gitlab.com/a/b", "a/b/c/d", "../../etc/passwd", "a/b c"]) {
      const { res, code, api } = await post(bad);
      expect(res.status, bad).toBe(400);
      expect(code, bad).toBe("bad_repository");
      expect(api.calls).toHaveLength(0);
    }
  });

  it("refuses private, missing, oversized and empty repositories and unknown refs", async () => {
    expect((await post("a/private", { "a/private": { private: true } })).code).toBe("repository_not_found");
    expect((await post("a/missing", { "a/missing": { status: 404 } })).code).toBe("repository_not_found");
    const big = await post("a/big", { "a/big": { size_kb: 900 * 1024 } }, { MAX_REPO_MB: "250" });
    expect(big.res.status).toBe(413);
    expect(big.code).toBe("repository_too_large");
    expect((await post("a/empty", { "a/empty": { refs: { main: 409 } } })).code).toBe("repository_empty");
    const api = client(proxy, { LIVE_SCANS: "authorized-only" }, { repos: { "a/b": { refs: { nope: 422 } } } });
    const res = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("a/b", "tok", "nope") });
    expect(((await res.json()) as any).error.code).toBe("ref_not_found");
    expect(api.calls.some((c) => c.url.includes("/dispatches"))).toBe(false);
  });

  it("reports GitHub rate limiting as a temporary failure", async () => {
    const { res, code } = await post("a/b", { "a/b": { status: 403 } });
    expect(res.status).toBe(503);
    expect(code).toBe("github_rate_limited");
  });

  it("rejects malformed bodies and unsafe refs", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only" });
    const extra = await api.request("/api/scans", { method: "POST", headers: admin, body: JSON.stringify({ repository: "a/b", preset: "full" }) });
    expect(extra.status).toBe(400);
    const notJson = await api.request("/api/scans", { method: "POST", headers: admin, body: "{" });
    expect(notJson.status).toBe(400);
    const huge = await api.request("/api/scans", { method: "POST", headers: admin, body: JSON.stringify({ repository: "a/b", turnstile_token: "x".repeat(5000) }) });
    expect(huge.status).toBe(413);
    const ref = await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("a/b", "tok", "../../x") });
    expect(ref.status).toBe(400);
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
    expect(api.calls.some((c) => c.url.includes("/dispatches") || c.url.includes("/repos/juice-shop"))).toBe(false);
  });

  it("fails closed when the Turnstile secret is missing", async () => {
    const api = client(proxy, { LIVE_SCANS: "public", TURNSTILE_SECRET: undefined }, { turnstile: true });
    expect((await api.request("/api/scans", { method: "POST", headers: json, body: scanBody() })).status).toBe(403);
  });

  it("rate limits each network per hour", async () => {
    const api = client(proxy, { LIVE_SCANS: "public", SCANS_PER_IP_PER_HOUR: "2", MAX_CONCURRENT_SCANS: "10" }, { turnstile: true });
    const post = (repository: string, ip?: string) => api.request("/api/scans", { method: "POST", headers: json, body: scanBody(repository), ip });
    expect((await post("a/one")).status).toBe(202);
    expect((await post("a/two")).status).toBe(202);
    const third = await post("a/three");
    expect(third.status).toBe(429);
    expect(third.headers.get("retry-after")).toMatch(/^\d+$/);
    expect((await post("a/three", "198.51.100.9")).status).toBe(202);
    const stored = await proxy.env.DB.prepare("SELECT key FROM rate_limits").all<{ key: string }>();
    expect(stored.results.every((r) => !r.key.includes("203.0.113.7"))).toBe(true);
  });

  it("stops at the daily cap", async () => {
    const api = client(proxy, { LIVE_SCANS: "public", SCANS_PER_DAY: "1" }, { turnstile: true });
    expect((await api.request("/api/scans", { method: "POST", headers: json, body: scanBody("a/one") })).status).toBe(202);
    const res = await api.request("/api/scans", { method: "POST", headers: json, body: scanBody("a/two"), ip: "198.51.100.9" });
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
    const b = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("https://github.com/juice-shop/juice-shop") })).json()) as any;
    expect(b.job.id).toBe(a.job.id);
    const c = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody("juice-shop/juice-shop", "tok", "develop") })).json()) as any;
    expect(c.job.id).not.toBe(a.job.id);
  });
});

describe("bundle upload and completion", () => {
  it("stores the bundle, completes with a summary, replays harmlessly and reuses the scan", async () => {
    const { api, body } = await adminScan();
    const job = body.job;
    expect((await finish(api, job)).status).toBe(200);
    expect(await proxy.env.ARTIFACTS.head(`bundles/${job.id}.tar.gz`)).toBeTruthy();

    const status = (await (await api.request(`/api/scans/${job.id}`)).json()) as any;
    expect(status.job.status).toBe("succeeded");
    expect(status.job.summary.findings.total).toBe(27);
    expect(status.job.open_url).toBe(`http://localhost:4323/s/${job.id}`);
    expect(status.job.provider_run_url).toBe("https://github.com/getnyx/benchmarks/actions/runs/4242");

    const payload = callback(job, 4242);
    const replay = await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers: sign("callback-secret", payload), body: payload });
    expect(((await replay.json()) as any).ignored).toBeTruthy();

    const again = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() })).json()) as any;
    expect(again.job.source).toBe("cached");
    expect(again.job.status).toBe("succeeded");
    expect(again.job.id).not.toBe(job.id);
    expect(again.job.open_url).toBe(`http://localhost:4323/s/${again.job.id}`);
    expect(api.calls.filter((c) => c.url.includes("/dispatches"))).toHaveLength(1);

    const recent = (await (await api.request("/api/demo/recent")).json()) as any;
    expect(recent.scans.map((s: any) => s.repository)).toEqual(["juice-shop/juice-shop"]);
  });

  it("fails the job when the callback arrives without a bundle", async () => {
    const { api, body } = await adminScan();
    const payload = callback(body.job, 5);
    const res = await api.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: sign("callback-secret", payload), body: payload });
    expect(res.status).toBe(409);
    const status = (await (await api.request(`/api/scans/${body.job.id}`)).json()) as any;
    expect(status.job.status).toBe("failed");
    expect(status.job.open_url).toBeNull();
  });

  it("refuses unsigned, non-gzip and late bundles", async () => {
    const { api, body } = await adminScan();
    const job = body.job;
    expect((await api.request(`/internal/jobs/${job.id}/bundle`, { method: "PUT", headers: { "content-type": "application/gzip" }, body: BUNDLE })).status).toBe(401);
    expect((await api.request(`/internal/jobs/${job.id}/bundle`, { method: "PUT", headers: signBytes("other-secret", BUNDLE), body: BUNDLE })).status).toBe(401);
    const text = new TextEncoder().encode("not a tarball");
    expect((await uploadBundle(api, job, text)).status).toBe(422);
    expect((await finish(api, job)).status).toBe(200);
    expect((await uploadBundle(api, job)).status).toBe(409);
  });

  it("rejects bad, stale or missing signatures on the callback", async () => {
    const { api, body } = await adminScan();
    const payload = callback(body.job, 1);
    const wrongKey = sign("other-secret", payload);
    expect((await api.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: wrongKey, body: payload })).status).toBe(401);
    const stale = sign("callback-secret", payload, Math.floor(Date.now() / 1000) - 3600);
    expect((await api.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: stale, body: payload })).status).toBe(401);
    const tampered = sign("callback-secret", payload);
    expect((await api.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: tampered, body: payload + " " })).status).toBe(401);
    expect((await api.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: json, body: payload })).status).toBe(401);
    const missing = client(proxy, { CALLBACK_SECRET: undefined });
    expect((await missing.request(`/internal/jobs/${body.job.id}/complete`, { method: "POST", headers: sign("callback-secret", payload), body: payload })).status).toBe(503);
  });

  it("rejects callbacks from another repository or run", async () => {
    const { api, body } = await adminScan({}, "juice-shop/juice-shop", { dispatch: [{ status: 200, body: { workflow_run_id: 31, html_url: "https://github.com/getnyx/benchmarks/actions/runs/31" } }] });
    const job = body.job;
    const foreign = callback(job, 31, { github: { repository: "someone/fork", run_id: 31, run_attempt: 1 } });
    expect((await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers: sign("callback-secret", foreign), body: foreign })).status).toBe(422);
    const otherRun = callback(job, 32);
    expect((await api.request(`/internal/jobs/${job.id}/complete`, { method: "POST", headers: sign("callback-secret", otherRun), body: otherRun })).status).toBe(422);
  });

  it("records a failed run and ignores later callbacks", async () => {
    const { api, body } = await adminScan();
    const job = body.job;
    const failed = JSON.stringify({ kind: "demo.failed", job_id: job.id, status: "failure", github: { repository: "getnyx/benchmarks", run_id: 9, run_attempt: 1 }, summary: null });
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
      runs: [{ id: 55, html_url: "https://github.com/getnyx/benchmarks/actions/runs/55", status: "completed", conclusion: "success", display_title: `demo-scan ${job.id} juice-shop/juice-shop`, created_at: job.created_at }],
    });
    const status = (await (await api.request(`/api/scans/${job.id}`)).json()) as any;
    expect(status.job.status).toBe("running");
    expect(status.job.provider_run_url).toBe("https://github.com/getnyx/benchmarks/actions/runs/55");
  });

  it("ignores runs whose title names another job", async () => {
    const { body } = await adminScan();
    const api = client(proxy, {}, {
      runs: [{ id: 56, html_url: "https://github.com/getnyx/benchmarks/actions/runs/56", status: "completed", conclusion: "failure", display_title: "demo-scan 00000000-0000-4000-8000-000000000000 juice-shop/juice-shop", created_at: body.job.created_at }],
    });
    expect(((await (await api.request(`/api/scans/${body.job.id}`)).json()) as any).job.status).toBe("dispatched");
  });
});

describe("server-sent events", () => {
  it("replays recorded status changes, resumes after Last-Event-ID, and ends on a final state", async () => {
    const { api, body } = await adminScan();
    const job = body.job;
    await finish(api, job, 77);

    const text = await (await api.request(`/api/scans/${job.id}/events`)).text();
    const statusEvents = (t: string) => [...t.matchAll(/event: status\ndata: .*"status":"(\w+)"/g)].map((m) => m[1]);
    expect(statusEvents(text)).toEqual(["queued", "dispatched", "succeeded"]);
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

  it("in development, succeeds at once and is labelled as a fixture", async () => {
    const api = client(proxy, { LIVE_SCANS: "authorized-only", DEMO_PROVIDER: "fixture", ENVIRONMENT: "development", DEMO_URL: "http://localhost:4323" });
    const body = (await (await api.request("/api/scans", { method: "POST", headers: admin, body: scanBody() })).json()) as any;
    expect(body.job.status).toBe("succeeded");
    expect(body.job.provider).toBe("fixture");
    expect(body.job.open_url).toBe(`http://localhost:4323/s/${body.job.id}`);
    expect(api.calls.some((c) => c.url.includes("/dispatches"))).toBe(false);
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
