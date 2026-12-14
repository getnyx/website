import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

const scanId = "6f1c2a8e-3b4d-4e5f-9a1b-2c3d4e5f6a7b";

// Browser tests run against the demo worker and its bundled read-only example.
test.describe("demo.getnyx.io", () => {
  test.beforeEach(async ({ page }) => {
    await page.route("https://api.getnyx.io/**", (route) => route.abort());
  });

  test("landing page asks for a repository", async ({ page }) => {
    await page.goto(url("demo"));
    await expect(page.locator("h1")).toHaveCount(1);
    await expect(page.getByLabel("Repository")).toBeVisible();
    await expect(page.getByRole("button", { name: "Scan" })).toBeVisible();
  });

  test("with no API, scans are disabled but the sample report still opens", async ({ page }) => {
    await page.goto(url("demo"));
    await expect(page.getByRole("status")).toContainText(/could not be reached/i, { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Scan" })).toBeDisabled();
    const sample = page.locator("[data-sample]");
    await expect(sample).toHaveAttribute("href", "/ledger-service");
    await sample.click();
    await expect(page).toHaveURL(url("demo"));
    await expect(page.locator("#root .target-name")).toHaveText("ledger-service");
    await expect(page.locator(".health-number")).toHaveText("68");
    await expect(page.getByRole("link", { name: "7 findings" })).toBeVisible();
    await expect(page.locator("script[src='/app.js']")).toHaveCount(1);
    await expect(page.locator("img[src*='serve-']")).toHaveCount(0);
    await page.goBack();
    await expect(page).toHaveURL(url("demo", "/new"));
    await sample.click();
    await page.getByRole("link", { name: "Exit sample" }).click();
    await expect(page).toHaveURL(url("demo", "/new"));
    await expect(page.locator("[data-sample]")).toBeVisible();
    await page.goto(url("demo"));
    await expect(page.locator("[data-sample]")).toBeVisible();
  });

  test("the sample uses the native viewer even with another report selected", async ({ page, context }) => {
    await context.addCookies([{ name: "nyx_demo_scan", value: scanId, url: url("demo") }]);
    const errors: string[] = [];
    page.on("pageerror", e => errors.push(e.message));
    page.on("response", r => { if (r.status() >= 400) errors.push(r.url()); });
    await page.goto(url("demo", "/ledger-service"));
    await expect(page.locator("#nyx-demo-bar")).toContainText("Read-only sample");
    await page.getByRole("link", { name: "7 findings" }).click();
    const list = page.locator("a.finding-title:visible");
    await expect(list).toHaveCount(7);
    await page.locator(".search-input").fill("storage.ts");
    await expect(list).toHaveCount(3);
    await list.first().click();
    await expect(page.locator(".flow-step")).toHaveCount(2);
    await page.reload();
    await expect(page.locator(".flow-step")).toHaveCount(2);
    await expect(page.locator(".finding-history li")).toHaveCount(3);
    await page.locator(".nav-link[href='/triage']").click();
    await expect(page.locator(".finding-row-rule")).toHaveCount(7);
    await page.locator(".nav-link[href='/scans']").click();
    await expect(page.locator("main")).toContainText(/completed/i);
    await page.locator(".nav-link[href='/']").click();
    await page.getByRole("link", { name: "Latest scan" }).click();
    await expect(page.locator("main")).toContainText("0.05s");
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
    expect(errors).toEqual([]);
  });

  test("the sample is read-only and different from a regular public report", async ({ request }) => {
    const entry = await request.get(url("demo", "/ledger-service"), { maxRedirects: 0 });
    expect(entry.status()).toBe(303);
    expect(entry.headers().location).toBe("/");
    expect(entry.headers()["cache-control"]).toContain("no-store");
    expect((await request.post(url("demo", "/api/scans"))).status()).toBe(403);
    expect((await request.get(url("demo", "/api/findings?severity=HIGH"))).status()).toBe(200);
    const normal = await request.get(url("demo"), { headers: { cookie: `nyx_demo_scan=${scanId}` } });
    expect(await normal.text()).not.toContain("/_demo/sample.");
  });

  test("a malformed scan link is a 404", async ({ page }) => {
    const res = await page.goto(url("demo", "/s/not-a-scan"));
    expect(res?.status()).toBe(404);
  });

  test("writes are refused once a scan is picked", async ({ request }) => {
    const res = await request.post(url("demo", "/api/scans"), {
      headers: { cookie: `nyx_demo_scan=${scanId}` },
    });
    expect(res.status()).toBe(403);
  });
});
