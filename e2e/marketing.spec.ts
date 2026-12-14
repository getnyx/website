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
