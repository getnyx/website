/** Worker bindings, variables and secrets. See wrangler.jsonc and docs/DEPLOYMENT.md. */
export interface Env {
  DB: D1Database;
  /** Optional: only the benchmark data endpoints use it. */
  ARTIFACTS?: R2Bucket;

  ENVIRONMENT: "development" | "preview" | "production";
  /** Kill switch. "disabled" (default), "authorized-only" (admin token), or "public" (Turnstile). */
  LIVE_SCANS?: string;
  LIVE_SCANS_REASON?: string;
  /** "github-actions" or, in development only, "fixture". */
  DEMO_PROVIDER?: string;
  GITHUB_OWNER?: string;
  GITHUB_REPO?: string;
  GITHUB_WORKFLOW?: string;
  GITHUB_REF?: string;
  NYX_VERSION?: string;
  NYX_ACTION_REF?: string;
  TURNSTILE_SITE_KEY?: string;
  ALLOWED_ORIGINS?: string;
  MARKETING_URL?: string;
  /** Origin of the demo site, for the links in scan responses. */
  DEMO_URL?: string;
  /** Largest repository GitHub may report, in MB, before a scan is refused. */
  MAX_REPO_MB?: string;
  SCANS_PER_IP_PER_HOUR?: string;
  SCANS_PER_DAY?: string;
  CACHE_TTL_HOURS?: string;
  JOB_TIMEOUT_MINUTES?: string;
  /** Days a finished scan stays viewable; the oldest go sooner if snapshots near the database's size cap. */
  SNAPSHOT_DAYS?: string;
  MAX_CONCURRENT_SCANS?: string;

  /** Secrets (wrangler secret put). Never logged, never returned. */
  GITHUB_TOKEN?: string;
  INGEST_SECRET?: string;
  TURNSTILE_SECRET?: string;
  ADMIN_TOKEN?: string;
  IP_HASH_KEY?: string;
}

export type LiveMode = "disabled" | "authorized-only" | "public";

export function liveMode(env: Env): LiveMode {
  const v = env.LIVE_SCANS;
  if (v !== "authorized-only" && v !== "public") return "disabled";
  // Without a GitHub token nothing could be scanned, so say scanning is off
  // instead of letting every scan fail.
  if (env.DEMO_PROVIDER !== "fixture" && !env.GITHUB_TOKEN) return "disabled";
  // Public scans need the spam check, which needs its secret.
  if (v === "public" && (!env.TURNSTILE_SITE_KEY || (!env.TURNSTILE_SECRET && env.ENVIRONMENT !== "development"))) return "disabled";
  return v;
}

/** Cloudflare's Turnstile test secret that accepts every token. Development only. */
export const TURNSTILE_TEST_SECRET = "1x0000000000000000000000000000000AA";

const int = (v: string | undefined, d: number, min = 0, max = 1e9) => {
  const n = Number.parseInt(v ?? "", 10);
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) : d;
};

export function limits(env: Env) {
  return {
    scansPerIpPerHour: int(env.SCANS_PER_IP_PER_HOUR, 3, 0, 100),
    scansPerDay: int(env.SCANS_PER_DAY, 50, 0, 10_000),
    cacheTtlHours: int(env.CACHE_TTL_HOURS, 24 * 7, 0, 24 * 365),
    jobTimeoutMinutes: int(env.JOB_TIMEOUT_MINUTES, 20, 5, 120),
    maxConcurrentScans: int(env.MAX_CONCURRENT_SCANS, 2, 1, 20),
    maxRepoMb: int(env.MAX_REPO_MB, 250, 1, 2000),
    snapshotDays: int(env.SNAPSHOT_DAYS, 30, 1, 365),
  };
}

export function allowedOrigins(env: Env): string[] {
  return (env.ALLOWED_ORIGINS ?? "https://getnyx.io,https://demo.getnyx.io,https://benchmark.getnyx.io")
    .split(",")
    .map((s) => s.trim().replace(/\/$/, ""))
    .filter(Boolean);
}
