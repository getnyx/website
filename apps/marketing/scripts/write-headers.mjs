#!/usr/bin/env node
// Writes dist/_headers after the build. The CSP has to name the API origin the
// enterprise form posts to, which differs between preview and production.
import fs from "node:fs";

const api = new URL(process.env.PUBLIC_API_URL || "https://api.getnyx.io").origin;
const turnstile = "https://challenges.cloudflare.com";
const csp = [
  "default-src 'self'",
  // Inline scripts: theme toggle and small page scripts. wasm-unsafe-eval: Pagefind search.
  `script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' ${turnstile}`,
  "style-src 'self' 'unsafe-inline'",
  "img-src 'self' data:",
  "font-src 'self'",
  `connect-src 'self' ${api}`,
  `frame-src ${turnstile}`,
  "frame-ancestors 'none'",
  "base-uri 'self'",
  `form-action 'self' ${api}`,
].join("; ");

fs.writeFileSync(
  new URL("../dist/_headers", import.meta.url),
  `/*
  X-Content-Type-Options: nosniff
  Referrer-Policy: strict-origin-when-cross-origin
  X-Frame-Options: DENY
  Permissions-Policy: camera=(), microphone=(), geolocation=()
  Strict-Transport-Security: max-age=31536000; includeSubDomains
  Content-Security-Policy: ${csp}

/_astro/*
  Cache-Control: public, max-age=31536000, immutable

/pagefind/*
  Cache-Control: public, max-age=3600

/llms.txt
  Content-Type: text/plain; charset=utf-8

/llms-full.txt
  Content-Type: text/plain; charset=utf-8
`,
);
console.log("wrote dist/_headers");
