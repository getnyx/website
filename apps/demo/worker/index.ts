/**
 * demo.getnyx.io. Shows a scan in Nyx's own browser UI, with no Nyx running on
 * the site.
 *
 * - /, /new: the landing page (static), where a visitor names a public GitHub
 *   repository. The API has GitHub Actions scan it (getnyx/benchmarks
 *   demo-scan.yml): `nyx serve` runs a deep scan there, and everything its UI
 *   can ask about that scan is saved as a snapshot, which the API stores.
 * - /ledger-service: select the bundled sample and open the same Nyx viewer.
 * - /s/<job>: picks that scan (a cookie) and shows a page that waits until its
 *   snapshot is there, then opens it.
 * - Everything else, once a scan is picked, is Nyx's UI: the same files
 *   `nyx serve` embeds (public/nyx-ui/<version>/, copied by
 *   scripts/vendor-nyx-ui.mjs), and its /api requests answered from the
 *   snapshot. Lists of findings are filtered, sorted and paged here the way Nyx
 *   does it. The demo is read-only: anything but GET and HEAD is refused, and
 *   whatever the snapshot did not keep answers 404.
 *
 * This runs on Cloudflare's free plan: a Worker, static assets, and the API's
 * D1 database. Local development works the same way, against a local API that
 * dispatches real scans to GitHub Actions (see docs/DEVELOPMENT.md).
 */
import { JOB_ID_RE, scanJob, type ScanJob } from "@getnyx/schemas";
import { SAMPLE, sampleEntries, sampleMeta } from "./ledger-service";
import { SITES } from "@getnyx/config";
import cards from "@getnyx/ui/assets/share-cards.json";
import { demoTitle, demoDescription } from "../src/metadata";

export interface Env {
  ASSETS: Fetcher;
  /** The API worker (service binding), or API_URL when there is none. */
  API?: Fetcher;
  API_URL?: string;
}

type Readiness = { ready: boolean; error?: string; failed?: boolean };
type Meta = { nyx_version: string; scan_root: string; omitted: Record<string, number> };
type Answer = { status: number; type: string; body: Uint8Array };
type Finding = Record<string, unknown>;

const COOKIE = "nyx_demo_scan";
const OWNED = /^\/(?:new|s\/[^/]+|_astro\/.*|_demo\/.*|robots\.txt|sitemap(?:-index)?\.xml|llms\.txt|favicon\.ico|favicon-(?:16|48|96|192|512)\.png|site\.webmanifest|og\/default\.png|404)$/;
const READ_ONLY = new Set(["GET", "HEAD"]);

/** Versions of Nyx's UI in public/nyx-ui/. A scan opens in its own Nyx version's UI, or the newest one here. */
const UI_VERSIONS = ["0.9.0"];
const NEWEST_UI = UI_VERSIONS[UI_VERSIONS.length - 1]!;
/** The UI's files, as index.html names them (at the root, as `nyx serve` serves them). */
const UI_FILES = new Set(["/app.js", "/style.css", "/favicon.svg", "/favicon-32.png", "/favicon-64.png", "/favicon-180.png", "/logo.png"]);
/** The CSP `nyx serve` sends, plus no framing. */
const NYX_CSP =
  "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'; base-uri 'self'; form-action 'self'";

function apiFetch(env: Env, path: string): Promise<Response> {
  return env.API ? env.API.fetch(`https://api.internal${path}`) : fetch(`${(env.API_URL ?? "https://api.getnyx.io").replace(/\/$/, "")}${path}`);
}

async function fetchJob(env: Env, id: string): Promise<ScanJob | null> {
  if (!JOB_ID_RE.test(id)) return null;
  const res = await apiFetch(env, `/api/scans/${id}`);
  if (!res.ok) return null;
  const parsed = scanJob.safeParse(((await res.json()) as { job?: unknown }).job);
  return parsed.success ? parsed.data : null;
}

// Snapshots never change, so what this isolate has read stays good. Kept small.
const metas = new Map<string, Meta>();
const lists = new Map<string, Finding[]>();
function remember<V>(map: Map<string, V>, key: string, value: V, max: number): V {
  if (map.size >= max) map.delete(map.keys().next().value!);
  map.set(key, value);
  return value;
}

async function snapshotMeta(env: Env, job: string): Promise<Meta | null> {
  if (job === SAMPLE) return sampleMeta;
  const known = metas.get(job);
  if (known) return known;
  const res = await apiFetch(env, `/api/scans/${job}/snapshot`);
  if (!res.ok) return null;
  return remember(metas, job, (await res.json()) as Meta, 200);
}

/** The bytes of a response that may still be gzip (the API sends snapshot bodies as stored). */
async function bytesOf(res: Response): Promise<Uint8Array> {
  const raw = new Uint8Array(await res.arrayBuffer());
  if (raw[0] !== 0x1f || raw[1] !== 0x8b) return raw;
  const stream = new Response(raw).body!.pipeThrough(new DecompressionStream("gzip"));
  return new Uint8Array(await new Response(stream).arrayBuffer());
}

/** One of Nyx's answers from the snapshot, or null if it was not kept. */
async function entry(env: Env, job: string, key: string): Promise<Answer | null> {
  if (job === SAMPLE) {
    const data = sampleEntries.get(key);
    if (data === undefined) return null;
    return { status: 200, type: "application/json", body: new TextEncoder().encode(JSON.stringify(data)) };
  }
  const res = await apiFetch(env, `/api/scans/${job}/snapshot/entry?key=${encodeURIComponent(key)}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`snapshot entry answered HTTP ${res.status}`);
  return { status: Number(res.headers.get("x-nyx-status") ?? 200), type: res.headers.get("content-type") ?? "application/json", body: await bytesOf(res) };
}

async function entryJson<T>(env: Env, job: string, key: string): Promise<T | null> {
  const a = await entry(env, job, key);
  return a && a.status === 200 ? (JSON.parse(new TextDecoder().decode(a.body)) as T) : null;
}

/**
 * The key an answer was saved under: its path without /api, then its query
 * sorted by name and encoded as Python's urlencode does (scripts/demo_serve_scan.py
 * entry_key in getnyx/benchmarks).
 */
export function entryKey(path: string, params: [string, string][]): string {
  if (!params.length) return path;
  const enc = (s: string) => encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`).replace(/%20/g, "+");
  const sorted = [...params].sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
  return `${path}?${sorted.map(([k, v]) => `${enc(k)}=${enc(v)}`).join("&")}`;
}

// ── Findings lists, filtered, sorted and paged as Nyx does (src/server/routes/findings.rs and scans.rs) ──

const SEVERITY_ORDER: Record<string, number> = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const CONFIDENCE_ORDER: Record<string, number> = { LOW: 0, MEDIUM: 1, HIGH: 2 };
const str = (v: unknown) => (typeof v === "string" ? v : v == null ? "" : String(v));
const lower = (v: unknown) => str(v).toLowerCase();
const cmp = (a: string, b: string) => (a < b ? -1 : a > b ? 1 : 0);

function verificationLabel(f: Finding): string {
  const verdict = f.dynamic_verdict as { status?: unknown } | null | undefined;
  return verdict && typeof verdict.status === "string" ? verdict.status : "Unverified";
}

export function queryFindings(all: Finding[], q: URLSearchParams, scoped: boolean) {
  let views = all;
  const has = (k: string) => q.has(k) && q.get(k) !== null;
  if (has("severity")) views = views.filter((f) => str(f.severity).toUpperCase() === q.get("severity")!.toUpperCase());
  if (has("category")) views = views.filter((f) => lower(f.category) === q.get("category")!.toLowerCase());
  if (has("search")) {
    const needle = q.get("search")!.toLowerCase();
    views = views.filter((f) => lower(f.path).includes(needle) || lower(f.rule_id).includes(needle) || lower(f.message).includes(needle));
  }
  if (!scoped) {
    if (has("rule_id")) views = views.filter((f) => f.rule_id === q.get("rule_id"));
    if (has("path")) views = views.filter((f) => str(f.path).startsWith(q.get("path")!));
    if (has("language")) views = views.filter((f) => f.language != null && lower(f.language) === q.get("language")!.toLowerCase());
    if (has("confidence")) views = views.filter((f) => f.confidence != null && lower(f.confidence) === q.get("confidence")!.toLowerCase());
    if (has("status")) views = views.filter((f) => lower(f.status) === q.get("status")!.toLowerCase());
    if (has("verification")) views = views.filter((f) => verificationLabel(f).toLowerCase() === q.get("verification")!.toLowerCase());
    const by = q.get("sort_by");
    const sorters: Record<string, (a: Finding, b: Finding) => number> = {
      severity: (a, b) => (SEVERITY_ORDER[str(a.severity).toUpperCase()] ?? 3) - (SEVERITY_ORDER[str(b.severity).toUpperCase()] ?? 3),
      path: (a, b) => cmp(str(a.path), str(b.path)),
      file: (a, b) => cmp(str(a.path), str(b.path)),
      rule_id: (a, b) => cmp(str(a.rule_id), str(b.rule_id)),
      score: (a, b) => (Number(b.rank_score) || 0) - (Number(a.rank_score) || 0),
      confidence: (a, b) => (CONFIDENCE_ORDER[str(a.confidence).toUpperCase()] ?? 0) - (CONFIDENCE_ORDER[str(b.confidence).toUpperCase()] ?? 0),
      line: (a, b) => (Number(a.line) || 0) - (Number(b.line) || 0),
      language: (a, b) => cmp(str(a.language), str(b.language)),
      status: (a, b) => cmp(str(a.status), str(b.status)),
      category: (a, b) => cmp(str(a.category), str(b.category)),
    };
    if (by && sorters[by]) views = [...views].sort(sorters[by]);
    if (q.get("sort_dir") === "desc") views = [...views].reverse();
  }
  const int = (k: string, d: number) => {
    const n = Number.parseInt(q.get(k) ?? "", 10);
    return Number.isFinite(n) ? n : d;
  };
  const page = Math.max(1, int("page", 1));
  const perPage = Math.min(Math.max(int("per_page", 50), 1), scoped ? 200 : 10000);
  const start = (page - 1) * perPage;
  return { findings: views.slice(start, start + perPage), total: views.length, page, per_page: perPage };
}

async function findingsList(env: Env, job: string, key: string): Promise<Finding[] | null> {
  const id = `${job} ${key}`;
  const known = lists.get(id);
  if (known) return known;
  const body = await entryJson<{ findings?: Finding[] }>(env, job, key);
  return body ? remember(lists, id, body.findings ?? [], 8) : null;
}

// ── Answering the UI's /api requests ──

const nyxJson = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json", "cache-control": "no-store" } });
/** Errors in the shape Nyx's UI reads (frontend/src/api/client.ts). */
const nyxError = (status: number, code: string, error: string) => nyxJson({ error, code }, status);
const notKept = () => nyxError(404, "demo_not_captured", "The demo did not keep this part of the scan. Install Nyx to see everything.");

/** A file path as Nyx answers it: relative to the scan root. */
function relative(path: string, root: string): string {
  let p = path.startsWith(`${root}/`) ? path.slice(root.length + 1) : path;
  while (p.startsWith("./")) p = p.slice(2);
  return p;
}

async function answerApi(env: Env, req: Request, job: string, meta: Meta): Promise<Response> {
  const url = new URL(req.url);
  if (!READ_ONLY.has(req.method)) return nyxError(403, "demo_read_only", "This demo is read-only. Install Nyx to triage, rescan or change settings.");
  // Live updates: nothing changes here. 204 tells EventSource not to reconnect.
  if (url.pathname === "/api/events") return new Response(null, { status: 204 });

  const path = url.pathname.slice("/api/".length);
  const params = [...url.searchParams.entries()];
  const pass = (a: Answer) => new Response(a.body, { status: a.status, headers: { "content-type": a.type, "cache-control": "no-store" } });

  if (path === "findings") {
    const all = await findingsList(env, job, "findings:all");
    if (!all) return notKept();
    return nyxJson({ ...queryFindings(all, url.searchParams, false), scan_root: meta.scan_root });
  }
  const scanFindings = path.match(/^scans\/([^/]+)\/findings$/);
  if (scanFindings) {
    const all = await findingsList(env, job, `scans/${scanFindings[1]}/findings:all`);
    return all ? nyxJson(queryFindings(all, url.searchParams, true)) : notKept();
  }
  if (path === "files") {
    const wanted = url.searchParams.get("path");
    if (!wanted) return nyxError(400, "bad_request", "missing path");
    const rel = relative(wanted, meta.scan_root);
    const file = await entry(env, job, `files:${rel}`);
    if (!file) return nyxError(404, "demo_not_captured", `The demo did not keep ${rel}. Install Nyx to browse the whole repository.`);
    const start = url.searchParams.get("start_line");
    const end = url.searchParams.get("end_line");
    if (!start && !end) return pass(file);
    const body = JSON.parse(new TextDecoder().decode(file.body)) as { lines: { number: number }[]; total_lines: number };
    const from = Math.max(1, Number(start) || 1);
    const to = Math.min(body.total_lines, Number(end) || body.total_lines);
    return nyxJson({ ...body, lines: body.lines.filter((l) => l.number >= from && l.number <= to) });
  }
  const rule = path.match(/^rules\/([^/]+)$/);
  if (rule) {
    const details = await entryJson<Record<string, unknown>>(env, job, "rules:details");
    const detail = details?.[decodeURIComponent(rule[1]!)];
    return detail ? nyxJson(detail) : nyxError(404, "not_found", "rule not found");
  }

  const exact = await entry(env, job, entryKey(path, params));
  if (exact) return pass(exact);
  // A query that only narrows or pages a list gets the whole list, as kept.
  // A query that names a file or another scan has no stand-in.
  if (params.length && !params.some(([k]) => ["path", "file", "function", "left", "right", "summary_id"].includes(k))) {
    const bare = await entry(env, job, path);
    if (bare) {
      const level = url.searchParams.get("level");
      if (level && /^scans\/[^/]+\/logs$/.test(path) && bare.status === 200) {
        const logs = JSON.parse(new TextDecoder().decode(bare.body)) as { level?: unknown }[];
        return nyxJson(logs.filter((l) => lower(l.level) === level.toLowerCase()));
      }
      return pass(bare);
    }
  }
  return notKept();
}

/** Nyx's UI for this scan: its files, and index.html for every page it routes itself. */
async function answerUi(env: Env, req: Request, jobId: string, meta: Meta): Promise<Response> {
  const url = new URL(req.url);
  const version = UI_VERSIONS.includes(meta.nyx_version) ? meta.nyx_version : NEWEST_UI;
  const file = UI_FILES.has(url.pathname) ? url.pathname : /\.[a-z0-9]+$/i.test(url.pathname) ? null : "/index.html";
  if (!file) return new Response("Not found", { status: 404 });
  // index.html is rewritten per scan, so it is never answered from the browser's cache.
  const headers = file === "/index.html" ? undefined : req.headers;
  const asset = await env.ASSETS.fetch(new Request(new URL(`/nyx-ui/${version}${file}`, url), { method: "GET", headers }));
  const res = new Response(req.method === "HEAD" ? null : asset.body, asset);
  res.headers.set("content-security-policy", NYX_CSP);
  res.headers.set("x-content-type-options", "nosniff");
  res.headers.set("referrer-policy", "same-origin");
  if (file !== "/index.html") return res;
  return demoBar(res, jobId === SAMPLE ? SAMPLE : await fetchJob(env, jobId), meta, version);
}

// Share the public demo card even when a client follows the sample redirect
// with cookies. Never interpolate a user's project, results or URL here.
function samplePreview(escape: (value: string) => string) {
  const image = SITES.demo + cards.demo.path;
  const fields = { title: demoTitle, description: demoDescription, image, "image:alt": cards.demo.alt };
  return [
    '<meta property="og:type" content="website"><meta property="og:site_name" content="Nyx demo">',
    `<meta property="og:url" content="${SITES.demo}/">`,
    '<meta property="og:image:width" content="1200"><meta property="og:image:height" content="630">',
    '<meta name="twitter:card" content="summary_large_image">',
    ...Object.entries(fields).map(([key, value]) =>
      `<meta property="og:${key}" content="${escape(value)}"><meta name="twitter:${key}" content="${escape(value)}">`),
  ].join("");
}

/** A small strip on Nyx's own pages saying what this is and how to get out. */
function demoBar(res: Response, job: ScanJob | typeof SAMPLE | null, meta: Meta, ui: string): Response {
  const esc = (s: string) => s.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
  const kept = Object.keys(meta.omitted ?? {}).length ? " Some files and details were left out to keep the demo small." : "";
  const older = ui !== meta.nyx_version ? ` Shown in Nyx ${esc(ui)}'s UI.` : "";
  const what = job === SAMPLE ? "ledger-service · Read-only sample" : job
    ? `${esc(job.repository)} at <code>${job.commit.slice(0, 7)}</code>, deep scan by Nyx ${esc(meta.nyx_version)}. Read-only.${older}${kept}`
    : "Read-only demo.";
  const exit = job === SAMPLE ? '<a href="/_demo/leave">Exit sample</a>'
    : '<a href="/new"><span class="nyx-demo-long">Scan another repository</span><span class="nyx-demo-short">New scan</span></a>';
  const html = `<div id="nyx-demo-bar" role="note"><span>${what}</span>${exit}</div>`;
  const css = `<style>#nyx-demo-bar{position:fixed;left:50%;bottom:12px;transform:translateX(-50%);z-index:2147483000;display:flex;gap:14px;align-items:center;width:max-content;max-width:min(760px,calc(100vw - 24px));padding:7px 8px 7px 14px;border:1px solid #e5e1d7;border-radius:8px;background:#fff;color:#3c3830;font:13px/1.4 ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;box-shadow:0 2px 10px rgba(13,12,10,.08)}#nyx-demo-bar>span{min-width:0}#nyx-demo-bar code{font:12px ui-monospace,SFMono-Regular,Menlo,monospace}#nyx-demo-bar a{flex:none;padding:3px 10px;border-radius:4px;background:#0b3d2a;color:#fff;text-decoration:none;white-space:nowrap}.nyx-demo-short{display:none}body{padding-bottom:64px}@media (prefers-color-scheme:dark){#nyx-demo-bar{background:#201d18;border-color:#3b352a;color:#d4cec3}#nyx-demo-bar a{background:#98b8a3;color:#0d0c0a}}@media (width<=720px){#nyx-demo-bar{left:0;right:0;bottom:0;transform:none;width:auto;max-width:none;gap:10px;padding:8px 12px calc(8px + env(safe-area-inset-bottom));border-width:1px 0 0;border-radius:0;box-shadow:none}#nyx-demo-bar>span{flex:1;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.nyx-demo-long{display:none}.nyx-demo-short{display:inline}body{padding-bottom:calc(52px + env(safe-area-inset-bottom))}.palette-trigger{display:none!important}.overview-runs{min-width:0;overflow-x:auto}}</style>`;
  const sample = job === SAMPLE
    ? samplePreview(esc) + '<link rel="stylesheet" href="/_demo/sample.css"><script defer src="/_demo/sample.js"></script>'
    : "";
  const out = new HTMLRewriter()
    .on("head", { element: (e) => void e.append(css + sample, { html: true }) })
    .on("body", { element: (e) => void e.append(html, { html: true }) })
    .transform(res);
  const headers = new Headers(out.headers);
  // Only the anonymous landing page should participate in search.
  headers.set("x-robots-tag", "noindex");
  headers.set("cache-control", "no-store");
  return new Response(out.body, { status: out.status, headers });
}

// ── The demo's own pages ──

function cookieJob(req: Request): string | null {
  const value = (req.headers.get("cookie") ?? "").match(new RegExp(`(?:^|;\\s*)${COOKIE}=([^;]+)`))?.[1];
  return value && (value === SAMPLE || JOB_ID_RE.test(value)) ? value : null;
}

function setCookie(req: Request, value: string, maxAge: number): string {
  const secure = new URL(req.url).protocol === "https:" ? "; Secure" : "";
  return `${COOKIE}=${value}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${maxAge}${secure}`;
}

/** Headers for the demo's own pages. */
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

/** Can this scan be opened? Only when its snapshot is stored. */
async function ready(env: Env, job: ScanJob): Promise<Readiness> {
  if (await snapshotMeta(env, job.id)) return { ready: true };
  if (job.provider === "fixture") {
    return {
      ready: false,
      failed: true,
      error: "This is a development fixture: no scan ran, so there is nothing to show. Put a GitHub token in apps/api/.dev.vars to scan through GitHub Actions.",
    };
  }
  return { ready: false, failed: true, error: "This scan's results are no longer kept. Scan the repository again." };
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    const path = url.pathname;

    // This snapshot ships with the viewer. No job, polling or interstitial.
    if (/^\/ledger-service(?:\/|\.html)?$/.test(path)) {
      if (!READ_ONLY.has(req.method)) return new Response(null, { status: 405, headers: { allow: "GET, HEAD" } });
      return new Response(null, { status: 303, headers: {
        location: "/", "set-cookie": setCookie(req, SAMPLE, 6 * 3600), "cache-control": "no-store",
      } });
    }

    const pick = path.match(/^\/s\/([^/]+)$/);
    if (pick) {
      const id = pick[1]!;
      if (!JOB_ID_RE.test(id)) {
        const page = await asset(env, req, "/404");
        return secure(new Response(page.body, { status: 404, headers: page.headers }), env);
      }
      const res = secure(await asset(env, req, "/starting"), env);
      res.headers.set("x-robots-tag", "noindex");
      res.headers.append("set-cookie", setCookie(req, id, 6 * 3600));
      res.headers.set("cache-control", "no-store");
      return res;
    }

    if (path === "/_demo/ready") {
      const id = cookieJob(req);
      if (!id) return json({ ready: false, error: "No scan picked." }, 400);
      if (id === SAMPLE) return json({ ready: true });
      const job = await fetchJob(env, id);
      if (!job) return json({ ready: false, error: "That scan does not exist." }, 404);
      const about = { repository: job.repository, commit: job.commit, summary: job.summary, status: job.status };
      if (job.status !== "succeeded") return json({ ready: false, job: about, error: job.error ?? "That scan has not finished." }, 409);
      try {
        const r = await ready(env, job);
        // 424: waiting will not help, so the page stops and offers another scan.
        return json({ ...r, job: about }, r.failed ? 424 : 200);
      } catch (e) {
        console.error("readiness check failed", id, e instanceof Error ? e.message : "unknown");
        return json({ ready: false, job: about, error: "The scan's results did not load. Try again in a minute." }, 503);
      }
    }

    if (path === "/_demo/leave") {
      return new Response(null, { status: 303, headers: { location: "/new", "set-cookie": setCookie(req, "", 0), "cache-control": "no-store" } });
    }

    const job = cookieJob(req);
    if (path === "/new" || OWNED.test(path) || !job) {
      const page = secure(await env.ASSETS.fetch(path === "/new" ? new Request(new URL("/", url), req) : req), env);
      if (path.startsWith("/nyx-ui/")) page.headers.set("x-robots-tag", "noindex");
      if (path === "/llms.txt") page.headers.set("content-type", "text/plain; charset=utf-8");
      return page;
    }

    try {
      const meta = await snapshotMeta(env, job);
      if (!meta) return Response.redirect(new URL(`/s/${job}`, url).toString(), 302);
      if (path === "/api" || path.startsWith("/api/")) {
        const response = await answerApi(env, req, job, meta);
        response.headers.set("x-robots-tag", "noindex");
        return response;
      }
      return await answerUi(env, req, job, meta);
    } catch (e) {
      console.error("demo request failed", job, e instanceof Error ? e.message : "unknown");
      return path.startsWith("/api/") ? nyxError(502, "demo_unavailable", "The demo could not load this. Try again in a minute.") : new Response("The demo could not load this scan. Try again in a minute.", { status: 502 });
    }
  },
} satisfies ExportedHandler<Env>;
