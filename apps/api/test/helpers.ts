/**
 * Test harness: real local D1 and R2 from Miniflare (wrangler getPlatformProxy,
 * nothing persisted), the real app, and a stub fetch so no request ever leaves
 * the machine. GitHub and Turnstile responses are scripted per test.
 */
import { readFileSync } from "node:fs";
import { createHmac, randomUUID } from "node:crypto";
import { getPlatformProxy } from "wrangler";
import { createApp } from "../src/app";
import type { Env } from "../src/env";

export type Proxy = Awaited<ReturnType<typeof getPlatformProxy<Env>>>;

export async function startProxy(): Promise<Proxy> {
  const proxy = await getPlatformProxy<Env>({ configPath: new URL("../wrangler.jsonc", import.meta.url).pathname, environment: "dev", persist: false });
  const sql = readFileSync(new URL("../migrations/0001_init.sql", import.meta.url), "utf8")
    .split("\n")
    .filter((l) => !l.trim().startsWith("--"))
    .join("\n");
  for (const stmt of sql.split(/;\s*\n/).map((s) => s.trim()).filter(Boolean)) {
    await proxy.env.DB.prepare(stmt).run();
  }
  return proxy;
}

const TABLES = ["job_events", "jobs", "idempotency", "deliveries", "rate_limits", "contact_requests", "benchmark_publications"];

export async function reset(proxy: Proxy) {
  for (const t of TABLES) await proxy.env.DB.prepare(`DELETE FROM ${t}`).run();
  const listed = await proxy.env.ARTIFACTS.list();
  for (const o of listed.objects) await proxy.env.ARTIFACTS.delete(o.key);
}

export type Call = { url: string; method: string; body: string };

/** A fetch that answers GitHub and Turnstile from a script and records every call. */
type Scripted = number | { status: number; body?: unknown } | "network-error";
export function stubFetch(script: { turnstile?: boolean; dispatchStatus?: number; dispatch?: Scripted[]; runs?: unknown[]; run?: unknown } = {}) {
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

export function scanBody(target = "juice-shop", preset = "default", token = "tok") {
  return JSON.stringify({ target, preset, turnstile_token: token });
}

export function preloaded(target: string): Record<string, any> {
  return JSON.parse(readFileSync(new URL(`../../../data/demo/${target}.json`, import.meta.url), "utf8"));
}
