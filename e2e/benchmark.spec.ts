import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

test.describe("benchmark.getnyx.io", () => {
  test("leaderboard filters are reflected in the URL", async ({ page }) => {
    await page.goto(url("benchmark"));
    await expect(page.locator("h1")).toHaveCount(1);
    const dataset = page.getByLabel("Dataset");
    await expect(page.locator("astro-island[ssr]").filter({ has: dataset })).toHaveCount(0);
    const current = await dataset.inputValue();
    const options = await dataset.locator("option").evaluateAll((os) => os.map((o) => (o as HTMLOptionElement).value));
    const pick = options.find((v) => v !== "all" && v !== current)!;
    await dataset.selectOption(pick);
    await expect(page).toHaveURL(new RegExp(`dataset=${pick}`));
    await page.reload();
    await expect(page.getByLabel("Dataset")).toHaveValue(pick);
  });

  test("every run in the list has a permalink with reproduction steps", async ({ page }) => {
    await page.goto(url("benchmark", "/runs"));
    const first = page.locator('a[href^="/runs/"]').first();
    const href = await first.getAttribute("href");
    await first.click();
    await expect(page).toHaveURL(new RegExp(`${href}$`));
    await expect(page.getByRole("heading", { name: /Reproduce/i })).toBeVisible();
    await expect(page.locator("pre").first()).toBeVisible();
  });

  test("case explorer filters by outcome and keeps the filter in the hash", async ({ page }) => {
    await page.goto(url("benchmark", "/runs"));
    await page.locator('a[href^="/runs/"]').first().click();
    const outcome = page.getByLabel("Outcome", { exact: true });
    await outcome.scrollIntoViewIfNeeded();
    await expect(page.locator("astro-island[ssr]").filter({ has: outcome })).toHaveCount(0);
    await outcome.selectOption({ index: 1 });
    await expect(page).toHaveURL(/#cases\?.*outcome=TP/);
  });

  test("run data files are downloadable with CORS", async ({ request }) => {
    const res = await request.get(url("benchmark", "/data/index.json"));
    expect(res.status()).toBe(200);
    expect(res.headers()["access-control-allow-origin"]).toBe("*");
    const index = await res.json();
    expect(Array.isArray(index.runs)).toBe(true);
  });

  test("the full results and coverage notes fit a narrow phone", async ({ page }) => {
    await page.setViewportSize({ width: 320, height: 800 });
    await page.goto(url("benchmark", "/datasets/nyx-corpus"));
    const details = page.locator("details").filter({ hasText: "All numbers" });
    if (!(await details.locator("table").isVisible())) await details.locator("summary").click();
    await expect(details.locator("table")).toBeVisible();
    await page.evaluate(() => document.fonts.ready);
    expect(await details.evaluate((el) => el.scrollWidth <= el.clientWidth)).toBe(true);
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
  });

  test("methodology page has exactly one h1", async ({ page }) => {
    await page.goto(url("benchmark", "/methodology"));
    await expect(page.locator("h1")).toHaveCount(1);
  });
});
