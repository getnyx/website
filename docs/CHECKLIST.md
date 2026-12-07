# Implementation checklist

✓ done and tested here · ◐ done, not verifiable here · ○ not done

## Phases

| Phase | State |
|---|---|
| 1. Inspection, architecture, schemas, design system | ✓ `packages/schemas` (Zod, 18 tests), `packages/ui`, `packages/config` |
| 2. getnyx.io, docs migration, SEO | ✓ 78 pages, docs synced from Nyx and Nyctos, Pagefind search, RSS, sitemap, llms.txt, JSON-LD, security.txt, nyxsec.dev redirect map |
| 3. Benchmarks repo, adapters, pipeline, publication | ✓ locally (Python tests, 4 reference runs); ◐ workflows written and pinned, never run on GitHub |
| 4. Benchmark dashboard | ✓ leaderboard, channels, run permalinks, case explorer, breakdowns, history, downloads, reproduction steps, methodology |
| 5. Demo with real preloaded results | ✓ 5 targets, explorer, flows, code excerpts, rule docs, session triage, JSON and SARIF |
| 6. Live scan orchestration | ✓ API with 33 tests on local Miniflare and stubbed GitHub; ◐ never run against real GitHub Actions |
| 7. Hardening, e2e, performance, deployment docs | ✓ CSP and headers, `check:dist`, docs; ◐ Playwright e2e and axe specs written, browser tests not run here |

## Acceptance criteria

| # | Criterion | State |
|---|---|---|
| 1 | Polished, responsive getnyx.io | ✓ built; ◐ visual and responsive checks need a browser |
| 2 | Nyx about 80% of homepage emphasis | ✓ |
| 3 | Integrated Nyctos page | ✓ `/nyctos`, marked early-stage |
| 4 | Docs and old site assets migrated | ✓ docs, blog posts, OG images; every old URL redirects (tested) |
| 5 | Benchmark pages show real, reproducible results | ✓ local reference runs with reproduction commands; ◐ CI-produced runs pending |
| 6 | Interactive filtering and history | ✓ filters; history page works but has one run per dataset so far |
| 7 | Immediate exploration of preloaded findings | ✓ |
| 8 | Authorized live scans end to end | ◐ every step tested against stubs; needs the repos, a token and Cloudflare |
| 9 | Public execution gated by policy and config | ✓ off by default, three modes, kill switch |
| 10 | Consistent branding | ✓ shared theme and components |
| 11 | Free tier where practical | ✓ fits free allowances (COSTS.md) |
| 12 | Tests, builds, security checks pass | ✓ 75 TypeScript tests, typecheck, three builds, `check:dist`; benchmarks Python tests |

## Spec items, partly done or deferred

- ◐ **Scanner version selection** on the leaderboard: versions are shown per run
  and older runs are listed, but there is no version picker yet (only one version
  per scanner has been run).
- ○ **Warm and incremental scan timings:** only cold scans are measured; the
  methodology says so.
- ○ **Per-session limits:** there are no sessions; limits are per IP, per day,
  global concurrency and idempotency keys.
- ○ **Arbitrary repository scans** (future mode): not built, by design.
- ○ **Self-hosted runner provider:** interface ready, not implemented
  (OPERATIONS.md).
- ○ **Contact form notifications:** stored in D1 only (DECISIONS.md #23).

## Not done because it needs the owner

- ○ Create getnyx/website and getnyx/benchmarks, push.
- ○ Cloudflare: D1, R2, Turnstile, secrets, deploys, custom domains.
- ○ GitHub environments, token for demo scans.
- ○ nyxsec.dev redirect deploy and Search Console change of address.
- ○ Decisions marked Open in DECISIONS.md.
