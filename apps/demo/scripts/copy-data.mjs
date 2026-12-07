// Copy the committed preloaded scan results (JSON and Nyx's own SARIF) into public/data.
import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const src = new URL("../../../data/demo", import.meta.url).pathname;
const dst = new URL("../public/data", import.meta.url).pathname;
if (!existsSync(join(src, "allowlist.json"))) throw new Error(`no demo data at ${src}: run pnpm sync:demo`);
rmSync(dst, { recursive: true, force: true });
mkdirSync(dst, { recursive: true });
let n = 0;
for (const f of readdirSync(src)) {
  if (f === "allowlist.json" || !/\.(json|sarif)$/.test(f)) continue;
  cpSync(join(src, f), join(dst, f));
  n++;
}
console.log(`copied ${n} demo files`);

// Security headers. The API origin is configurable for preview deployments.
const api = (process.env.PUBLIC_API_URL || "https://api.getnyx.io").replace(/\/$/, "");
const apiOrigin = new URL(api).origin;
const csp = [
  "default-src 'self'",
  "script-src 'self' 'unsafe-inline' https://challenges.cloudflare.com",
  "frame-src https://challenges.cloudflare.com",
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self' ${apiOrigin}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  "form-action 'self'",
].join("; ");
writeFileSync(
  new URL("../public/_headers", import.meta.url),
  `/*\n  X-Content-Type-Options: nosniff\n  Referrer-Policy: strict-origin-when-cross-origin\n  X-Frame-Options: DENY\n  Permissions-Policy: camera=(), microphone=(), geolocation=()\n  Content-Security-Policy: ${csp}\n\n/data/*\n  Cache-Control: public, max-age=3600\n`,
);
