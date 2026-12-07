/**
 * Test harness: real local D1 and R2 from Miniflare (wrangler getPlatformProxy,
 * nothing persisted), the real app, and a stub fetch so no request ever leaves
 * the machine. GitHub and Turnstile responses are scripted per test.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { getPlatformProxy } from "wrangler";
import { createApp } from "../src/app";
import type { Env } from "../src/env";

export type Proxy = Awaited<ReturnType<typeof getPlatformProxy<Env>>>;

export async function startProxy(): Promise<Proxy> {
  const proxy = await getPlatformProxy<Env>({ configPath: new URL("../wrangler.jsonc", import.meta.url).pathname, environment: "dev", persist: false });
  const dir = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(dir).filter((f) => f.endsWith(".sql")).sort()) {
    const sql = readFileSync(new URL(file, dir), "utf8")
      .split("\n")
      .filter((l) => !l.trim().startsWith("--"))
      .join("\n");
    for (const stmt of sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) {
      await proxy.env.DB.prepare(stmt).run();
    }
  }
  return proxy;
}

const TABLES = ["job_events", "jobs", "idempotency", "deliveries", "rate_limits", "benchmark_publications"];

export async function reset(proxy: Proxy) {
  for (const t of TABLES) await proxy.env.DB.prepare(`DELETE FROM ${t}`).run();
  const listed = await proxy.env.ARTIFACTS.list();
  for (const o of listed.objects) await proxy.env.ARTIFACTS.delete(o.key);
}

export type Call = { url: string; method: string; body: string };

/** The commit the stub reports for a repository and ref: stable, so caching can be tested. */
export function commitFor(repository: string, ref = "main") {
  return createHash("sha1").update(`${repository.toLowerCase()}@${ref}`).digest("hex");
}

/** What the stub's GitHub says about a repository; anything not listed is a small public repo. */
export type RepoScript = { status?: number; private?: boolean; size_kb?: number; default_branch?: string; full_name?: string; refs?: Record<string, number> };

/** A fetch that answers GitHub and Turnstile from a script and records every call. */
type Scripted = number | { status: number; body?: unknown } | "network-error";
export function stubFetch(script: { turnstile?: boolean; dispatchStatus?: number; dispatch?: Scripted[]; runs?: unknown[]; run?: unknown; repos?: Record<string, RepoScript> } = {}) {
  const dispatches = [...(script.dispatch ?? [])];
  const calls: Call[] = [];
  const fn = (async (input: RequestInfo | URL, init?: RequestInit) => {
    const url = String(input instanceof Request ? input.url : input);
    const method = init?.method ?? "GET";
    const body = typeof init?.body === "string" ? init.body : "";
    calls.push({ url, method, body });
    if (url.startsWith("https://challenges.cloudflare.com/")) return Response.json({ success: script.turnstile ?? false });
    if (url.includes("/dispatches")) {
      const next = dispatches.shift() ?? script.dispatchStatus ?? 204;
      if (next === "network-error") throw new TypeError("fetch failed");
      if (typeof next === "number") return new Response(null, { status: next });
      return next.body === undefined ? new Response(null, { status: next.status }) : Response.json(next.body, { status: next.status });
    }
    const repoApi = url.match(/^https:\/\/api\.github\.com\/repos\/([^/]+)\/([^/]+)(?:\/commits\/([^/?]+))?$/);
    if (repoApi && repoApi[2] !== "benchmarks") {
      const name = `${decodeURIComponent(repoApi[1]!)}/${decodeURIComponent(repoApi[2]!)}`;
      const r = script.repos?.[name] ?? {};
      if (r.status) return new Response("{}", { status: r.status });
      if (!repoApi[3]) {
        return Response.json({ full_name: r.full_name ?? name, private: r.private ?? false, visibility: r.private ? "private" : "public", default_branch: r.default_branch ?? "main", size: r.size_kb ?? 2048, disabled: false });
      }
      const ref = decodeURIComponent(repoApi[3]);
      const refStatus = r.refs?.[ref];
      if (refStatus) return new Response("", { status: refStatus });
      return new Response(/^[0-9a-f]{40}$/.test(ref) ? ref : commitFor(r.full_name ?? name, ref));
    }
    if (/\/actions\/runs\/\d+$/.test(url) && script.run) return Response.json(script.run);
    if (url.includes("/actions/workflows/") && url.includes("/runs?")) return Response.json({ workflow_runs: script.runs ?? [] });
    return new Response("unexpected request in test", { status: 599 });
  }) as typeof fetch;
  return { fn, calls };
}

export const BASE_ENV: Partial<Env> = {
  ENVIRONMENT: "preview",
  LIVE_SCANS: "disabled",
  DEMO_PROVIDER: "github-actions",
  GITHUB_OWNER: "getnyx",
  GITHUB_REPO: "benchmarks",
  GITHUB_WORKFLOW: "demo-scan.yml",
  GITHUB_REF: "main",
  GITHUB_TOKEN: "test-token",
  CALLBACK_SECRET: "callback-secret",
  INGEST_SECRET: "ingest-secret",
  TURNSTILE_SECRET: "turnstile-secret",
  TURNSTILE_SITE_KEY: "turnstile-site-key",
  ADMIN_TOKEN: "admin-token",
  IP_HASH_KEY: "ip-key",
  ALLOWED_ORIGINS: "https://getnyx.io,https://demo.getnyx.io",
};

export function client(proxy: Proxy, vars: Partial<Env> = {}, script: Parameters<typeof stubFetch>[0] = {}) {
  const stub = stubFetch(script);
  const app = createApp(stub.fn);
  const env = { ...proxy.env, ...BASE_ENV, ...vars } as Env;
  const request = (path: string, init: RequestInit & { ip?: string } = {}) => {
    const headers = new Headers(init.headers);
    headers.set("cf-connecting-ip", init.ip ?? "203.0.113.7");
    return app.fetch(new Request(`https://api.getnyx.io${path}`, { ...init, headers }), env);
  };
  return { request, env, calls: stub.calls };
}

export function sign(secret: string, body: string, ts = Math.floor(Date.now() / 1000)) {
  const sig = createHmac("sha256", secret).update(`${ts}.${body}`).digest("hex");
  return { "x-nyx-timestamp": String(ts), "x-nyx-signature": `sha256=${sig}`, "x-nyx-delivery": randomUUID(), "content-type": "application/json" };
}

export function scanBody(repository = "juice-shop/juice-shop", token = "tok", ref?: string) {
  return JSON.stringify({ repository, ...(ref ? { ref } : {}), turnstile_token: token });
}

/** A minimal gzip-looking body, enough for the bundle endpoint's magic-byte check. */
export const BUNDLE = new Uint8Array([0x1f, 0x8b, 0x08, 0x00, 1, 2, 3, 4]);

export function signBytes(secret: string, body: Uint8Array, ts = Math.floor(Date.now() / 1000)) {
  const sig = createHmac("sha256", secret).update(`${ts}.`).update(body).digest("hex");
  return { "x-nyx-timestamp": String(ts), "x-nyx-signature": `sha256=${sig}`, "x-nyx-delivery": randomUUID(), "content-type": "application/gzip" };
}
