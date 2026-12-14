// Static checks over built sites: every indexable page has a unique title and
// description, self-canonical URL, matching previews and WebPage data, one h1,
// and matching sitemap entry. Internal links and assets must resolve. Pages across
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
const preview = process.env.TARGET_ENV === "preview";
if (preview) {
  for (const app of Object.keys(APPS)) {
    const override = process.env[`PUBLIC_${app.toUpperCase()}_URL`];
    if (override) APPS[app] = override.replace(/\/$/, "");
  }
}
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

// Astro writes one double-quoted tag per value. Read attributes independently
// so the order of attributes and the placement of whitespace do not matter.
function checkHead(app, rel, head, url, noindex, built) {
  const fail = (msg) => warn(app, rel, msg);
  const one = (key, values) => {
    if (values.length !== 1 || !values[0]?.trim()) {
      fail("expected one nonempty " + key);
      return "";
    }
    return decode(values[0]);
  };
  const tags = head.match(/<meta\b[^>]*>/gi) ?? [];
  const meta = (key, expected) => {
    const by = key.startsWith("og:") ? "property" : "name";
    const value = one(key, tags.filter((t) => attr(t, by) === key).map((t) => attr(t, "content")));
    if (expected !== undefined && value !== expected) fail(key + " should be " + expected);
    return value;
  };
  const title = one("title", [...head.matchAll(/<title>([^<]*)<\/title>/gi)].map((m) => m[1]));
  const desc = meta("description");
  const links = head.match(/<link\b[^>]*>/gi) ?? [];
  const link = (rel) => one(rel, links.filter((t) => attr(t, "rel") === rel).map((t) => attr(t, "href")));
  if (link("canonical") !== url) fail("canonical should be " + url);
  if (link("sitemap") !== APPS[app] + "/sitemap-index.xml") fail("wrong sitemap link");
  const robots = meta("robots").toLowerCase().split(/[\s,]+/);
  if ((noindex || preview) && !robots.includes("noindex")) fail("expected noindex");
  if (!noindex && !preview) {
    if (!robots.includes("max-image-preview:large")) fail("missing max-image-preview:large");
    if (tags.some((t) => /^(robots|googlebot|bingbot)$/i.test(attr(t, "name")) && /\b(noindex|none)\b/i.test(attr(t, "content")))) {
      fail("robots metadata blocks indexing");
    }
  }

  const image = meta("og:image");
  const alt = meta("og:image:alt");
  meta("og:type");
  meta("og:site_name");
  meta("og:url", url);
  meta("og:title", title);
  meta("og:description", desc);
  meta("og:image:secure_url", image);
  meta("twitter:card", "summary_large_image");
  meta("twitter:title", title);
  meta("twitter:description", desc);
  meta("twitter:image", image);
  meta("twitter:image:alt", alt);

  const origin = APPS[app];
  const card = cards[app];
  const path = image.split(/[?#]/)[0].slice(origin.length + 1);
  const format = path.match(/\.(png|jpe?g|webp)$/i)?.[1].toLowerCase();
  if (!image.startsWith(origin + "/") || !built.has(path) || !format) fail("missing or invalid preview image " + image);
  meta("og:image:type", "image/" + (format === "jpg" ? "jpeg" : format));
  if (path === "og/default.png" || app !== "marketing" || !rel.startsWith("blog/")) {
    if (image !== origin + card.path || alt !== card.alt) fail("wrong share card or alt text");
    meta("og:image:width", "1200");
    meta("og:image:height", "630");
  } else {
    for (const key of ["og:image:width", "og:image:height"]) {
      if (!/^[1-9]\d*$/.test(meta(key))) fail("invalid " + key);
    }
  }
  return { title, desc, image };
}

// Compare against URLs derived from built HTML, independent of the metadata.
// Membership here proves that a URL resolves to an indexable file.
function checkDiscovery(app, dist, built, pages) {
  const origin = APPS[app];
  const read = (file) => {
    if (built.has(file)) return readFileSync(join(dist, file), "utf8");
    warn(app, file, "missing");
    return "";
  };
  const summaries = app === "marketing" ? ["llms.txt", "llms-full.txt"] : ["llms.txt"];
  for (const file of summaries) {
    const text = read(file);
    if (!text.startsWith("# ")) warn(app, file, "missing summary heading");
    if (file === "llms-full.txt") continue;
    for (const [, href] of text.matchAll(/\]\((https?:\/\/[^)\s]+)\)/g)) {
      if (!href.startsWith(origin + "/")) continue;
      const url = new URL(href);
      const path = url.pathname;
      if (app === "demo" && path === "/ledger-service") continue;
      if (!pages.has(origin + path) && !built.has(path.slice(1))) warn(app, file, "unresolved link " + href);
    }
  }
  const robots = read("robots.txt");
  const maps = [...robots.matchAll(/^[ \t]*Sitemap:[ \t]*(\S+)/gim)].map((m) => m[1]);
  if (maps.length !== 1 || maps[0] !== origin + "/sitemap-index.xml") warn(app, "robots.txt", "wrong or missing sitemap");
  const exclusions = app === "demo" ? ["/s/", "/_demo/"] : ["/404"];
  for (const [, path] of robots.matchAll(/^[ \t]*Disallow:[ \t]*(\S+)/gim)) {
    if (!exclusions.includes(path)) warn(app, "robots.txt", "unexpected Disallow: " + path);
  }
  if (!preview && (app !== "demo" || built.has("_headers")) && /^\s*X-Robots-Tag:.*\b(noindex|none)\b/im.test(read("_headers"))) warn(app, "_headers", "check robots restrictions");

  const locs = (file) => [...read(file).matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => decode(m[1].trim()));
  const missing = new Set(pages);
  for (const map of locs("sitemap-index.xml")) {
    if (!map.startsWith(origin + "/") || !map.endsWith(".xml")) {
      warn(app, "sitemap-index.xml", "invalid sitemap " + map);
      continue;
    }
    const file = map.slice(origin.length + 1);
    for (const url of locs(file)) {
      if (!missing.delete(url)) warn(app, file, "unexpected or duplicate URL " + url);
    }
  }
  for (const url of missing) warn(app, "sitemap-index.xml", "missing " + url);

  if (app === "marketing") {
    const posts = new Set([...pages].filter((url) => url.startsWith(origin + "/blog/")));
    for (const [, item] of read("rss.xml").matchAll(/<item>([\s\S]*?)<\/item>/g)) {
      const url = decode(item.match(/<link>([^<]*)<\/link>/)?.[1] ?? "");
      const guid = decode(item.match(/<guid\b[^>]*>([^<]*)<\/guid>/)?.[1] ?? "");
      if (guid !== url + "/") warn(app, "rss.xml", "unexpected change to the feed identifier for " + url);
      if (!posts.delete(url)) warn(app, "rss.xml", "expected a unique canonical blog link, got " + url);
    }
    for (const url of posts) warn(app, "rss.xml", "missing " + url);
  }
}

for (const [app, origin] of Object.entries(APPS)) {
  if (only.length && !only.includes(app)) continue;
  const dist = join("apps", app, "dist");
  if (!existsSync(dist)) {
    warn(app, "", "no dist/ (build first)");
    continue;
  }
  const files = walk(dist);
  const built = new Set(files.map((f) => relative(dist, f)));
  const pages = new Set();
  for (const need of ["index.html", "404.html"]) if (!built.has(need)) warn(app, need, "missing");
  const card = cards[app];
  const png = built.has("og/default.png") ? readFileSync(join(dist, "og/default.png")) : Buffer.alloc(0);
  const digest = createHash("sha256").update(png).digest("hex").slice(0, 12);
  if (png.length < 24 || card.path !== "/og/default.png?v=" + digest || png.readUInt32BE(16) !== 1200 || png.readUInt32BE(20) !== 630) {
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
    if (rel === "index.html" && (app === "marketing" || app === "benchmark")) {
      const run = attr(s, "data-benchmark-run");
      const standing = s.match(/<[^>]*\sdata-benchmark-standing\b[^>]*>(\d+ of \d+)<\//)?.[1];
      if (!run || !standing) warn(app, rel, "missing benchmark run or headline");
      benchmarks.set(app, {run, standing});
    }
    const noindex = rel === "404.html" || (app === "demo" && rel === "starting.html");
    const url = origin + (rel === "index.html" ? "/" : "/" + rel.slice(0, -5));
    const head = s.match(/<head\b[^>]*>([\s\S]*?)<\/head>/i)?.[1] ?? "";
    const { title, desc, image } = checkHead(app, rel, head, url, noindex, built);
    if (!noindex) {
      pages.add(url);
      titles.set(title, [...(titles.get(title) ?? []), rel]);
      descs.set(desc, [...(descs.get(desc) ?? []), rel]);
    }
    if (desc.length < 50 || desc.length > 200) warn(app, rel, `description is ${desc.length} characters`);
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
    const webPages = [];
    for (const ld of s.matchAll(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/g)) {
      try {
        const data = JSON.parse(ld[1]);
        if (data?.["@type"] === "WebPage") webPages.push(data);
      } catch {
        warn(app, rel, "invalid JSON-LD");
      }
    }
    if (!noindex && (webPages.length !== 1 || webPages[0].url !== url || webPages[0].primaryImageOfPage?.url !== image)) {
      warn(app, rel, "expected one WebPage with matching canonical URL and preview image");
    }
  }
  for (const [t, where] of titles) if (where.length > 1) warn(app, where.join(", "), `duplicate title "${t}"`);
  for (const [d, where] of descs) if (where.length > 1) warn(app, where.join(", "), `duplicate description "${d.slice(0, 60)}…"`);
  checkDiscovery(app, dist, built, pages);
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
