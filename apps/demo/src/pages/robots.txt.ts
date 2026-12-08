const site = import.meta.env.SITE.replace(/\/$/, "");
export function GET() {
  return new Response(`User-agent: *\nAllow: /$\nDisallow: /s/\nDisallow: /_demo/\n\nSitemap: ${site}/sitemap-index.xml\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
