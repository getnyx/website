# Costs

Prices are from Cloudflare's and GitHub's pricing pages as read on
2026-12-07. Check them again before relying on this.

## Expected bill: about $5 a month

| Item | What we use | Free allowance | Paid rate |
|---|---|---|---|
| Static sites (marketing, benchmark, demo landing page) | every page view | Static asset requests are free and unlimited | same |
| API Worker | demo config, job status, SSE, signed callbacks, cron every 5 min | 100,000 requests a day, 10 ms CPU per request | Workers Paid: $5/month minimum, 10 million requests and 30 million CPU ms included, then $0.30 per million requests and $0.02 per million CPU ms |
| D1 | jobs, events, rate limits | 5 million rows read and 100,000 written a day, 5 GB | Paid: 25 billion reads and 50 million writes a month included |
| R2 | benchmark bundles and each demo scan's packed Nyx state | 10 GB-month, 1 million Class A and 10 million Class B operations a month, egress free | $0.015/GB-month, $4.50 per million Class A, $0.36 per million Class B |
| Turnstile | public scans | Free plan: unlimited challenges, up to 20 widgets | — |
| Containers (demo) | one `standard-1` container (1/2 vCPU, 4 GiB, 8 GB disk) while someone is looking at a scan | None on Free | Workers Paid includes 25 GiB-hours of memory, 375 vCPU-minutes and 200 GB-hours of disk a month, then $0.0000025 per GiB-second, $0.000020 per vCPU-second and $0.00000007 per GB-second |
| GitHub Actions | CI, benchmarks, demo scans | Standard GitHub-hosted runners are free in public repositories | — |

Workers Paid ($5 a month) is required, because the demo runs Nyx in
Containers. Its included memory covers about six hours of one demo container a
month; after that a running container costs roughly $0.04 an hour for memory,
plus the CPU it actually uses. Containers stop after 10 idle minutes, and
`max_instances` in `apps/demo/wrangler.jsonc` caps how many run at once.
Everything else fits in the included usage at the traffic a project site gets.

Not included: the getnyx.io and nyxsec.dev domain renewals at the registrar.

## What could raise it

- **Demo traffic.** Each visitor looking at a different scan keeps its own
  container running. At the production cap of 10 containers running around
  the clock, memory alone would be about $260 a month, so watch the Containers
  usage after scans are switched on and lower `max_instances` if needed.
- **Public live scans.** Each scan is a GitHub Actions run in the public
  getnyx/benchmarks repo, so it does not cost money, but it does use the
  organization's concurrency and could crowd out benchmark runs. The caps
  (`SCANS_PER_IP_PER_HOUR=3`, `SCANS_PER_DAY=50`, cache for 168 hours) bound it,
  and `LIVE_SCANS=disabled` switches scanning off at once.
- **Benchmark runs** are also free in a public repo, but large datasets take
  hours; they are scheduled weekly (stable) and daily (nightly).
- **A traffic spike** on the API, for example from scraping `/api/scans/*`. The
  static sites never touch the API for page views, so the worst case is the API
  hitting the free daily request cap and returning errors until midnight UTC,
  not a bill. On Workers Paid, 10 million requests a month are included.

## Sources

- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/r2/pricing/
- https://developers.cloudflare.com/turnstile/plans/
- https://developers.cloudflare.com/containers/pricing/
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://docs.github.com/en/billing/concepts/product-billing/github-actions
