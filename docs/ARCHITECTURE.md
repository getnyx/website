# Architecture

## Overview

```
                 getnyx/nyx, getnyx/nyctos            getnyx/benchmarks
                 (docs/ folders)                      results/, demo/allowlist.json
                        │ sync:docs                     │ sync:benchmarks, sync:demo
                        ▼                               ▼
   ┌──────────────── getnyx/website (this repo) ─────────────────┐
   │ data/benchmarks   data/demo   apps/marketing/src/content    │
   │                                                             │
   │ apps/marketing ─┐                                           │
   │ apps/benchmark ─┼─ astro build (static) ─► Workers assets   │
   │ apps/demo ──────┘                                           │
   │ apps/api ─────────── Hono on Workers ─► D1 + R2             │
   │ apps/redirects ───── Worker on nyxsec.dev                   │
   └─────────────────────────────────────────────────────────────┘
```

The three sites are fully static. They are built from files in this repository
and served as Workers static assets, so a page never depends on the API being up.
Only two features talk to the API: the enterprise contact form and live demo
scans. Both degrade to a clear message when the API is unreachable or switched
off.

## Data flow

**Benchmarks.** Benchmarks run in getnyx/benchmarks on GitHub Actions. Its
`publish-results.yml` validates each bundle, commits it under `results/`, and
optionally uploads it to R2 and calls `POST /internal/benchmarks/published` with
an HMAC signature, so the API can serve `/api/benchmarks`. The sites themselves
read `data/benchmarks/`, which `sync-benchmarks.yml` refreshes as a pull request.
A number reaches a page only after a person merges that pull request.

Every headline claim on the marketing site is computed from that data at build
time (`packages/benchmark-client`). First-party datasets, such as the Nyx corpus,
are shown but never feed a headline.

**Demo, preloaded.** Results for the allowlisted targets were produced by
running Nyx at a pinned version on each target at its pinned commit, then
normalized by `scripts/demo_normalize.py` in getnyx/benchmarks. `sync:demo`
refuses any result whose repository or commit differs from the allowlist. Each
target page shows Nyx's own SARIF file for download.

**Demo, live.** Live scans are off unless `LIVE_SCANS` is `authorized-only` or
`public`:

1. The browser posts `{target, preset}` to `POST /api/scans`, with a Turnstile
   token (public mode) or the maintainer token (authorized-only mode) and an
   idempotency key.
2. The API checks the kill switch, the allowlist, Turnstile, the per-IP and daily
   limits, then the cache (a finished scan of the same target, commit, preset
   and Nyx version within `CACHE_TTL_HOURS`), then any in-flight job for the
   same key. Only after all of that does it dispatch `demo-scan.yml` in
   getnyx/benchmarks through the GitHub API.
3. The workflow checks out the pinned commit, runs Nyx with no secrets in the
   job, normalizes the output, and a separate job in the `demo-callback`
   environment posts the result to `POST /internal/jobs/:id/complete`, signed
   with `CALLBACK_SECRET`, timestamped and carrying a delivery id.
4. The API verifies the signature, timestamp window, delivery id (no replays),
   repository and target, stores the result in R2 and marks the job succeeded.
   GitHub's own run status can mark a job failed or timed out, never succeeded.
5. The browser follows `GET /api/scans/:id/events` (server-sent events). The
   stream replays recorded `job_events` rows only. There is no simulated
   progress: if nothing happened, nothing is shown.

A cron trigger every five minutes reconciles open jobs with GitHub, times out
stuck jobs, and deletes expired idempotency keys (1 day), delivery ids (30 days),
rate-limit hashes (1 day) and contact requests (12 months).

**Triage.** The demo's triage state lives in `sessionStorage` for that tab. It is
never sent anywhere.

## D1 tables

`jobs`, `job_events`, `idempotency`, `deliveries`, `rate_limits`,
`contact_requests`, `benchmark_publications`. See
`apps/api/migrations/0001_init.sql`.

## Threat model

| Asset | Threat | Control |
|---|---|---|
| GitHub Actions minutes and the benchmarks repo | Scan flood, or scanning arbitrary repositories | Off by default; allowlist of pinned commits; Turnstile; per-IP and daily caps; cache and in-flight joining; idempotency keys; global kill switch (`LIVE_SCANS=disabled`) |
| `GITHUB_TOKEN` held by the API | Token theft, then abuse of the org | Fine-grained token limited to `actions: write` on getnyx/benchmarks; it can only dispatch workflows that already exist on `main` |
| Scan results shown as Nyx output | Forged results posted to the callback | HMAC over timestamp and body, five-minute window, single-use delivery id, job id must be open and target must match; GitHub status alone never marks success |
| Scan runner | Malicious code in a target repository | Targets are reviewed, pinned training apps; the scan job has no secrets and `contents: read`; the callback job never checks out target code |
| Visitors | XSS through finding text or file paths | All result text is rendered as text by React; CSP `default-src 'self'`; result documents are schema-validated by `packages/schemas` before use |
| Visitors | Tracking | No analytics, no cookies; IP addresses are only kept as a keyed hash for 24 hours for rate limiting |
| Contact form | Spam, data exposure | Turnstile, honeypot, per-IP limit, strict size and UTF-8 checks; stored in D1 only, deleted after 12 months |
| Benchmark credibility | Tuned or cherry-picked numbers | Results are produced in a separate repo by workflows anyone can read and rerun; publication validates bundles and digests; first-party datasets never drive headlines; every run has reproduction commands |
| nyxsec.dev rankings | Broken links after the move | Explicit 301 map tested against the old sitemap; deployed only after getnyx.io is verified |
| Supply chain | Compromised action or dependency | Every action pinned to a commit SHA; `pnpm install --frozen-lockfile`; least-privilege `permissions` per job; deploy credentials only in GitHub environments |

Out of scope for now: authenticated users, uploads of arbitrary code, paid
features. None exist.
