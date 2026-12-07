#!/usr/bin/env node
/**
 * Copies Nyx's browser UI (index.html, app.js, style.css, icons) out of a Nyx
 * binary into public/nyx-ui/<version>/, so demo.getnyx.io can serve the same UI
 * that `nyx serve` shows, as static files. The demo answers the UI's /api
 * requests from each scan's snapshot (getnyx/benchmarks
 * scripts/demo_serve_scan.py), so no Nyx runs on the site.
 *
 * Use the release that demo-scan.yml pins (NYX_VERSION there), so the UI
 * matches the scans:
 *
 *   node scripts/vendor-nyx-ui.mjs --nyx /path/to/nyx
 *
 * It starts `nyx serve` on an empty directory on a free local port, downloads
 * the files, stops it, and prints the version it wrote.
 */
import { spawn } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";

// The UI's files, as `nyx serve` embeds them (src/server/assets.rs in getnyx/nyx).
const FILES = ["/", "/app.js", "/style.css", "/favicon.svg", "/favicon-32.png", "/favicon-64.png", "/favicon-180.png", "/logo.png"];

const arg = process.argv.indexOf("--nyx");
const nyx = arg > 0 ? process.argv[arg + 1] : undefined;
if (!nyx) {
  console.error("usage: node scripts/vendor-nyx-ui.mjs --nyx /path/to/nyx");
  process.exit(2);
}

const port = await new Promise((ok) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const p = s.address().port;
    s.close(() => ok(p));
  });
});
const scratch = mkdtempSync(join(tmpdir(), "nyx-ui-"));
for (const d of ["project", "config", "data", "cache", "home"]) mkdirSync(join(scratch, d));
const env = {
  PATH: process.env.PATH,
  XDG_CONFIG_HOME: join(scratch, "config"),
  XDG_DATA_HOME: join(scratch, "data"),
  XDG_CACHE_HOME: join(scratch, "cache"),
  HOME: join(scratch, "home"),
};
const proc = spawn(nyx, ["serve", join(scratch, "project"), "--port", String(port), "--no-browser"], { env, stdio: "ignore" });
const base = `http://127.0.0.1:${port}`;

try {
  let health;
  for (let i = 0; i < 100 && !health; i++) {
    await new Promise((r) => setTimeout(r, 200));
    health = await fetch(`${base}/api/health`).then(
      (r) => (r.ok ? r.json() : undefined),
      () => undefined,
    );
  }
  if (!health?.version) throw new Error("nyx serve did not start");
  const version = String(health.version);
  if (!/^[0-9A-Za-z.+-]{1,40}$/.test(version)) throw new Error(`odd version ${version}`);
  const dir = new URL(`../public/nyx-ui/${version}/`, import.meta.url).pathname;
  rmSync(dir, { recursive: true, force: true });
  mkdirSync(dir, { recursive: true });
  const manifest = { version, files: {} };
  for (const path of FILES) {
    const res = await fetch(base + path);
    if (!res.ok) throw new Error(`${path}: HTTP ${res.status}`);
    const bytes = Buffer.from(await res.arrayBuffer());
    const name = path === "/" ? "index.html" : path.slice(1);
    writeFileSync(join(dir, name), bytes);
    manifest.files[name] = createHash("sha256").update(bytes).digest("hex");
  }
  writeFileSync(join(dir, "manifest.json"), JSON.stringify(manifest, null, 1) + "\n");
  console.log(`wrote Nyx ${version} UI to public/nyx-ui/${version}/`);
} finally {
  proc.kill("SIGTERM");
  rmSync(scratch, { recursive: true, force: true });
}
