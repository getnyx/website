# Architecture

## Overview

```
                 getnyx/nyx, getnyx/nyctos            getnyx/benchmarks
                 (docs/ folders)                      results/, demo-scan.yml
                        │ sync:docs                     │ sync:benchmarks
                        ▼                               ▼
   ┌──────────────── getnyx/website (this repo) ─────────────────┐
   │ data/benchmarks   apps/marketing/src/content                │
   │                                                             │
   │ apps/marketing ─┬─ astro build (static) ─► Workers assets   │
   │ apps/benchmark ─┘                                           │
   │ apps/demo ────────── Worker + static landing page           │
   │                      + Nyx's UI files, /api from snapshots  │
   │ apps/api ─────────── Hono on Workers ─► D1                  │
   │ apps/redirects ───── Worker on nyxsec.dev                   │
   └─────────────────────────────────────────────────────────────┘
```

All of it runs on Cloudflare's free plan (see COSTS.md). The marketing and benchmark sites are fully static. They are built from files in
this repository and served as Workers static assets, so a page never depends on
the API being up. Only the demo talks to the API, and its landing page says so
plainly when the API is unreachable or scanning is switched off.

## Data flow

**Benchmarks.** Benchmarks run in getnyx/benchmarks on GitHub Actions. Its
`publish-results.yml` validates each bundle, commits it under `results/`, and
optionally uploads it to an R2 bucket, if one is bound, and calls `POST /internal/benchmarks/published` with
an HMAC signature, so the API can serve `/api/benchmarks`. The sites themselves
read `data/benchmarks/`, which `sync-benchmarks.yml` refreshes as a pull request.
A number reaches a page only after a person merges that pull request.

Two channels are published: stable (the latest Nyx release) and nightly (Nyx
built from `master`, with the commit recorded in the index). The leaderboard shows
every stable scanner and, under it, the nightly Nyx row with its difference from
stable Nyx.

Every headline claim on the marketing site is computed from that data at build
time (`packages/benchmark-client`). First-party datasets, such as the Nyx corpus,
are shown but never feed a headline.

**Demo.** The demo shows Nyx's own browser UI on any public GitHub repository,
with no Nyx running on the site. Anyone can scan a public repository, within rate limits. `LIVE_SCANS`
switches scanning off, or limits it to maintainers.

1. The visitor enters `owner/name` or a GitHub URL on demo.getnyx.io. The page
   posts `{repository, ref?, turnstile_token}` to `POST /api/scans` with an
   idempotency key.
2. The API checks the kill switch and Turnstile, then asks the GitHub API for the
   repository: it must be public and no larger than `MAX_REPO_MB`, and the ref
   is resolved to a commit. A finished scan of the same commit and Nyx version
   within `CACHE_TTL_HOURS`, or one still running, is reused. Only then do the
   per-IP, daily and concurrency limits apply, and the API dispatches
   `demo-scan.yml` in getnyx/benchmarks.
3. The workflow checks the inputs again, downloads that commit as a tarball (no
   git, no submodules, symlinks removed) and runs a deep scan through `nyx serve`
   with dynamic verification off, so the code is read and never run. It then
   asks that `nyx serve` everything its UI can ask about the scan (overview,
   every finding, finding details, rules, the explorer tree, source files, up to
   set limits) and uploads the answers, gzipped, as one `snapshot.bin` artifact.
   The job holds no secrets and `contents: read` only.
4. The API sees the run finish when it polls GitHub, downloads the artifact with
   its own token, checks the snapshot and stores it in D1
   (`demo_snapshots`, `demo_snapshot_parts`). Only a snapshot that downloads and
   checks out marks a job succeeded; GitHub's run status alone can mark it
   failed or timed out, never succeeded.
5. The landing page follows `GET /api/scans/:id/events` (server-sent events),
   which replays recorded `job_events` rows only. When the job succeeds the page
   goes to `demo.getnyx.io/s/<id>`.
6. The demo worker sets the `nyx_demo_scan` cookie and serves Nyx's UI: the
   same files `nyx serve` embeds, copied from the release the scans use
   (`apps/demo/public/nyx-ui/<version>/`), with a thin bar naming the
   repository and commit. It answers the UI's `/api` requests from that scan's
   snapshot through `GET /api/scans/:id/snapshot/entry`, and filters, sorts and
   pages findings lists itself the way Nyx does. Anything else is refused:
   writes get 403, and what the snapshot did not keep gets 404.

A cron trigger every five minutes reconciles open jobs with GitHub, collects
finished snapshots, times out stuck jobs, prunes snapshots older than
`SNAPSHOT_DAYS` or past 350 MB in total, and deletes expired idempotency keys (1 day), delivery ids (30 days)
and rate-limit hashes (1 day).

Local development uses the same flow against a local API, with real runs in
GitHub Actions. See DEVELOPMENT.md.

## D1 tables

`jobs`, `job_events`, `idempotency`, `deliveries`, `rate_limits`,
`benchmark_publications`, `demo_snapshots`, `demo_snapshot_parts`. See `apps/api/migrations/`.

## Threat model

| Asset | Threat | Control |
|---|---|---|
| GitHub Actions minutes and the benchmarks repo | Scan flood | Turnstile; public repositories only, size cap checked by the API and again by the workflow; per-IP, daily and concurrency caps; cache and in-flight joining; idempotency keys; global kill switch (`LIVE_SCANS=disabled`) |
| `GITHUB_TOKEN` held by the API | Token theft, then abuse of the org | Fine-grained token limited to Actions read and write on getnyx/benchmarks; it can only dispatch workflows that already exist on `main` and read their artifacts |
| Scan results shown as Nyx output | Forged results | Nothing posts results to the API: it pulls the artifact named for the job from the run it dispatched in getnyx/benchmarks, using its own token; the snapshot is size-checked and parsed before it is stored; GitHub status alone never marks success |
| Scan runner | Malicious code in the scanned repository | Nyx only reads the code (dynamic verification off); tarball download with symlinks removed and file and size limits; the scan job has no secrets and `contents: read` |
| Demo | A visitor changing state, or reaching other scans | No Nyx runs on the site; the demo only reads stored snapshots, answers `GET` and `HEAD` only, and serves the scan named by the visitor's own cookie |
| Visitors | XSS through finding text or file paths | Findings are rendered by Nyx's own UI; the demo's landing page renders API text as text; CSP `default-src 'self'` on the landing page |
| Visitors | Tracking | No analytics; one functional cookie on the demo naming the scan being viewed; IP addresses are only kept as a keyed hash for 24 hours for rate limiting |
| Benchmark credibility | Tuned or cherry-picked numbers | Results are produced in a separate repo by workflows anyone can read and rerun; publication validates bundles and digests; first-party datasets never drive headlines; every run has reproduction commands |
| nyxsec.dev rankings | Broken links after the move | Explicit 301 map tested against the old sitemap; deployed only after getnyx.io is verified |
| Supply chain | Compromised action or dependency | Every action pinned to a commit SHA; `pnpm install --frozen-lockfile`; least-privilege `permissions` per job; deploy credentials only in GitHub environments |

Out of scope for now: authenticated users, uploads of arbitrary code, paid
features. None exist.
