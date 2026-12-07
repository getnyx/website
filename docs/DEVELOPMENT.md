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

The demo needs three things running: the API, a `nyx serve`, and the demo
worker.

```sh
cp apps/api/.dev.vars.example apps/api/.dev.vars
pnpm --filter @getnyx/api seed:local    # creates or migrates the local D1
pnpm dev:api                            # http://localhost:8787

nyx serve ../some-repo --port 9750 --no-browser

pnpm dev:demo                           # builds, then http://localhost:4323
```

In development the API runs with `LIVE_SCANS=authorized-only` and the
`fixture` provider, so:

- The landing page asks for a maintainer token. Use `ADMIN_TOKEN` from
  `apps/api/.dev.vars` (`local-dev-admin` in the example file).
- The API still asks GitHub's API whether the repository is public and which
  commit to scan. Without `GITHUB_TOKEN` in `.dev.vars` that is limited to 60
  requests an hour per IP address.
- No workflow is dispatched. The fixture provider marks the job finished at
  once, and the page goes to `/s/<id>`.
- There are no containers locally. Whatever scan you open, the demo worker
  shows the `nyx serve` on port 9750 (`NYX_SERVE_ORIGIN` in
  `apps/demo/wrangler.jsonc`), and its bar says so.

So locally you see the real flow and the real Nyx UI, but not the scan you
asked for. The parts that only run in production are the `demo-scan.yml`
workflow, the signed callback with the bundle upload, and the container in
`apps/demo/container/`, which can be built on its own with
`docker build apps/demo/container`.

## Ports

| Port | What |
|---|---|
| 4321 | marketing |
| 4322 | benchmark |
| 4323 | demo worker |
| 8787 | API |
| 9750 | `nyx serve` shown by the local demo |

The Playwright end-to-end tests start their own servers on 8781 to 8783.
