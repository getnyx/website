import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

test.describe("getnyx.io", () => {
  test("home page leads with Nyx and links to the demo and benchmarks", async ({ page }) => {
    await page.goto(url("marketing"));
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page).toHaveTitle(/Nyx/);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", "https://getnyx.io/");
    await expect(page.locator('.hero a[href^="https://demo.getnyx.io"]')).toBeVisible();
    await expect(page.locator('#benchmarks a[href^="https://benchmark.getnyx.io"]').filter({ hasText: "See all benchmark results" })).toBeVisible();
  });

  for (const path of ["/nyctos", "/security", "/docs", "/blog", "/download", "/privacy", "/terms"]) {
    test(`${path} renders with one h1 and a self canonical`, async ({ page }) => {
      const res = await page.goto(url("marketing", path));
      expect(res?.status()).toBe(200);
      await expect(page.locator("h1")).toHaveCount(1);
      await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", `https://getnyx.io${path}`);
    });
  }

  for (const gone of ["/nyx", "/architecture", "/languages", "/compare/semgrep", "/benchmarks", "/changelog", "/enterprise"]) {
    test(`${gone} is gone`, async ({ page }) => {
      const res = await page.goto(url("marketing", gone));
      expect(res?.status()).toBe(404);
    });
  }

  test("unknown pages return a real 404", async ({ page }) => {
    const res = await page.goto(url("marketing", "/no-such-page"));
    expect(res?.status()).toBe(404);
    await expect(page.locator("h1")).toContainText(/not found/i);
  });

  test("trailing slashes redirect to the canonical URL", async ({ request }) => {
    const res = await request.get(url("marketing", "/download/"), { maxRedirects: 0 });
    expect([301, 307, 308]).toContain(res.status());
    expect(res.headers()["location"]).toMatch(/\/download$/);
  });

  test("security headers are served", async ({ request }) => {
    const res = await request.get(url("marketing"));
    const h = res.headers();
    expect(h["content-security-policy"]).toContain("frame-ancestors 'none'");
    expect(h["x-content-type-options"]).toBe("nosniff");
  });

  test("docs search loads Pagefind and finds the CLI page", async ({ page }) => {
    await page.goto(url("marketing", "/docs/nyx"));
    const search = page.getByRole("searchbox").first();
    await search.fill("sarif");
    await expect(page.getByRole("link", { name: /output|SARIF/i }).first()).toBeVisible({ timeout: 10_000 });
  });

  test("feeds, sitemap, robots and llms.txt exist", async ({ request }) => {
    for (const p of ["/rss.xml", "/sitemap-index.xml", "/robots.txt", "/llms.txt"]) {
      const res = await request.get(url("marketing", p));
      expect(res.status(), p).toBe(200);
    }
  });
});

test("the homepage and the leaderboard use the same snapshot and first-place count", async ({ page }) => {
  await page.goto(url("marketing", "/#benchmarks"));
  const latest = await page.locator("#benchmarks").getAttribute("data-benchmark-run");
  const count = await page.locator("[data-benchmark-standing]").innerText();
  expect(latest).toBeTruthy();
  expect(count).toMatch(/^\d+ of \d+$/);
  await page.goto(url("benchmark"));
  await expect(page.locator("[data-benchmark-run]")).toHaveAttribute("data-benchmark-run", latest!);
  await expect(page.locator("[data-benchmark-standing]")).toHaveText(count);
});

test("the comparison summary and table switch metrics together", async ({ page }) => {
  await page.goto(url("marketing", "/#benchmarks"));
  const scores = page.locator("#benchmarks");
  const active = scores.locator("[data-comparison]:visible");
  const summary = scores.locator(".score-summary:visible");
  await expect(summary).toContainText("led on");
  await expect(active.locator(".meter").first()).toBeVisible();
  await expect(scores.getByRole("button", {name:"Best other tool"})).toHaveAttribute("aria-pressed","true");
  await expect(active.locator("tbody th").first()).toContainText("F1 score");
  await expect(active.locator("tbody th").filter({hasText: "Snyk VulnBench"})).toContainText("Recall");
  await scores.locator(".pair button").nth(1).click();
  await expect(summary).toContainText("Nyx nightly");
  for (const cell of await active.locator("tr:has(.coverage) .difference").all()) await expect(cell).toHaveText("—");
  await scores.getByRole("button", { name: "Scan time" }).click();
  await expect(summary).toContainText("matched runs");
  await expect(active.getByRole("columnheader", { name: "Speed" })).toBeVisible();
  await expect(active.getByRole("link", { name: "Compare scan times" })).toHaveAttribute("href", /metric=time/);
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("the docs directory exposes both products and selectable example output", async ({ page }) => {
  await page.goto(url("marketing", "/docs"));
  const products = page.getByRole("navigation", { name: "Documentation by product" });
  await expect(products.getByRole("link", { name: "Nyctos" })).toBeInViewport();
  await products.getByRole("link", { name: "Nyctos" }).click();
  await expect(page).toHaveURL(/\/docs\/nyctos$/);
  await products.getByRole("link", { name: "Nyx", exact: true }).click();
  await page.locator("article").getByRole("link", { name: "Quick start" }).first().click();
  await expect(page.locator("article samp")).toBeVisible();
  await expect(page.getByRole("link", {name:"Full terminal output (PNG)"})).toBeVisible();
});
