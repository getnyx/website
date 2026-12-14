// Render the committed social cards with the site's own assets.
// Run "pnpm exec playwright install chromium" once, then "node scripts/make-og.mjs".
import { chromium } from "@playwright/test";
import { readFileSync, writeFileSync } from "node:fs";
import { createHash } from "node:crypto";
import { fileURLToPath } from "node:url";

const cards = {
  marketing: { art: "night", lines: ["Follow the input.", "Find the bug."] },
  benchmark: { art: "day", lines: ["Scanner", "benchmarks."] },
  demo: { art: "night", lines: ["Inside a", "Nyx report."] },
};
const metadata = {};

const root = new URL("../", import.meta.url);
const asset = path => readFileSync(new URL(path, root));
const font = asset("packages/ui/src/assets/roman.woff2").toString("base64");
const logo = asset("packages/ui/src/assets/logo.svg").toString();
const viewport = { width: 1200, height: 630 };
const browser = await chromium.launch();
try {
  const page = await browser.newPage({ viewport });
  for (const [site, { art, lines }] of Object.entries(cards)) {
    const portrait = asset(`apps/marketing/public/illustrations/${art}.webp`).toString("base64");
    await page.setContent(`<!doctype html>
      <style>
        @font-face {font-family:Playfair; src:url(data:font/woff2;base64,${font});font-weight:500}
        body {margin:0; background:#060e0c; color:#f7f7ee; --ink:#a8f3cb}
        body.day {background:#f7f7ee; color:#0f211c; --ink:#075039}
        img {position:absolute; width:985px; left:390px; top:10px;
          mask-image:linear-gradient(90deg,transparent,black 23%)}
        .portrait {position:absolute; inset:0; mask-image:linear-gradient(0deg,black 96%,transparent)}
        header {position:absolute; left:72px; top:87px; display:flex; align-items:center; gap:19px;
          font:600 60px/1 system-ui,sans-serif; letter-spacing:-.05em}
        header svg {height:77px}
        h1 {position:absolute;margin:0; left:66px; font:500 88px/1.11 Playfair;
          letter-spacing:-.035em; word-spacing:.045em}
        h1 span {display:block;white-space:nowrap}
        h1 span:last-child {color:var(--ink)}
        .trace {position:absolute;inset:0; color:var(--ink)}
      </style>
      <body class="${art}">
        <div class="portrait"><img src="data:image/webp;base64,${portrait}" /></div>
        <header>${logo}Nyx</header>
        <h1><span></span><span></span></h1>
        <svg class="trace" viewBox="0 0 1200 630" fill="none" stroke="currentColor" stroke-width="2">
          <path d="M96 494H430C570 494 577 406 705 406" opacity=".8"/>
          <circle cx="84" cy="494" r="11"/>
          <path d="M339 481l13 13-13 13-13-13Z" fill="currentColor"/>
        </svg>
      </body>`);
    await page.evaluate(async text => {
      const heading = document.querySelector("h1");
      heading.querySelectorAll("span").forEach((el, i) => el.textContent = text[i]);
      await document.images[0].decode();
      await document.fonts.load("500 88px Playfair");
      const size = Math.min(99, 88 * 528 / heading.offsetWidth);
      heading.style.fontSize = size + "px";
      heading.style.top = (314 - heading.offsetHeight / 2) + "px";
    }, lines);
    const path = fileURLToPath(new URL(`apps/${site}/public/og/default.png`, root));
    const png = await page.screenshot({ path });
    const version = createHash("sha256").update(png).digest("hex").slice(0, 12);
    metadata[site] = { path: "/og/default.png?v=" + version, alt: "Nyx. " + lines.join(" ") };
    console.log(path);
  }
  writeFileSync(new URL("packages/ui/src/assets/share-cards.json", root), JSON.stringify(metadata, null, 2) + "\n");
} finally {
  await browser.close();
}
