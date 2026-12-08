# Deployment

## Live since 2026-12-08

Production is deployed with Cloudflare Workers Builds, not the `deploy`
workflow. Each of `getnyx-api`, `getnyx-marketing`, `getnyx-benchmark` and
`getnyx-demo` has a build trigger named "Production (on push to main)",
connected to `getnyx/website`. A push to `main` builds and deploys only the
apps whose files changed:

- marketing: `apps/marketing/*`, `data/*`
- benchmark: `apps/benchmark/*`, `data/benchmarks/*`
- demo: `apps/demo/*`
- api: `apps/api/*` (applies D1 migrations before it deploys)
- all four: `packages/*`, `pnpm-lock.yaml`, `package.json`,
  `pnpm-workspace.yaml`, `tsconfig.base.json`

A push of 20 or more commits, or 3,000 or more files, deploys all four.
Build variables hold the `PUBLIC_*` URLs and the Turnstile site key. The
"Preview (manual)" triggers on marketing and benchmark build a branch to the
`*-preview` Workers only when started by hand.

D1 (`getnyx-production`, `getnyx-preview`), the Turnstile widget, the
`www` redirect and the API's secrets are in place. Still to do: `GITHUB_TOKEN`
on `getnyx-api` (step 4) to turn on demo scans, and the nyxsec.dev redirects
(step 9). The `deploy` workflow below still works once a
`CLOUDFLARE_API_TOKEN` secret exists.

## Original plan

Every step below changes something outside the repo (GitHub, Cloudflare, DNS)
and is for the owner to run or approve. Do them in order; each ends with a check.

## 0. Before you start

- A Cloudflare account that holds the `getnyx.io` zone (and `nyxsec.dev`, for
  the redirect step).
- Owner access to the `getnyx` GitHub organization.
- The free plan is enough: no Workers Paid, Containers or R2 subscription.
- Node 22, pnpm 10 and `wrangler` (installed by `pnpm install`), logged in with
  `pnpm exec wrangler login`.

## 1. Repositories

1. Create `getnyx/website` and `getnyx/benchmarks` (public), push `main`.
2. In both: protect `main` (pull request required, status checks `ci`),
   enable Dependabot security updates, secret scanning and push protection.
3. Actions settings: "Allow GitHub Actions to create and approve pull requests"
   on for `getnyx/website` (used by `sync-benchmarks.yml`); default workflow
   permissions "Read repository contents".

Check: the `ci` workflow is green on both repositories.

## 2. Provision D1

```sh
cd apps/api
pnpm exec wrangler d1 create getnyx-preview
pnpm exec wrangler d1 create getnyx-production
```

Put each `database_id` that `d1 create` prints into `apps/api/wrangler.jsonc`
in place of `SET_DURING_PROVISIONING`, commit through a pull request. The deploy
workflow refuses to deploy the API while a placeholder remains.

```sh
pnpm exec wrangler d1 migrations apply DB --remote --env preview
pnpm exec wrangler d1 migrations apply DB --remote --env production
```

Check: `wrangler d1 execute DB --remote --env production --command "select name from sqlite_master"` lists the nine tables.

## 3. Turnstile

Create two widgets (preview hostnames on `workers.dev`, production hostnames
`getnyx.io` and `demo.getnyx.io`), mode "Managed". Put each site key in
`TURNSTILE_SITE_KEY` under that environment's `vars` in
`apps/api/wrangler.jsonc` (site keys are public), and keep the secret keys for
the worker secrets.

## 4. GitHub token for demo scans

Only needed before live scans are turned on. Create a fine-grained personal
access token, or better a GitHub App installation token, owned by the `getnyx`
organization:

- Repository access: `getnyx/benchmarks` only.
- Permissions: Actions: Read and write (to dispatch `demo-scan.yml` and download
  each run's snapshot artifact). Metadata: Read. Nothing else.

## 5. Worker secrets

Generate each value with `openssl rand -hex 32` and set it per environment.
`INGEST_SECRET` must equal `BENCHMARK_INGEST_SECRET` there.

```sh
cd apps/api
for name in INGEST_SECRET ADMIN_TOKEN IP_HASH_KEY TURNSTILE_SECRET; do
  pnpm exec wrangler secret put "$name" --env production
done
pnpm exec wrangler secret put GITHUB_TOKEN --env production   # step 4; skip until live scans
```

Repeat with `--env preview` using different values.

## 6. GitHub environments

In `getnyx/website`, create:

| Environment | Protection | Secrets | Variables |
|---|---|---|---|
| `preview` | none | `CLOUDFLARE_API_TOKEN` | `CLOUDFLARE_ACCOUNT_ID`, `PUBLIC_MARKETING_URL`, `PUBLIC_BENCHMARK_URL`, `PUBLIC_DEMO_URL`, `PUBLIC_API_URL`, `PUBLIC_TURNSTILE_SITE_KEY` (all preview values) |
| `production` | required reviewer: owner; branch `main` only | `CLOUDFLARE_API_TOKEN` | same names, production values (`https://getnyx.io`, `https://benchmark.getnyx.io`, `https://demo.getnyx.io`, `https://api.getnyx.io`) |
| `nyxsec-redirects` | required reviewer: owner; branch `main` only | `CLOUDFLARE_API_TOKEN` | `CLOUDFLARE_ACCOUNT_ID` |

The Cloudflare API token needs Account: Workers Scripts Edit, D1 Edit; Zone
(getnyx.io, plus nyxsec.dev for the redirects environment only): Workers Routes
Edit. Use a separate token per environment.

In `getnyx/benchmarks`, create:

| Environment | Secrets | Variables |
|---|---|---|
| `results-publication` (optional; only if an R2 bucket is added for `/api/benchmarks`) | `CLOUDFLARE_R2_TOKEN` (R2 write on `getnyx-artifacts` only), `BENCHMARK_INGEST_SECRET` | `CLOUDFLARE_ACCOUNT_ID`, `R2_BUCKET`, `R2_PUBLISH=true`, `WEBSITE_INGEST_URL` = `https://api.getnyx.io/internal/benchmarks/published` |

## 7. Preview deploy

Actions → deploy → environment `preview`, apps `all`.

Then set the preview API's `ALLOWED_ORIGINS` to the three `*.workers.dev`
URLs the deploy printed (edit `env.preview.vars` in `apps/api/wrangler.jsonc`)
and redeploy the API.

Check:

- `curl https://getnyx-api-preview.<account>.workers.dev/api/health` returns `{"ok":true,"environment":"preview"}`.
- `/api/demo/config` reports `"live_scans":"disabled"`.
- Each site loads, the demo's landing page says scanning is off, and the
  benchmark leaderboard matches `data/benchmarks/index.json`.

## 8. Production deploy

Actions → deploy → environment `production`, apps `all`, approve the run.
Custom domains (`getnyx.io`, `benchmark.getnyx.io`, `demo.getnyx.io`,
`api.getnyx.io`) are attached by the deploy through `custom_domain: true`;
Cloudflare creates the DNS records and certificates.

Add one zone rule for `www`: Rules → Redirect Rules → Single Redirect,
`www.getnyx.io/*` → `https://getnyx.io/${1}`, 301, preserve query string, with a
proxied `AAAA www 100::` record so the rule has something to match.

Check: the same list as preview on the real domains, plus
`curl -I https://www.getnyx.io/docs` returns 301 to `https://getnyx.io/docs`.

## 9. nyxsec.dev

Follow [SEO-MIGRATION.md](SEO-MIGRATION.md). The redirect worker has its own
workflow, `deploy-redirects`, gated by the `nyxsec-redirects` environment.

## 10. Turning on demo scans

The config has `LIVE_SCANS=public`: anyone can scan a public repository, within
the per-network, daily and concurrency limits, after the Turnstile check. The
API still reports scanning as off until it has `GITHUB_TOKEN`, the Turnstile
site key and `TURNSTILE_SECRET`, so a deploy without them is safe.

1. Set `GITHUB_TOKEN` (step 4) on the production API worker.
2. Scan one repository from demo.getnyx.io and confirm the Actions run, that
   the job turns succeeded once the run's `nyx-demo-<id>` artifact is collected,
   and that `demo.getnyx.io/s/<id>` opens Nyx's UI on it.
3. Watch the Actions minutes and the D1 database size for the first days.

To try it with maintainers only first, set `LIVE_SCANS=authorized-only` and
start scans with `curl -H "authorization: Bearer $ADMIN_TOKEN"` against
`POST /api/scans`; the demo page then says scanning is limited to maintainers.

To switch scans off at any time, set `LIVE_SCANS` to `disabled` and deploy
the API (or change the variable in the Cloudflare dashboard, which takes effect
at once). Scans that already finished still open.
