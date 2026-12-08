// Same name as the other two sites' sitemap index, so one URL pattern works everywhere.
const site = import.meta.env.SITE.replace(/\/$/, "");
export function GET() {
  return new Response(`<?xml version="1.0" encoding="UTF-8"?>\n<sitemapindex xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><sitemap><loc>${site}/sitemap.xml</loc></sitemap></sitemapindex>\n`, { headers: { "content-type": "application/xml; charset=utf-8" } });
}
