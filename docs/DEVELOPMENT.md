# Development

Node 22 and pnpm 10. Everything runs on your machine; nothing talks to
Cloudflare.

## Static sites

```sh
pnpm install
pnpm dev:marketing      # http://localhost:4321
pnpm dev:benchmark      # http://localhost:4322
```

The benchmark site reads `data/benchmarks/`. To refresh it from a local
checkout of getnyx/benchmarks:

```sh
BENCHMARKS_REPO=../benchmarks pnpm sync:benchmarks
```

## Demo

The demo needs two things running: the API and the demo worker. Scans run in
GitHub Actions, as in production, so the API needs a GitHub token.

```sh
cp apps/api/.dev.vars.example apps/api/.dev.vars
# then set GITHUB_TOKEN in apps/api/.dev.vars: a fine-grained token for
# getnyx/benchmarks with "Actions: read and write"
pnpm --filter @getnyx/api seed:local    # creates or migrates the local D1
pnpm dev:api                            # http://localhost:8787
pnpm dev:demo                           # builds, then http://localhost:4323
```

In development the API runs in public mode, so:

- The spam check uses Cloudflare's Turnstile test keys, which always pass.
- Each Scan dispatches `demo-scan.yml` on getnyx/benchmarks, which downloads
  the repository at that commit, runs a deep `nyx serve` scan with dynamic
  verification off, and uploads a snapshot of every answer Nyx's UI can ask
  for. It counts against the account's Actions minutes like any other run.
- The API polls the run, downloads the snapshot artifact with the same token
  and keeps it in the local D1. The demo worker then serves Nyx's own UI
  (`apps/demo/public/nyx-ui/`) and answers its `/api` requests from the
  snapshot.

Without a token, scanning shows as off. Set `DEMO_PROVIDER=fixture` in
`.dev.vars` to work offline: each scan then "finishes" at once with nothing to
open, which is enough for the landing page and the waiting page.

Nyx's UI files come from a release binary. After changing `NYX_VERSION` in
`demo-scan.yml`, copy the matching UI and add its version to `UI_VERSIONS` in
`apps/demo/worker/index.ts`:

```sh
node apps/demo/scripts/vendor-nyx-ui.mjs --nyx /path/to/nyx
```

## Ports

| Port | What |
|---|---|
| 4321 | marketing |
| 4322 | benchmark |
| 4323 | demo worker |
| 8787 | API |

The Playwright end-to-end tests start their own servers on 8781 to 8783.
