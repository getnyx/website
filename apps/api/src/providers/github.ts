/**
 * Runs demo scans as workflow_dispatch runs of demo-scan.yml in getnyx/benchmarks,
 * and fetches each finished run's snapshot artifact. The token needs only
 * "Actions: read and write" on that one repository.
 */
import type { Env } from "../env";
import type { JobRow } from "../jobs";
import type { Observation, ScanProvider } from "./types";

const API = "https://api.github.com";
const DISPATCH_ATTEMPTS = 3;
const DISPATCH_BACKOFF_MS = 500;

type Run = { id: number; html_url: string; status: string; conclusion: string | null; display_title: string; created_at: string };

export class GitHubActionsProvider implements ScanProvider {
  readonly name = "github-actions";
  constructor(
    private env: Env,
    private fetcher: typeof fetch = fetch,
    private sleep: (ms: number) => Promise<void> = (ms) => new Promise((r) => setTimeout(r, ms)),
  ) {}

  private get repo() {
    const { GITHUB_OWNER: o, GITHUB_REPO: r } = this.env;
    if (!o || !r || !/^[A-Za-z0-9_.-]+$/.test(o) || !/^[A-Za-z0-9_.-]+$/.test(r)) throw new Error("GitHub repository is not configured");
    return `${o}/${r}`;
  }
  private get workflow() {
    const w = this.env.GITHUB_WORKFLOW ?? "demo-scan.yml";
    if (!/^[A-Za-z0-9_.-]+\.ya?ml$/.test(w)) throw new Error("bad workflow name");
    return w;
  }

  private headers(): HeadersInit {
    if (!this.env.GITHUB_TOKEN) throw new Error("GitHub token is not configured");
    return {
      authorization: `Bearer ${this.env.GITHUB_TOKEN}`,
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
      "user-agent": "getnyx-api",
    };
  }

  /**
   * Dispatch demo-scan.yml. `return_run_details` makes GitHub answer 200 with
   * the new run's id, so the job is linked to its run at once; a 204 (older API
   * behaviour) still works and the run is found later by its run-name.
   * Transient failures (network, 429, 5xx) are retried with backoff; a 4xx is
   * a refusal and is not retried. Retrying is safe because a dispatch that
   * failed this way did not create a run.
   */
  async dispatch(job: JobRow): Promise<{ runId: string; runUrl: string } | void> {
    const url = `${API}/repos/${this.repo}/actions/workflows/${this.workflow}/dispatches`;
    const body = JSON.stringify({
      ref: this.env.GITHUB_REF ?? "main",
      inputs: { job_id: job.id, repository: job.repository, commit: job.commit_sha },
      return_run_details: true,
    });
    let last = "no attempt";
    for (let attempt = 0; attempt < DISPATCH_ATTEMPTS; attempt++) {
      if (attempt > 0) await this.sleep(DISPATCH_BACKOFF_MS * 3 ** (attempt - 1));
      let res: Response;
      try {
        res = await this.fetcher(url, { method: "POST", headers: { ...this.headers(), "content-type": "application/json" }, body });
      } catch (e) {
        last = e instanceof Error ? e.message : "network error";
        continue;
      }
      if (res.status === 204) return;
      if (res.status === 200) {
        const d = (await res.json().catch(() => null)) as { workflow_run_id?: unknown; html_url?: unknown } | null;
        const id = d?.workflow_run_id;
        const html = d?.html_url;
        if ((typeof id === "number" || (typeof id === "string" && /^\d+$/.test(id))) && typeof html === "string" && html.startsWith(`https://github.com/${this.repo}/actions/runs/${id}`)) {
          return { runId: String(id), runUrl: html };
        }
        return;
      }
      last = `HTTP ${res.status}`;
      if (res.status !== 429 && res.status < 500) break;
    }
    throw new Error(`GitHub refused the dispatch (${last})`);
  }

  async observeRun(job: JobRow): Promise<Run | null> {
    if (!job.provider_run_id || !/^\d+$/.test(job.provider_run_id)) return null;
    const res = await this.fetcher(`${API}/repos/${this.repo}/actions/runs/${job.provider_run_id}`, { headers: this.headers() });
    if (!res.ok) throw new Error(`GitHub run lookup failed (HTTP ${res.status})`);
    return (await res.json()) as Run;
  }

  async observe(job: JobRow): Promise<Observation | null> {
    const known = await this.observeRun(job);
    if (known) return this.toObservation(known);
    const since = new Date(new Date(job.created_at).getTime() - 60_000).toISOString();
    const url = `${API}/repos/${this.repo}/actions/workflows/${this.workflow}/runs?event=workflow_dispatch&per_page=50&created=${encodeURIComponent(">=" + since)}`;
    const res = await this.fetcher(url, { headers: this.headers() });
    if (!res.ok) throw new Error(`GitHub run lookup failed (HTTP ${res.status})`);
    const body = (await res.json()) as { workflow_runs?: Run[] };
    // demo-scan.yml sets run-name "demo-scan <job_id> <repository>", and job ids are unique UUIDs.
    const run = (body.workflow_runs ?? []).find((r) => r.display_title.startsWith(`demo-scan ${job.id} `));
    if (!run) return null;
    return this.toObservation(run);
  }

  private toObservation(run: Run): Observation {
    const base = { runId: String(run.id), runUrl: run.html_url };
    if (run.status !== "completed") return { ...base, status: run.status === "in_progress" ? "running" : "dispatched", detail: `GitHub reports ${run.status}` };
    // Success comes only from a snapshot that downloads and checks out (see sync.ts).
    if (run.conclusion === "success") return { ...base, status: "running", finished: true, detail: "run finished; collecting its results" };
    if (run.conclusion === "cancelled") return { ...base, status: "cancelled", detail: "run was cancelled" };
    return { ...base, status: "failed", detail: `run concluded ${run.conclusion ?? "without a conclusion"}` };
  }

  /**
   * The run's artifact "nyx-demo-<job id>", as zip bytes, or null if it has
   * none. The artifact download answers with a redirect to short-lived storage,
   * which is fetched without the token.
   */
  async fetchArtifact(job: JobRow, maxBytes: number): Promise<Uint8Array | null> {
    if (!job.provider_run_id || !/^\d+$/.test(job.provider_run_id)) return null;
    const list = await this.fetcher(`${API}/repos/${this.repo}/actions/runs/${job.provider_run_id}/artifacts?per_page=20`, { headers: this.headers() });
    if (!list.ok) throw new Error(`GitHub artifact lookup failed (HTTP ${list.status})`);
    const body = (await list.json()) as { artifacts?: { id: number; name: string; size_in_bytes: number; expired: boolean }[] };
    const art = (body.artifacts ?? []).find((a) => a.name === `nyx-demo-${job.id}` && !a.expired);
    if (!art) return null;
    if (art.size_in_bytes > maxBytes) throw new Error("the snapshot artifact is too large");
    const res = await this.fetcher(`${API}/repos/${this.repo}/actions/artifacts/${art.id}/zip`, { headers: this.headers(), redirect: "manual" });
    let zip: Response = res;
    if (res.status >= 300 && res.status < 400) {
      const loc = res.headers.get("location");
      if (!loc || !loc.startsWith("https://")) throw new Error("artifact download gave no https location");
      zip = await this.fetcher(loc, { redirect: "follow" });
    }
    if (!zip.ok) throw new Error(`artifact download failed (HTTP ${zip.status})`);
    const bytes = new Uint8Array(await zip.arrayBuffer());
    if (bytes.length > maxBytes) throw new Error("the snapshot artifact is too large");
    return bytes;
  }
}
