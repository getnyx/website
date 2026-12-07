# Operations

## What to watch

| Signal | Where | Normal |
|---|---|---|
| API errors and logs | Cloudflare → Workers → `getnyx-api` → Observability (enabled in `wrangler.jsonc`) | No 5xx outside deploys |
| Live tail | `pnpm exec wrangler tail --env production` in `apps/api` | — |
| Open scan jobs | `select status, count(*) from jobs where status in ('queued','dispatched','running') group by status` | 0 while live scans are off |
| Demo scan runs | getnyx/benchmarks → Actions → demo-scan | Only when live scans are on |
| Benchmark runs | getnyx/benchmarks → Actions → benchmark-stable / benchmark-nightly | Weekly stable (Monday 05:41 UTC), nightly daily (06:23 UTC) |
| Data sync PRs | getnyx/website → Pull requests, "Sync benchmark results" | One after each published run |
| Free-tier usage | Cloudflare → Workers & Pages → Plans and usage | Far under 100,000 API requests a day |
| Health | `GET https://api.getnyx.io/api/health` | `{"ok":true,"environment":"production"}` |

D1 queries run with:

```sh
pnpm exec wrangler d1 execute DB --remote --env production --command "<sql>"
```

Cloudflare Notifications can email on Worker error-rate spikes and on usage
thresholds; set them up after the first production deploy.

## Routine jobs

The API's cron (every 5 minutes) reconciles open jobs with GitHub, collects
finished runs' snapshots, prunes snapshots past `SNAPSHOT_DAYS` (30) or 350 MB
in total, marks jobs
that exceed `JOB_TIMEOUT_MINUTES` as timed out, and deletes expired idempotency
keys, delivery ids and rate-limit counters. Nothing else needs scheduled
maintenance.

## Limits and switches

All in `env.production.vars` of `apps/api/wrangler.jsonc`, also editable in the
Cloudflare dashboard (dashboard changes are overwritten by the next deploy):

| Variable | Default | Effect |
|---|---|---|
| `LIVE_SCANS` | `public` | `public` (anyone, after Turnstile), `authorized-only` (admin token, API only) or `disabled`. Off anyway until `GITHUB_TOKEN` and the Turnstile keys are set |
| `LIVE_SCANS_REASON` | text | Shown in the demo while scans are off |
| `SCANS_PER_IP_PER_HOUR` | 3 | Per network, public mode |
| `SCANS_PER_DAY` | 50 | All public scans, per UTC day |
| `MAX_CONCURRENT_SCANS` | 2 | Scans running at once, any requester |
| `CACHE_TTL_HOURS` | 168 | How long an identical finished scan is reused |
| `JOB_TIMEOUT_MINUTES` | 20 | After this a job is marked timed out |
| `MAX_REPO_MB` | 250 | Largest repository, as GitHub reports it |

`demo-scan.yml` in getnyx/benchmarks checks the size again and also caps the
file count and the scan's duration, and `scripts/demo_serve_scan.py` caps what
a snapshot keeps (1,500 finding details, 600 files, 24 MB). The demo bar says
when a scan's snapshot left something out.

## Incidents

- **Scans stuck or failing:** set `LIVE_SCANS=disabled` (ROLLBACK.md). Scans
  that already finished still open.
- **Suspected secret leak:** rotate with `wrangler secret put` and the matching
  GitHub environment secret; callbacks signed with the old secret stop verifying
  at once.
- **Wrong benchmark number published:** revert the sync PR, redeploy, and fix or
  withdraw the run in getnyx/benchmarks; say what changed on the run page.
- **Vulnerability report:** see SECURITY.md.

## Future execution providers

Scans go through the `ScanProvider` interface in `apps/api/src/providers/`
(`dispatch` and `observe`, success only through the signed callback). A
self-hosted provider would run each scan in a disposable Linux VM with no
credentials and outbound network limited to GitHub, and post the
same signed callback. Never run untrusted scans on a personal or primary
machine.
