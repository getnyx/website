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

The demo needs three things running: the API, the dev scanner, and the demo
worker.

```sh
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm --filter @getnyx/api seed:local    # creates or migrates the local D1
pnpm dev:api                            # http://localhost:8787

pnpm dev:scanner                        # http://127.0.0.1:8790, runs nyx serve on 9750
# or, with a Nyx you built: NYX_BIN=../nyx/target/release/nyx pnpm dev:scanner

pnpm dev:demo                           # builds, then http://localhost:4323
```

Stop any `nyx serve` you started yourself on port 9750 first. The dev scanner
runs its own there.

In development the API runs in public mode with the `fixture` provider, so:

- The spam check uses Cloudflare's Turnstile test keys, which always pass.
- The API still asks GitHub's API whether the repository is public and which
  commit to scan. Without `GITHUB_TOKEN` in `.dev.vars` that is limited to 60
  requests an hour per IP address.
- No workflow is dispatched. The fixture provider marks the job finished at
  once, and the page goes to `/s/<id>`.
- There are no containers locally. The demo worker asks the dev scanner
  (`DEV_SCANNER_URL` in `apps/demo/wrangler.jsonc`) to serve that scan. The
  dev scanner downloads the repository at that commit into
  `~/.cache/getnyx-demo-dev`, restarts `nyx serve` on it on port 9750
  (`NYX_SERVE_ORIGIN`), and starts a deep scan with dynamic verification off,
  the same request the production scan sends. Nyx opens as soon as the scan
  has started, so you watch it run. Opening the same repository and commit
  again reuses that `nyx serve` without scanning again.

So locally you see the real flow, the real Nyx UI and the repository you
asked for. The scan runs on your machine instead of in GitHub Actions. The parts that only run in
production are the `demo-scan.yml` workflow, the signed callback with the
bundle upload, and the container in `apps/demo/container/`, which can be built
on its own with `docker build apps/demo/container`.

## Ports

| Port | What |
|---|---|
| 4321 | marketing |
| 4322 | benchmark |
| 4323 | demo worker |
| 8787 | API |
| 8790 | dev scanner (`pnpm dev:scanner`) |
| 9750 | `nyx serve` shown by the local demo, run by the dev scanner |

The Playwright end-to-end tests start their own servers on 8781 to 8783.
