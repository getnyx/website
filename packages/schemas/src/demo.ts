/**
 * Demo scans. A scan runs `nyx serve` in GitHub Actions on one commit of a
 * public GitHub repository (getnyx/benchmarks scripts/demo_serve_scan.py) and
 * returns two things: a small summary, described here, and a bundle of Nyx's
 * own database that the demo container opens in Nyx's browser UI.
 */
import { z } from "zod";

export const JOB_ID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;
export const ANY_UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/;

/** GitHub's own limits: owner up to 39 characters, repository up to 100. */
export const REPO_RE = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/[A-Za-z0-9._-]{1,100}$/;
export const COMMIT_RE = /^[0-9a-f]{40}$/;

/**
 * Accepts "owner/name", "github.com/owner/name" or a GitHub URL, with or
 * without ".git", a trailing slash or a /tree/<ref> suffix. Returns the
 * repository and the ref named in the URL, if any.
 */
export function parseRepository(input: string): { repository: string; ref: string | null } | null {
  let s = input.trim();
  if (s.length === 0 || s.length > 300) return null;
  s = s.replace(/^git@github\.com:/i, "").replace(/^(https?:\/\/)?(www\.)?github\.com\//i, "");
  const m = s.match(/^([^/\s]+)\/([^/\s#?]+?)(?:\.git)?(?:\/tree\/([^\s#?]+?))?\/?(?:[#?].*)?$/);
  if (!m) return null;
  const repository = `${m[1]}/${m[2]}`;
  if (!REPO_RE.test(repository) || m[2] === "." || m[2] === "..") return null;
  const ref = m[3] ? decodeURIComponent(m[3]) : null;
  if (ref !== null && !isSafeRef(ref)) return null;
  return { repository, ref };
}

/** A branch, tag or commit name we are willing to pass to the GitHub API. */
export function isSafeRef(ref: string): boolean {
  return ref.length > 0 && ref.length <= 200 && /^[A-Za-z0-9._\/-]+$/.test(ref) && !ref.includes("..") && !ref.startsWith("/") && !ref.endsWith("/");
}

/** Directory name the scan and the container both use for the checkout; Nyx names the project after it. */
export function checkoutName(repository: string): string {
  return repository.split("/")[1]!.replace(/[^A-Za-z0-9._-]/g, "-").replace(/^\.+/, "") || "repo";
}

export const demoSummary = z.object({
  schema_version: z.literal("2"),
  nyx_version: z.string().max(40).nullable(),
  scan_id: z.string().regex(ANY_UUID_RE),
  started_at: z.string().max(60).nullable(),
  finished_at: z.string().max(60).nullable(),
  duration_s: z.number().nonnegative(),
  files_scanned: z.number().int().nonnegative(),
  languages: z.array(z.string().max(40)).max(40),
  findings: z.object({
    total: z.number().int().nonnegative(),
    high: z.number().int().nonnegative(),
    medium: z.number().int().nonnegative(),
    low: z.number().int().nonnegative(),
  }),
});
export type DemoSummary = z.infer<typeof demoSummary>;
