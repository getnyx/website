# Costs

Prices are from Cloudflare's and GitHub's pricing pages as read on
2026-12-07. Check them again before relying on this.

## Expected bill: $0

Everything runs on Cloudflare's free plan. No Workers Paid, Containers or R2
subscription is needed.

| Item | What we use | Free allowance |
|---|---|---|
| Static sites (marketing, benchmark, demo landing page, Nyx's UI files) | every page view | Static asset requests are free and unlimited |
| API Worker and demo Worker | demo config, job status, SSE, the demo's `/api` answers, cron every 5 min | 100,000 requests a day across the account, 10 ms CPU per request |
| D1 | jobs, events, rate limits, and each demo scan's snapshot | 5 million rows read and 100,000 written a day, 500 MB per database, 5 GB in all |
| Turnstile | public scans | Unlimited challenges, up to 20 widgets |
| GitHub Actions | CI, benchmarks, demo scans | Free and unlimited on standard runners in public repositories; 2,000 minutes a month for private repositories on GitHub Free |

Not included: the getnyx.io and nyxsec.dev domain renewals at the registrar.

## Limits to watch

- **Snapshot storage.** A demo scan's snapshot is at most 24 MB and usually far
  less (a small repository is under 200 KB). The API keeps snapshots for
  `SNAPSHOT_DAYS` (30) and deletes the oldest once they pass 350 MB in total,
  well under D1's 500 MB. A pruned scan simply runs again when someone asks.
- **Actions minutes.** getnyx/benchmarks is private today, so each demo scan and
  benchmark run uses the account's included minutes; once they are gone, runs
  wait until the next month. Making the repository public removes the limit.
  The caps (`SCANS_PER_IP_PER_HOUR=3`, `SCANS_PER_DAY=50`, cache for 168 hours)
  bound demo use, and `LIVE_SCANS=disabled` switches scanning off at once.
- **CPU per request.** The free plan allows 10 ms of CPU per request. The demo
  filters and sorts a scan's findings in the Worker; on a scan with thousands of
  findings the first list request can come close, later ones reuse what the
  Worker already parsed.
- **A traffic spike**, for example from scraping `/api/scans/*`. The static
  pages never touch the API, so the worst case is the Workers hitting the free
  daily request cap and returning errors until midnight UTC, not a bill.

The benchmark endpoints under `/api/benchmarks` need an R2 bucket. Nothing on
the sites uses them, so they answer 503 until one is bound.

## Sources

- https://developers.cloudflare.com/workers/platform/pricing/
- https://developers.cloudflare.com/workers/platform/limits/
- https://developers.cloudflare.com/d1/platform/limits/
- https://developers.cloudflare.com/turnstile/plans/
- https://docs.github.com/en/billing/concepts/product-billing/github-actions
