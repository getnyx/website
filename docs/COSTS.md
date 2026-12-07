# Costs

Prices are from Cloudflare's and GitHub's pricing pages as read on
2026-12-07. Check them again before relying on this.

## Expected bill: $0 to $5 a month

| Item | What we use | Free allowance | Paid rate |
|---|---|---|---|
| Static sites (3 Workers with assets) | every page view | Static asset requests are free and unlimited | same |
| API Worker | demo config, job status, SSE, contact form, cron every 5 min | 100,000 requests a day, 10 ms CPU per request | Workers Paid: $5/month minimum, 10 million requests and 30 million CPU ms included, then $0.30 per million requests and $0.02 per million CPU ms |
| D1 | jobs, events, rate limits, contact requests | 5 million rows read and 100,000 written a day, 5 GB | Paid: 25 billion reads and 50 million writes a month included |
| R2 | benchmark bundles and demo results, a few MB | 10 GB-month, 1 million Class A and 10 million Class B operations a month, egress free | $0.015/GB-month, $4.50 per million Class A, $0.36 per million Class B |
| Turnstile | contact form, public scans | Free plan: unlimited challenges, up to 20 widgets | — |
| GitHub Actions | CI, benchmarks, demo scans | Standard GitHub-hosted runners are free in public repositories | — |

Everything fits in the free allowances at the traffic a project site gets. The
one reason to pay $5 a month for Workers Paid is operational, not volume: D1
Time Travel keeps 30 days of history on Paid against 7 on Free, and the CPU limit
per request is higher.

Not included: the getnyx.io and nyxsec.dev domain renewals at the registrar.

## What could raise it

- **Public live scans.** Each scan is a GitHub Actions run in the public
  getnyx/benchmarks repo, so it does not cost money, but it does use the
  organization's concurrency and could crowd out benchmark runs. The caps
  (`SCANS_PER_IP_PER_HOUR=3`, `SCANS_PER_DAY=50`, cache for 168 hours) bound it,
  and live scans ship switched off.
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
- https://developers.cloudflare.com/d1/reference/time-travel/
- https://docs.github.com/en/billing/concepts/product-billing/github-actions
