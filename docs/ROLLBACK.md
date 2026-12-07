# Rollback

Every app is a separate Worker, so each can be rolled back on its own.

## Static sites and the API

Cloudflare keeps previous versions of each Worker.

```sh
cd apps/<app>
pnpm exec wrangler deployments list --env production
pnpm exec wrangler rollback <version-id> --env production
```

The dashboard does the same: Workers & Pages → the worker → Deployments →
Rollback. Rollback is instant and does not rebuild anything.

Alternatively, revert the commit on `main` and run the deploy workflow again.

## Live scans misbehaving

Do not roll back; switch them off. In the Cloudflare dashboard set the
`getnyx-api` variable `LIVE_SCANS` to `disabled` (takes effect immediately),
then make the same change in `apps/api/wrangler.jsonc` so the next deploy keeps
it. Scans that already finished still open. To stop scans already queued, disable
`demo-scan.yml` in getnyx/benchmarks (Actions → demo-scan → Disable workflow).

## Database

D1 migrations only add; there is no down migration. D1 Time Travel restores a
database to any minute in the last 7 days on the free plan (30 on Workers Paid).
A restore overwrites the database in place:

```sh
pnpm exec wrangler d1 time-travel info getnyx-production
pnpm exec wrangler d1 time-travel restore getnyx-production --timestamp=<unix-timestamp>
```

## Benchmark data

Revert the sync pull request and redeploy the benchmark and marketing sites.
Results in getnyx/benchmarks are never rewritten; a bad run is removed by a
commit that drops it from `results/index.json`.

## nyxsec.dev redirects

1. Workers & Pages → `nyxsec-redirects` → Settings → remove both routes (or
   delete the worker).
2. Re-attach `nyxsec.dev` and `www.nyxsec.dev` as custom domains to the old
   Pages project.
3. If the Search Console change of address was already submitted, cancel it in
   the nyxsec.dev property's settings.
