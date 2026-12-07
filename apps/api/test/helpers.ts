/**
 * Test harness: real local D1 and R2 from Miniflare (wrangler getPlatformProxy,
 * nothing persisted), the real app, and a stub fetch so no request ever leaves
 * the machine. GitHub and Turnstile responses are scripted per test.
 */
import { readdirSync, readFileSync } from "node:fs";
import { createHash, createHmac, randomUUID } from "node:crypto";
import { crc32, gzipSync } from "node:zlib";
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

const TABLES = ["job_events", "jobs", "idempotency", "deliveries", "rate_limits", "benchmark_publications", "demo_snapshots", "demo_snapshot_parts"];

export async function reset(proxy: Proxy) {
  for (const t of TABLES) await proxy.env.DB.prepare(`DELETE FROM ${t}`).run();
  const listed = await proxy.env.ARTIFACTS!.list();
  for (const o of listed.objects) await proxy.env.ARTIFACTS!.delete(o.key);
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
export type ArtifactScript = { name: string; zip: Uint8Array; expired?: boolean };
export function stubFetch(script: { turnstile?: boolean; dispatchStatus?: number; dispatch?: Scripted[]; runs?: unknown[]; run?: unknown; repos?: Record<string, RepoScript>; artifacts?: ArtifactScript[] } = {}) {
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
    if (/\/actions\/runs\/\d+\/artifacts\?/.test(url) && script.artifacts) {
      return Response.json({ artifacts: script.artifacts.map((a, i) => ({ id: 900 + i, name: a.name, size_in_bytes: a.zip.length, expired: a.expired ?? false })) });
    }
    const zipUrl = url.match(/\/actions\/artifacts\/(\d+)\/zip$/);
    if (zipUrl && script.artifacts) return new Response(null, { status: 302, headers: { location: `https://blob.example/artifact/${zipUrl[1]}` } });
    const blob = url.match(/^https:\/\/blob\.example\/artifact\/(\d+)$/);
    if (blob && script.artifacts?.[Number(blob[1]) - 900]) return new Response(script.artifacts[Number(blob[1]) - 900]!.zip);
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

/** A snapshot.bin as getnyx/benchmarks scripts/demo_serve_scan.py writes it. */
export function makeSnapshot(summary: unknown, entries: Record<string, { status?: number; type?: string; body: string }>, nyx_version = "0.9.0") {
  const blobs: Buffer[] = [];
  const index: Record<string, [number, string, number, number]> = {};
  let size = 0;
  for (const [key, e] of Object.entries(entries)) {
    const gz = gzipSync(Buffer.from(e.body));
    index[key] = [e.status ?? 200, e.type ?? "application/json", size, gz.length];
    blobs.push(gz);
    size += gz.length;
  }
  const header = Buffer.from(JSON.stringify({ schema: 1, nyx_version, scan_root: "/tmp/nyxdemo/src/juice-shop", summary, entries: index, omitted: {} }));
  const len = Buffer.alloc(4);
  len.writeUInt32BE(header.length);
  return new Uint8Array(Buffer.concat([Buffer.from("NYXSNAP1"), len, header, ...blobs]));
}

/** A zip with stored (uncompressed) files, as upload-artifact writes with compression-level 0. */
export function makeZip(files: Record<string, Uint8Array>) {
  const locals: Buffer[] = [];
  const central: Buffer[] = [];
  let offset = 0;
  for (const [name, data] of Object.entries(files)) {
    const n = Buffer.from(name);
    const crc = crc32(data);
    const lh = Buffer.alloc(30);
    lh.writeUInt32LE(0x04034b50, 0);
    lh.writeUInt16LE(20, 4);
    lh.writeUInt32LE(crc, 14);
    lh.writeUInt32LE(data.length, 18);
    lh.writeUInt32LE(data.length, 22);
    lh.writeUInt16LE(n.length, 26);
    const ch = Buffer.alloc(46);
    ch.writeUInt32LE(0x02014b50, 0);
    ch.writeUInt16LE(20, 4);
    ch.writeUInt16LE(20, 6);
    ch.writeUInt32LE(crc, 16);
    ch.writeUInt32LE(data.length, 20);
    ch.writeUInt32LE(data.length, 24);
    ch.writeUInt16LE(n.length, 28);
    ch.writeUInt32LE(offset, 42);
    locals.push(lh, n, Buffer.from(data));
    central.push(ch, n);
    offset += 30 + n.length + data.length;
  }
  const cd = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(Object.keys(files).length, 8);
  end.writeUInt16LE(Object.keys(files).length, 10);
  end.writeUInt32LE(cd.length, 12);
  end.writeUInt32LE(offset, 16);
  return new Uint8Array(Buffer.concat([...locals, cd, end]));
}
