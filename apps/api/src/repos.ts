/**
 * Resolve a visitor's "owner/name" (and optional branch, tag or commit) to one
 * commit of a public GitHub repository. The scan workflow checks the same
 * things again before it downloads anything.
 */
import { COMMIT_RE, REPO_RE, isSafeRef } from "@getnyx/schemas";
import type { Env } from "./env";
import { ApiError } from "./http";

export type ResolvedRepo = { repository: string; commit: string; ref: string; sizeMb: number };

type RepoInfo = { full_name?: string; private?: boolean; visibility?: string; default_branch?: string; size?: number; disabled?: boolean };

function headers(env: Env): HeadersInit {
  const h: Record<string, string> = { accept: "application/vnd.github+json", "x-github-api-version": "2022-11-28", "user-agent": "getnyx-api" };
  if (env.GITHUB_TOKEN) h.authorization = `Bearer ${env.GITHUB_TOKEN}`;
  return h;
}

export async function resolveRepository(env: Env, fetcher: typeof fetch, repository: string, ref: string | null, maxMb: number): Promise<ResolvedRepo> {
  if (!REPO_RE.test(repository)) throw new ApiError(400, "bad_repository", "That does not look like a GitHub repository.");
  if (ref !== null && !isSafeRef(ref)) throw new ApiError(400, "bad_ref", "That branch, tag or commit name is not valid.");
  const api = "https://api.github.com/repos/" + repository.split("/").map(encodeURIComponent).join("/");

  let res: Response;
  try {
    res = await fetcher(api, { headers: headers(env) });
  } catch {
    throw new ApiError(502, "github_unreachable", "GitHub did not answer. Try again in a minute.");
  }
  if (res.status === 404) throw new ApiError(404, "repository_not_found", "No public repository by that name on GitHub.");
  if (res.status === 403 || res.status === 429) throw new ApiError(503, "github_rate_limited", "GitHub is rate limiting us right now. Try again in a few minutes.", { "retry-after": "300" });
  if (!res.ok) throw new ApiError(502, "github_error", `GitHub answered HTTP ${res.status}.`);
  const info = (await res.json()) as RepoInfo;
  if (info.private !== false || (info.visibility && info.visibility !== "public")) throw new ApiError(404, "repository_not_found", "No public repository by that name on GitHub.");
  if (info.disabled) throw new ApiError(409, "repository_disabled", "GitHub has disabled that repository.");
  const name = info.full_name && REPO_RE.test(info.full_name) ? info.full_name : repository;
  const sizeMb = Math.ceil((info.size ?? 0) / 1024);
  if (sizeMb > maxMb) throw new ApiError(413, "repository_too_large", `That repository is about ${sizeMb} MB. The demo scans repositories up to ${maxMb} MB; run Nyx locally for bigger ones.`);

  const want = ref ?? info.default_branch ?? "HEAD";
  let commit: string | undefined;
  try {
    const c = await fetcher(`${api}/commits/${encodeURIComponent(want)}`, { headers: { ...headers(env), accept: "application/vnd.github.sha" } });
    if (c.status === 404 || c.status === 422) throw new ApiError(404, "ref_not_found", ref ? `No branch, tag or commit called ${ref} in ${name}.` : `${name} has no commits yet.`);
    if (c.status === 409) throw new ApiError(409, "repository_empty", `${name} has no commits yet.`);
    if (!c.ok) throw new ApiError(502, "github_error", `GitHub answered HTTP ${c.status}.`);
    commit = (await c.text()).trim();
  } catch (e) {
    if (e instanceof ApiError) throw e;
    throw new ApiError(502, "github_unreachable", "GitHub did not answer. Try again in a minute.");
  }
  if (!commit || !COMMIT_RE.test(commit)) throw new ApiError(502, "github_error", "GitHub returned an unexpected commit id.");
  return { repository: name, commit, ref: want, sizeMb };
}
