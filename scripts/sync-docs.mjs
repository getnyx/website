#!/usr/bin/env node
/**
 * Copy the Nyx and Nyctos documentation from their repositories into the
 * marketing site's content collection. The upstream markdown stays canonical;
 * this script only adds frontmatter, resolves mdbook includes, rewrites links
 * to site routes and copies referenced images.
 *
 * Usage:
 *   NYX_REPO=/path/to/nyx NYCTOS_REPO=/path/to/nyctos node scripts/sync-docs.mjs
 *
 * Output (committed, so builds need no network):
 *   apps/marketing/src/content/docs/{nyx,nyctos}/**.md
 *   apps/marketing/public/docs/{nyx,nyctos}/assets/**
 *   apps/marketing/src/content/docs-sources.json   (commit of each source)
 */
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(ROOT, "apps/marketing/src/content/docs");
const PUBLIC = path.join(ROOT, "apps/marketing/public/docs");

const SOURCES = [
  {
    id: "nyx",
    title: "Nyx",
    repoEnv: "NYX_REPO",
    github: "https://github.com/getnyx/nyx",
    docsDir: "docs",
    summary: "docs/SUMMARY.md",
    // Pages published on nyxsec.dev; everything else in docs/ is internal.
    exclude: [],
  },
  {
    id: "nyctos",
    title: "Nyctos",
    repoEnv: "NYCTOS_REPO",
    github: "https://github.com/getnyx/nyctos",
    docsDir: "docs",
    summary: "docs/SUMMARY.md",
    exclude: ["product-reset-plan.md", "binary-target-pentest.md"],
  },
];

function git(repo, ...args) {
  try {
    return execFileSync("git", ["-C", repo, ...args], { encoding: "utf8" }).trim();
  } catch {
    return null;
  }
}

/** Ordered list of {file, title, section} from an mdbook-style SUMMARY.md. */
function readSummary(text) {
  const out = [];
  let section = null;
  for (const line of text.split("\n")) {
    const h = line.match(/^#{1,2}\s+(.+)/);
    if (h && !/^Summary$/i.test(h[1].trim()) && !/docs$/i.test(h[1].trim())) section = h[1].trim();
    const m = line.match(/^\s*-\s+\[([^\]]+)\]\(([^)#]+\.md)\)/);
    if (m) {
      const title = m[1].replace(/\.md$/, "");
      out.push({ file: path.posix.normalize(m[2]), title, section });
    }
  }
  return out;
}

function walk(dir, base = dir) {
  const files = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) files.push(...walk(p, base));
    else files.push(path.relative(base, p).split(path.sep).join("/"));
  }
  return files;
}

function slugFor(rel) {
  let s = rel.replace(/\.md$/, "");
  if (s === "README" || s.endsWith("/README")) s = s.replace(/\/?README$/, "") || "index";
  return s;
}

function firstHeading(md) {
  const m = md.match(/^#\s+(.+)$/m);
  return m ? m[1].replace(/`/g, "").trim() : null;
}

function darkSibling(src, target) {
  const dark = target.replace(/(\.[a-z]+)$/i, "-dark$1");
  if (dark === target) return null;
  const abs = path.resolve(process.env[src.repoEnv] ?? "", src.docsDir, dark);
  return fs.existsSync(abs) ? dark : null;
}

function rewriteLinks(md, src, rel, images, known = new Map()) {
  const dir = path.posix.dirname(rel);
  md = md.replace(/<img\b[^>]*>/g, (tag) => {
    const m = tag.match(/\bsrc="([^"]+)"/);
    if (!m || /^(https?:|data:|\/)/.test(m[1])) return tag;
    const target = path.posix.normalize(path.posix.join(dir, m[1]));
    images.add(target);
    const light = tag.replace(m[0], `src="/docs/${src.id}/${target}"`);
    const dark = darkSibling(src, target);
    if (!dark) return light;
    images.add(dark);
    const themed = (t, cls) => (/\bclass="/.test(t) ? t.replace(/\bclass="/, `class="${cls} `) : t.replace(/^<img\b/, `<img class="${cls}"`));
    return themed(light, "nx-only-light") + themed(tag.replace(m[0], `src="/docs/${src.id}/${dark}"`), "nx-only-dark");
  });
  return md.replace(/(!?)\[([^\]]*)\]\(([^)\s]+)(\s+"[^"]*")?\)/g, (all, bang, text, href, title = "") => {
    if (/^(https?:|mailto:|#)/.test(href)) return all;
    const [p, hash] = href.split("#");
    const target = path.posix.normalize(path.posix.join(dir, p));
    if (bang || /\.(png|jpe?g|gif|svg|webp)$/i.test(p)) {
      images.add(target);
      // A "<name>-dark.<ext>" capture beside the image is shown in dark mode.
      const dark = darkSibling(src, target);
      if (bang && dark) {
        images.add(dark);
        const alt = text.replace(/"/g, "&quot;");
        return (
          `<img src="/docs/${src.id}/${target}" alt="${alt}" class="nx-only-light" loading="lazy">` +
          `<img src="/docs/${src.id}/${dark}" alt="${alt}" class="nx-only-dark" loading="lazy">`
        );
      }
      return `${bang}[${text}](/docs/${src.id}/${target}${hash ? "#" + hash : ""}${title})`;
    }
    if (p.endsWith(".md")) {
      if (target.startsWith("..")) {
        return `[${text}](${src.github}/blob/HEAD/${path.posix.normalize(path.posix.join(src.docsDir, target))})`;
      }
      // Included files (e.g. ../ROADMAP.md) link with the repository's casing; map to the page that exists.
      const slug = known.get(slugFor(target).toLowerCase()) ?? slugFor(target);
      return `[${text}](/docs/${src.id}${slug === "index" ? "" : "/" + slug}${hash ? "#" + hash : ""}${title})`;
    }
    // Any other relative link points into the repository.
    return `[${text}](${src.github}/blob/HEAD/${path.posix.normalize(path.posix.join(src.docsDir, target))}${hash ? "#" + hash : ""}${title})`;
  });
}

function yamlString(s) {
  return JSON.stringify(s ?? "");
}

const manifest = { generated_at: new Date().toISOString(), sources: {} };

for (const src of SOURCES) {
  const repo = process.env[src.repoEnv];
  if (!repo || !fs.existsSync(path.join(repo, src.docsDir))) {
    console.error(`skip ${src.id}: set ${src.repoEnv} to a checkout of ${src.github}`);
    process.exitCode = 1;
    continue;
  }
  const docsRoot = path.join(repo, src.docsDir);
  const summary = readSummary(fs.readFileSync(path.join(repo, src.summary), "utf8"));
  const order = new Map(summary.map((s, i) => [s.file, { ...s, order: i }]));
  const outDir = path.join(OUT, src.id);
  fs.rmSync(outDir, { recursive: true, force: true });
  fs.rmSync(path.join(PUBLIC, src.id), { recursive: true, force: true });
  fs.mkdirSync(outDir, { recursive: true });

  const files = walk(docsRoot);
  const known = new Map(files.filter((f) => f.endsWith(".md")).map((f) => [slugFor(f).toLowerCase(), slugFor(f)]));
  const images = new Set();
  let pages = 0;
  for (const rel of files) {
    const abs = path.join(docsRoot, rel);
    if (!rel.endsWith(".md") || rel === "SUMMARY.md" || src.exclude.includes(rel)) continue;
    let md = fs.readFileSync(abs, "utf8");
    md = md.replace(/\{\{#include\s+([^}]+)\}\}/g, (_, inc) => {
      const p = path.resolve(path.dirname(abs), inc.trim());
      if (!p.startsWith(path.resolve(repo))) throw new Error(`include escapes repo: ${inc}`);
      return fs.readFileSync(p, "utf8");
    });
    const meta = order.get(rel);
    const title = firstHeading(md) || meta?.title || slugFor(rel);
    // The page layout renders the title; drop the duplicate H1.
    md = md.replace(/^#\s+.+\n+/, "");
    md = rewriteLinks(md, src, rel, images, known);
    // Example output copied from a developer's Mac can carry their home
    // directory; publish a generic one instead.
    md = md.replace(/\/Users\/(?!me\/)[A-Za-z0-9._-]+\//g, "/Users/me/");
    const descMatch = md
      .split("\n\n")
      .map((p) => p.trim())
      .find((p) => p && !p.startsWith("#") && !p.startsWith("```") && !p.startsWith("|") && !p.startsWith("-") && !p.startsWith("<") && !p.startsWith("!"));
    const description = (descMatch || `${src.title} documentation: ${title}.`)
      .replace(/\[([^\]]+)\]\([^)]+\)/g, "$1")
      .replace(/[`*_]/g, "")
      .replace(/\s+/g, " ")
      .slice(0, 200);
    const front = [
      "---",
      `title: ${yamlString(title)}`,
      `description: ${yamlString(description)}`,
      `product: ${src.id}`,
      `section: ${yamlString(meta?.section || "Reference")}`,
      `order: ${meta ? meta.order : 1000}`,
      `source: ${yamlString(`${src.github}/blob/HEAD/${src.docsDir}/${rel}`)}`,
      "---",
      "",
    ].join("\n");
    const dst = path.join(outDir, slugFor(rel) + ".md");
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.writeFileSync(dst, front + md);
    pages++;
  }
  // Copy only the images the pages reference (docs/assets may be a symlink into the repo).
  for (const t of images) {
    const abs = path.resolve(docsRoot, t);
    if (!abs.startsWith(path.resolve(repo) + path.sep) || !fs.existsSync(abs)) {
      console.warn(`${src.id}: missing image ${t}`);
      continue;
    }
    const dst = path.join(PUBLIC, src.id, t);
    fs.mkdirSync(path.dirname(dst), { recursive: true });
    fs.copyFileSync(abs, dst);
  }
  manifest.sources[src.id] = { repository: src.github, commit: git(repo, "rev-parse", "HEAD"), pages };
  console.log(`${src.id}: ${pages} pages from ${manifest.sources[src.id].commit ?? "unknown commit"}`);
}

fs.writeFileSync(path.join(ROOT, "apps/marketing/src/content/docs-sources.json"), JSON.stringify(manifest, null, 2) + "\n");
