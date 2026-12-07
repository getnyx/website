import type { APIContext } from "astro";
export function GET({ site }: APIContext) {
  const base = site!.toString().replace(/\/$/, "");
  return new Response(`User-agent: *\nAllow: /\nDisallow: /404\n\nSitemap: ${base}/sitemap-index.xml\n`, { headers: { "content-type": "text/plain; charset=utf-8" } });
}
