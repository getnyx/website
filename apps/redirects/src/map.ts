/**
 * nyxsec.dev → getnyx.io redirect map. Every URL the old site published (its
 * sitemap, its own _redirects and its HTML files) maps to the equivalent page,
 * so search engines move rankings across with one 301 hop and no chains.
 */
export const TARGET = "https://getnyx.io";

/** Pages the old docs served at /docs/<page> before docs were split by product. */
const LEGACY_NYX_DOCS = new Set([
  "quickstart", "installation", "cli", "serve", "dynamic", "configuration", "output", "language-maturity",
  "rules", "auth", "how-it-works", "advanced-analysis", "detectors", "detectors/patterns", "detectors/cfg",
  "detectors/state", "detectors/taint", "roadmap", "changelog",
]);

const EXACT: Record<string, string> = {
  "/": "/",
  "/scanner": "/",
  "/agent": "/nyctos",
  "/news": "/blog",
  "/news/feed.xml": "/rss.xml",
  "/sitemap.xml": "/sitemap-index.xml",
  "/docs": "/docs",
  "/docs/nyx": "/docs/nyx",
  "/docs/agent": "/docs/nyctos",
  "/docs/nyx-agent": "/docs/nyctos",
  "/llms.txt": "/llms.txt",
  "/llms-full.txt": "/llms-full.txt",
  "/og-image.png": "/og/default.png",
  "/og-image.svg": "/og/default.png",
  "/humans.txt": "/",
  "/manifest.json": "/",
};

/** Canonical form of an old path: no index.html, no .html, no trailing slash. */
export function normalizePath(pathname: string): string {
  let p = pathname.replace(/\/{2,}/g, "/");
  p = p.replace(/\/index(\.html)?$/, "/");
  p = p.replace(/\.html$/, "");
  if (p.length > 1) p = p.replace(/\/+$/, "");
  return p || "/";
}

/** New path on getnyx.io for an old nyxsec.dev path. Unknown paths keep their path (the new site's 404 helps from there). */
export function mapPath(pathname: string): string {
  const raw = pathname;
  // Asset files keep their extension; only page paths are normalized.
  if (/^\/docs\/(assets)\//.test(raw)) return raw.replace(/^\/docs\/assets\//, "/docs/nyx/assets/");
  if (/^\/docs\/nyx\/assets\//.test(raw)) return raw;
  if (/^\/docs\/agent\/assets\//.test(raw)) return raw.replace(/^\/docs\/agent\//, "/docs/nyctos/");
  const p = normalizePath(raw);
  if (EXACT[p]) return EXACT[p]!;
  let m: RegExpMatchArray | null;
  if ((m = p.match(/^\/news\/([a-z0-9-]+)$/))) return `/blog/${m[1]}`;
  if ((m = p.match(/^\/docs\/nyx\/(.+)$/))) return `/docs/nyx/${m[1]}`;
  if ((m = p.match(/^\/docs\/agent\/(.+)$/))) return `/docs/nyctos/${m[1]}`;
  if ((m = p.match(/^\/docs\/(.+)$/)) && LEGACY_NYX_DOCS.has(m[1]!)) return `/docs/nyx/${m[1]}`;
  return p;
}

export function redirectUrl(input: string | URL): string {
  const u = typeof input === "string" ? new URL(input) : input;
  return TARGET + mapPath(u.pathname) + u.search;
}
