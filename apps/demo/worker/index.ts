/**
 * demo.getnyx.io. Shows a scan in Nyx's own browser UI: the real `nyx serve`,
 * not a copy of it.
 *
 * - /, /new: the landing page (static), where a visitor names a public GitHub
 *   repository. The API scans it in GitHub Actions (getnyx/benchmarks
 *   demo-scan.yml), which uploads Nyx's packed state.
 * - /s/<job>: picks that scan (a cookie) and shows a page that waits until its
 *   Nyx is running, then opens it.
 * - Everything else, once a scan is picked, goes to that scan's Nyx: one
 *   Cloudflare Container per scan, which downloads the same commit and the
 *   packed state and runs `nyx serve` behind nginx. The demo is read-only:
 *   only GET and HEAD reach Nyx.
 *
 * In local development there are no containers: NYX_SERVE_ORIGIN points at a
 * `nyx serve` running on the developer's machine. With DEV_SCANNER_URL set
 * (apps/demo/scripts/dev-scanner.mjs, `pnpm dev:scanner`) that `nyx serve` is
 * restarted on the picked repository and commit and runs a deep scan of it;
 * without it, the page says it shows whatever that `nyx serve` scanned.
 */
import { Container, ContainerProxy } from "@cloudflare/containers";
import { checkoutName, JOB_ID_RE, scanJob, type ScanJob } from "@getnyx/schemas";

export { ContainerProxy };

export interface Env {
  ASSETS: Fetcher;
  /** The API worker (service binding), or API_URL when there is none. */
  API?: Fetcher;
  API_URL?: string;
  ARTIFACTS?: R2Bucket;
  NYX_SERVE?: DurableObjectNamespace<NyxServe>;
  /** Development only: the `nyx serve` to show instead of a container. */
  NYX_SERVE_ORIGIN?: string;
  /** Development only: scripts/dev-scanner.mjs, which points that `nyx serve` at the picked scan. */
  DEV_SCANNER_URL?: string;
}

type Readiness = { ready: boolean; error?: string; step?: string; failed?: boolean };

const COOKIE = "nyx_demo_scan";
const OWNED = /^\/(?:new|s\/[^/]+|_astro\/.*|_demo\/.*|robots\.txt|404)$/;
const READ_ONLY = new Set(["GET", "HEAD"]);

/** One container per scan. It learns which scan it serves from demo.nyx.internal, answered below. */
export class NyxServe extends Container<Env> {
  defaultPort = 8080;
  sleepAfter = "10m";
  enableInternet = false;
  pingEndpoint = "localhost/api/health";

  /** Bind this container to a scan. A container never changes scans. */
  async assign(job: string): Promise<void> {
    const current = await this.ctx.storage.get<string>("job");
    if (current && current !== job) throw new Error("container already serves another scan");
    if (!current) await this.ctx.storage.put("job", job);
  }

  async job(): Promise<string | undefined> {
    return this.ctx.storage.get<string>("job");
  }
}

NyxServe.outboundByHost = {
  "demo.nyx.internal": async (req: Request, env: Env, ctx: { containerId: string }) => {
    if (!env.NYX_SERVE || !env.ARTIFACTS) return new Response("not configured", { status: 503 });
    const id = await env.NYX_SERVE.get(env.NYX_SERVE.idFromString(ctx.containerId)).job();
    if (!id) return new Response("no scan assigned", { status: 409 });
    const job = await fetchJob(env, id);
    if (!job || job.status !== "succeeded") return new Response("scan not ready", { status: 409 });
    const path = new URL(req.url).pathname;
    if (path === "/job") {
      // One line, read by the container's entrypoint with `read`.
      return new Response(`${job.id} ${checkoutName(job.repository)} ${job.commit}\n`);
    }
    if (path === "/source") {
      const res = await fetch(`https://codeload.github.com/${job.repository}/tar.gz/${job.commit}`, { headers: { "user-agent": "getnyx-demo" } });
      return res.ok ? new Response(res.body, { headers: { "content-type": "application/gzip" } }) : new Response("source unavailable", { status: 502 });
    }
    if (path === "/bundle") {
      const obj = await env.ARTIFACTS.get(`bundles/${job.id}.tar.gz`);
      return obj ? new Response(obj.body, { headers: { "content-type": "application/gzip" } }) : new Response("bundle missing", { status: 404 });
    }
    return new Response("not found", { status: 404 });
  },
};

async function fetchJob(env: Env, id: string): Promise<ScanJob | null> {
  if (!JOB_ID_RE.test(id)) return null;
  const path = `/api/scans/${id}`;
  const res = env.API ? await env.API.fetch(`https://api.internal${path}`) : await fetch(`${(env.API_URL ?? "https://api.getnyx.io").replace(/\/$/, "")}${path}`);
  if (!res.ok) return null;
  const parsed = scanJob.safeParse(((await res.json()) as { job?: unknown }).job);
  return parsed.success ? parsed.data : null;
}

function cookieJob(req: Request): string | null {
  const m = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([0-9a-f-]{36})`));
  return m && JOB_ID_RE.test(m[1]!) ? m[1]! : null;
}

function setCookie(req: Request, value: string, maxAge: number): string {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

/** Headers for the demo's own pages (Nyx's pages keep the headers nyx serve sends). */
function secure(res: Response, env: Env): Response {
  const api = new URL(env.API_URL ?? "https://api.getnyx.io").origin;
  const out = new Response(res.body, res);
  out.headers.set("x-content-type-options", "nosniff");
  out.headers.set("referrer-policy", "strict-origin-when-cross-origin");
  out.headers.set("x-frame-options", "DENY");
  out.headers.set(
    "content-security-policy",
    `default-src 'self'; script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com; frame-src https://challenges.cloudflare.com; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self' ${api}; frame-ancestors 'none'; base-uri 'self'; form-action 'self'`,
  );
  return out;
}

const json = (body: unknown, status = 200) => Response.json(body, { status, headers: { "cache-control": "no-store" } });

function asset(env: Env, req: Request, path: string): Promise<Response> {
  const url = new URL(req.url);
  url.pathname = path;
  url.search = "";
  return env.ASSETS.fetch(new Request(url, { method: "GET", headers: req.headers }));
}

/** Development: have the dev scanner serve and deep-scan this job's repository and commit. */
async function devScanner(env: Env, job: ScanJob): Promise<Readiness> {
  try {
    const r = await fetch(new URL("/prepare", env.DEV_SCANNER_URL), {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ repository: job.repository, commit: job.commit }),
    });
    if (!r.ok) return { ready: false, failed: true, error: `the dev scanner answered HTTP ${r.status}` };
    return (await r.json()) as Readiness;
  } catch {
    return { ready: false, failed: true, error: `nothing is listening at ${env.DEV_SCANNER_URL}; start it with pnpm dev:scanner` };
  }
}

/** Is this scan's Nyx up? Starts its container if needed. */
async function ready(env: Env, job: ScanJob): Promise<Readiness> {
  if (env.NYX_SERVE_ORIGIN) {
    if (env.DEV_SCANNER_URL) return devScanner(env, job);
    try {
      const r = await fetch(new URL("/api/health", env.NYX_SERVE_ORIGIN));
      return r.ok ? { ready: true } : { ready: false, error: `the local nyx serve answered HTTP ${r.status}` };
    } catch {
      return { ready: false, error: `nothing is listening at ${env.NYX_SERVE_ORIGIN}; start nyx serve there` };
    }
  }
  if (!env.NYX_SERVE) return { ready: false, error: "this deployment has no containers configured" };
  const stub = env.NYX_SERVE.getByName(job.id);
  await stub.assign(job.id);
  await stub.startAndWaitForPorts(8080);
  return { ready: true };
}

/** Forward a read-only request to the scan's Nyx, without the demo's cookie or the visitor's Origin. */
async function proxy(env: Env, req: Request, job: string): Promise<Response> {
  const url = new URL(req.url);
  if (!READ_ONLY.has(req.method)) {
    return Response.json(
      { error: { code: "demo_read_only", message: "This demo is read-only. Install Nyx to triage, rescan or change settings." } },
      { status: 403 },
    );
  }
  const headers = new Headers(req.headers);
  for (const h of ["cookie", "origin", "referer", "host"]) headers.delete(h);
  let res: Response;
  if (env.NYX_SERVE_ORIGIN) {
    const target = new URL(url.pathname + url.search, env.NYX_SERVE_ORIGIN);
    try {
      res = await fetch(target, { method: req.method, headers, redirect: "manual" });
    } catch {
      return new Response("The local nyx serve is not answering.", { status: 502 });
    }
  } else if (env.NYX_SERVE) {
    const stub = env.NYX_SERVE.getByName(job);
    if ((await stub.job()) !== job) return Response.redirect(new URL(`/s/${job}`, url).toString(), 302);
    res = await stub.fetch(new Request(url, { method: req.method, headers }));
  } else {
    return new Response("No Nyx to show.", { status: 503 });
  }
  if (!(res.headers.get("content-type") ?? "").includes("text/html")) return res;
  const local = !env.NYX_SERVE_ORIGIN ? null : env.DEV_SCANNER_URL ? "scanned" : "any";
  return demoBar(res, await fetchJob(env, job), local);
}

/** A small strip on Nyx's own pages saying what this is and how to get out. */
function demoBar(res: Response, job: ScanJob | null, local: "scanned" | "any" | null): Response {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const what = local === "any"
    ? "Local development: this is whatever the nyx serve on port 9750 scanned, not this scan. Run pnpm dev:scanner to scan the repository you picked."
    : local === "scanned" && job
      ? `Local development: a deep scan of ${esc(job.repository)} at <code>${job.commit.slice(0, 7)}</code> on your machine. Read-only here.`
    : job
      ? `${esc(job.repository)} at <code>${job.commit.slice(0, 7)}</code>, scanned by Nyx ${esc(job.scanner_version)}. Read-only.`
      : "Read-only demo.";
  const html = `<div id="nyx-demo-bar" role="note"><span>${what}</span><a href="/new">Scan another repository</a></div>`;
  const css = `<style>#nyx-demo-bar{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:14px;align-items:center;max-width:calc(100vw - 24px);padding:7px 8px 7px 14px;border:1px solid #e5e1d7;border-radius:8px;background:#fff;color:#3c3830;font:13px/1.4 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 2px 10px rgba(13,12,10,.08)}#nyx-demo-bar code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace}#nyx-demo-bar a{flex:none;padding:3px 10px;border-radius:4px;background:#0b3d2a;color:#fff;text-decoration:none}@media (prefers-color-scheme:dark){#nyx-demo-bar{background:#201d18;border-color:#3b352a;color:#d4cec3}#nyx-demo-bar a{background:#98b8a3;color:#0d0c0a}}</style>`;
  const out = new HTMLRewriter()
    .on("head", { element: (e) => void e.append(css, { html: true }) })
    .on("body", { element: (e) => void e.append(html, { html: true }) })
    .transform(res);
  const headers = new Headers(out.headers);
  headers.set("cache-control", "no-store");
  return new Response(out.body, { status: out.status, headers });
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    const pick = path.match(/^\/s\/([^/]+)$/);
    if (pick) {
      const id = pick[1]!;
      if (!JOB_ID_RE.test(id)) {
        const page = await asset(env, req, "/404");
        return secure(new Response(page.body, { status: 404, headers: page.headers }), env);
      }
      const res = secure(await asset(env, req, "/starting"), env);
      res.headers.append("set-cookie", setCookie(req, id, 6 * 3600));
      res.headers.set("cache-control", "no-store");
      return res;
    }

    if (path === "/_demo/ready") {
      const id = cookieJob(req);
      if (!id) return json({ ready: false, error: "No scan picked." }, 400);
      const job = await fetchJob(env, id);
      if (!job) return json({ ready: false, error: "That scan does not exist." }, 404);
      const about = { repository: job.repository, commit: job.commit, summary: job.summary, status: job.status };
      if (job.status !== "succeeded" || !job.open_url) return json({ ready: false, job: about, error: job.error ?? "That scan has not finished." }, 409);
      try {
        const r = await ready(env, job);
        // 424: the dev scanner gave up on this scan, so the page stops waiting and offers "Try again".
        return json({ ...r, job: about, local: !!env.NYX_SERVE_ORIGIN }, r.failed ? 424 : 200);
      } catch (e) {
        console.error("container start failed", id, e instanceof Error ? e.message : "unknown");
        return json({ ready: false, job: about, error: "Nyx did not start. Try again in a minute." }, 503);
      }
    }

    if (path === "/_demo/leave") {
      return new Response(null, { status: 303, headers: { location: "/new", "set-cookie": setCookie(req, "", 0) } });
    }

    const job = cookieJob(req);
    if (path === "/new" || OWNED.test(path) || !job) {
      return secure(await env.ASSETS.fetch(path === "/new" ? new Request(new URL("/", url), req) : req), env);
    }
    return proxy(env, req, job);
  },
} satisfies ExportedHandler<Env>;
