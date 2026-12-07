# Moving nyxsec.dev to getnyx.io

Goal: every URL nyxsec.dev ever published answers with a single 301 to the
matching getnyx.io page, so search engines transfer rankings and nobody lands on
a dead link.

## What is already done in this repo

- `apps/redirects` maps every old URL: the 57 sitemap URLs and 57 HTML files of
  the old site are fixtures in `apps/redirects/test/fixtures/`. A test checks
  that each one lands on a page that exists in the new build, in one hop, with
  the query string kept.
- Every getnyx.io page has a self-referencing canonical URL, a sitemap entry
  (except 404), Open Graph tags and JSON-LD. `pnpm check:dist` enforces this.
- The old feed `/news/feed.xml` maps to `/rss.xml`, old `/docs/<page>` URLs map
  to `/docs/nyx/<page>`, `/agent` and `/docs/agent/*` map to `/nyctos` and
  `/docs/nyctos/*`.

## Order of operations

Do not redirect before the new site is live: a redirect to a site that is not
serving yet throws away rankings.

1. **Deploy getnyx.io** (DEPLOYMENT.md steps 1 to 8) and check it.
2. **Verify getnyx.io in Google Search Console** as a Domain property (DNS TXT
   record through Cloudflare). Do the same in Bing Webmaster Tools.
3. **Submit** `https://getnyx.io/sitemap-index.xml` in both.
4. **Make sure nyxsec.dev is verified** in Search Console as a Domain property
   too. The Change of Address tool needs both properties verified by the same
   account.
5. **Detach the old site.** In the Cloudflare dashboard, remove the `nyxsec.dev`
   and `www.nyxsec.dev` custom domains from the old Pages project, so the
   redirect worker's routes are the only thing serving those hostnames. Keep the
   Pages project itself for a quick rollback.
6. **Deploy the redirect worker** at once: Actions → deploy-redirects, type the
   confirmation, approve. The workflow refuses to run unless getnyx.io answers
   200 on its main pages.
7. **Spot-check** a few old URLs:

   ```sh
   for p in / /scanner /agent /news /news/feed.xml /docs/quickstart /docs/agent/triggers /does-not-exist; do
     curl -s -o /dev/null -w "%{http_code} %{redirect_url}  $p\n" "https://nyxsec.dev$p"
   done
   ```

   Every line should be `301 https://getnyx.io/...`, with no second hop.
8. **Search Console → nyxsec.dev property → Settings → Change of address**,
   choose getnyx.io, run the validation and submit. Bing has the same tool
   under Site Move.
9. **Update links you control**: the Nyx and Nyctos READMEs, `Cargo.toml`
   `homepage` and `documentation` fields, GitHub repository "website" fields,
   package registry pages, social profiles, and the `install.sh` URL if it is
   hosted on nyxsec.dev. Forward `contact@nyxsec.dev` to `contact@getnyx.io` (DECISIONS.md).

## Keep for at least a year

- The `nyxsec.dev` domain registration and the redirect worker. Google
  recommends keeping redirects in place for at least a year; there is no reason
  to remove them sooner.
- The `nyxsec.dev` Search Console property, to watch crawl errors.

## Watch

For the first few weeks, check Search Console for both properties: Pages
(indexing), crawl errors on nyxsec.dev, and that getnyx.io impressions rise as
nyxsec.dev's fall.

## Rolling back

Delete the redirect worker's routes (or the worker) and re-attach the custom
domains to the old Pages project. See ROLLBACK.md.
