# getnyx/website

Everything public about Nyx that is not Nyx itself:

| App | Domain | What it is |
|---|---|---|
| `apps/marketing` | getnyx.io | Product pages, docs (synced from the Nyx and Nyctos repos), blog, changelog, comparisons |
| `apps/benchmark` | benchmark.getnyx.io | Leaderboard, run permalinks, case explorer, history, methodology, reproduction steps |
| `apps/demo` | demo.getnyx.io | Real Nyx findings on intentionally vulnerable apps, with an explorer and session-only triage |
| `apps/api` | api.getnyx.io | Hono worker on D1 and R2: demo scans, signed callbacks, benchmark publication, contact form |
| `apps/redirects` | nyxsec.dev | 301 map from every old nyxsec.dev URL to its getnyx.io equivalent |

Shared code lives in `packages/` (`schemas`, `config`, `ui`, `scan-client`,
`benchmark-client`). Benchmark data comes from
[getnyx/benchmarks](https://github.com/getnyx/benchmarks); the sites only show
what was synced into `data/` and merged.

## Develop

Node 22 and pnpm 10.

```sh
pnpm install
pnpm dev:marketing      # http://localhost:4321
pnpm dev:benchmark      # http://localhost:4322
pnpm dev:demo           # http://localhost:4323
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm --filter @getnyx/api seed:local
pnpm dev:api            # http://localhost:8787, fixture scan provider
```

## Check

```sh
pnpm typecheck          # tsc and astro check, every package
pnpm test               # unit and integration tests (API tests run on local Miniflare)
pnpm build              # all three static sites
pnpm check:dist         # titles, descriptions, canonicals, one h1, links, JSON-LD, sitemap
pnpm exec playwright install chromium && pnpm e2e   # end-to-end and axe accessibility tests
```

## Refresh data

```sh
BENCHMARKS_REPO=../benchmarks pnpm sync:benchmarks
BENCHMARKS_REPO=../benchmarks DEMO_RESULTS=/path/to/normalized pnpm sync:demo
NYX_REPO=../nyx NYCTOS_REPO=../nyctos pnpm sync:docs
```

## Docs

- [ARCHITECTURE.md](docs/ARCHITECTURE.md): how the parts fit, and the threat model
- [DEPLOYMENT.md](docs/DEPLOYMENT.md): provisioning Cloudflare, secrets, first deploy
- [SEO-MIGRATION.md](docs/SEO-MIGRATION.md): moving nyxsec.dev to getnyx.io
- [ROLLBACK.md](docs/ROLLBACK.md), [COSTS.md](docs/COSTS.md)
- [CHECKLIST.md](docs/CHECKLIST.md), [DECISIONS.md](docs/DECISIONS.md)

## Licence

Not chosen yet for the site code (see [DECISIONS.md](docs/DECISIONS.md)). Docs content synced from Nyx (GPL-3.0-or-later) and Nyctos
(AGPL-3.0-or-later) keeps its upstream licence.
