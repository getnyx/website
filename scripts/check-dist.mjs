// Static checks over built sites: every indexable page has a unique title and
// description, one canonical URL on the right host, one h1, alt text on images,
// and every internal link and asset resolves to a built file. All pages across
// the selected apps must share the same site footer.
//   node scripts/check-dist.mjs            (all apps)
//   node scripts/check-dist.mjs marketing  (one app)
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import { join, relative } from "node:path";
import { createHash } from "node:crypto";
import cards from "../packages/ui/src/assets/share-cards.json" with { type: "json" };

const APPS = {
  marketing: "https://getnyx.io",
  benchmark: "https://benchmark.getnyx.io",
  demo: "https://demo.getnyx.io",
};
const only = process.argv.slice(2);
const problems = [];
const warn = (app, file, msg) => problems.push(`${app}/${file}: ${msg}`);
let siteFooter;
const benchmarks = new Map();
const source = process.env.BENCHMARK_RESULTS_DIR || "data/benchmarks";

function walk(dir) {
  return readdirSync(dir).flatMap((f) => {
    const p = join(dir, f);
    return statSync(p).isDirectory() ? walk(p) : [p];
  });
}

const attr = (tag, name) => tag.match(new RegExp(`\\s${name}="([^"]*)"`, "i"))?.[1] ?? null;
const decode = (s) => s.replace(/&amp;/g, "&").replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, "<").replace(/&gt;/g, ">");

for (const [app, origin] of Object.entries(APPS)) {
  if (only.length && !only.includes(app)) continue;
  const dist = join("apps", app, "dist");
  if (!existsSync(dist)) {
    warn(app, "", "no dist/ (build first)");
    continue;
  }
  const files = walk(dist);
  const card = cards[app];
  const png = readFileSync(join(dist, "og/default.png"));
  const digest = createHash("sha256").update(png).digest("hex").slice(0, 12);
  if (card.path !== "/og/default.png?v=" + digest || png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) {
    warn(app, "og/default.png", "share image changed. Run node scripts/make-og.mjs to regenerate the cards.");
  }
  // Cloudflare Pages refuses any single file over 25 MiB.
  for (const f of files) {
    const size = statSync(f).size;
    if (size > 25 * 1024 * 1024) warn(app, relative(dist, f), `${(size / 1048576).toFixed(1)} MiB is over the 25 MiB file limit`);
  }
  // Nyx's own UI (apps/demo/public/nyx-ui/) is copied from a release as is and
  // served by the demo worker under the site root, so its pages are not checked.
  const html = files.filter((f) => f.endsWith(".html") && !relative(dist, f).startsWith("nyx-ui/"));
  const titles = new Map();
  const descs = new Map();
  // Paths answered by the demo's worker rather than a file (apps/demo/worker/index.ts).
  const routed = app === "demo" ? new Set(["/new", "/ledger-service"]) : new Set();
  const resolves = (path) => {
    const clean = decodeURIComponent(path.split(/[?#]/)[0]);
    if (routed.has(clean)) return true;
    if (clean === "/" || clean === "") return existsSync(join(dist, "index.html"));
    const p = join(dist, clean);
    return existsSync(p) && statSync(p).isFile() ? true : existsSync(p + ".html") || existsSync(join(p, "index.html"));
  };
  for (const file of html) {
    const rel = relative(dist, file);
    const s = readFileSync(file, "utf8");
    if (rel === "index.html") {
      for (const tag of ["og:image", "twitter:image"]) {
        if (!s.includes(`"${tag}" content="${origin}${card.path}"`) || !s.includes(`"${tag}:alt" content="${card.alt}"`)) {
          warn(app, rel, `wrong ${tag} card or alt text`);
        }
      }
    }
    if (rel === "index.html" && (app === "marketing" || app === "benchmark")) {
      const run = attr(s, "data-benchmark-run");
      const standing = s.match(/<[^>]*\sdata-benchmark-standing\b[^>]*>(\d+ of \d+)<\//)?.[1];
      if (!run || !standing) warn(app, rel, "missing benchmark run or headline");
      benchmarks.set(app, {run, standing});
    }
    const noindex = /<meta name="robots" content="noindex"/.test(s);
    const title = s.match(/<title>([^<]*)<\/title>/)?.[1];
    const desc = s.match(/<meta name="description" content="([^"]*)"/)?.[1];
    const canon = s.match(/<link rel="canonical" href="([^"]*)"/)?.[1];
    if (!title) warn(app, rel, "missing <title>");
    else if (!noindex) titles.set(title, [...(titles.get(title) ?? []), rel]);
    if (!desc) warn(app, rel, "missing meta description");
    else {
      if (!noindex) descs.set(desc, [...(descs.get(desc) ?? []), rel]);
      if (desc.length < 50 || desc.length > 200) warn(app, rel, `description is ${desc.length} characters`);
    }
    if (!canon) warn(app, rel, "missing canonical");
    else if (!canon.startsWith(origin + "/")) warn(app, rel, `canonical ${canon} is not on ${origin}`);
    if (!/<html lang="/.test(s)) warn(app, rel, "missing lang");
    const h1 = (s.match(/<h1[\s>]/g) ?? []).length;
    if (h1 !== 1) warn(app, rel, `${h1} h1 elements`);
    const footers = s.match(/<footer\b[^>]*\sdata-site-footer(?=[\s=>])[^>]*>[\s\S]*?<\/footer>/g) ?? [];
    if (footers.length !== 1) warn(app, rel, `${footers.length} site footers`);
    else if (!siteFooter) siteFooter = { html: footers[0], page: `${app}/${rel}` };
    else if (footers[0] !== siteFooter.html) warn(app, rel, `site footer differs from ${siteFooter.page}`);
    for (const img of s.match(/<img\b[^>]*>/g) ?? []) if (!/\salt(=|\s|>|\/)/i.test(img)) warn(app, rel, `image without alt: ${img.slice(0, 80)}`);
    for (const m of s.matchAll(/\s(?:href|src)="([^"]+)"/g)) {
      const url = decode(m[1]);
      if (url.startsWith("#") || /^(mailto:|data:|javascript:)/.test(url)) continue;
      let path = null;
      if (url.startsWith("/") && !url.startsWith("//")) path = url;
      else if (url.startsWith(origin + "/") || url === origin) path = url.slice(origin.length) || "/";
      if (path === null) continue;
      if (path.startsWith("/pagefind/") || path.startsWith("/_astro/") && path.endsWith(".js")) {
        if (!resolves(path)) warn(app, rel, `missing script ${path}`);
        continue;
      }
      if (!resolves(path)) warn(app, rel, `broken internal link ${url}`);
    }
    for (const ld of s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      try {
        JSON.parse(ld[1]);
      } catch {
        warn(app, rel, "invalid JSON-LD");
      }
    }
  }
  for (const [t, where] of titles) if (where.length > 1) warn(app, where.join(", "), `duplicate title "${t}"`);
  for (const [d, where] of descs) if (where.length > 1) warn(app, where.join(", "), `duplicate description "${d.slice(0, 60)}…"`);
  // The demo is one page plus scans opened in Nyx; it has no sitemap.
  for (const need of app === "demo" ? ["robots.txt", "404.html"] : ["robots.txt", "sitemap-index.xml", "404.html"]) if (!existsSync(join(dist, need))) warn(app, need, "missing");
  console.log(`${app}: checked ${html.length} pages`);
}

if (benchmarks.size === 2) {
  const home = benchmarks.get("marketing");
  const board = benchmarks.get("benchmark");
  const newest = JSON.parse(readFileSync(join(source, "index.json"), "utf8")).runs[0]?.run_id;
  if (home.run !== newest || board.run !== newest) {
    warn("benchmark", "index.html", "outdated benchmark snapshot. Rebuild both sites from the current index.");
  }
  if (home.run !== board.run || home.standing !== board.standing) {
    warn("marketing", "index.html", "benchmark result differs from the leaderboard. Rebuild both sites from the same index.");
  }
}

if (problems.length) {
  console.error(problems.join("\n"));
  console.error(`\n${problems.length} problem(s)`);
  process.exit(1);
}
console.log("no problems");
