import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

const scanId = "6f1c2a8e-3b4d-4e5f-9a1b-2c3d4e5f6a7b";

// The demo's own pages. Opening a scan needs the API and a running nyx serve
// (or a container), which the static e2e run does not start.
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
    await expect(page.getByRole("heading", { level: 1, name: "ledger-service" })).toBeVisible();
  });

  test("the sample report opens directly with an existing scan selected", async ({ page, context }) => {
    await context.addCookies([{ name: "nyx_demo_scan", value: scanId, url: url("demo") }]);
    await page.goto(url("demo", "/ledger-service"));
    await expect(page.getByRole("heading", { level: 1, name: "ledger-service" })).toBeVisible();
    await page.getByRole("link", { name: "Original screens" }).click();
    const dialog = page.getByRole("dialog");
    for (const screen of ["Overview", "Finding detail", "Triage", "Scan history", "Scan summary"]) {
      await dialog.getByRole("combobox").selectOption({ label: screen });
      const image = dialog.getByRole("img");
      await image.evaluate((img: HTMLImageElement) => img.decode());
      await expect(image).toHaveAttribute("src", (await dialog.getByRole("link").getAttribute("href"))!);
    }
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(page.getByRole("link", { name: "Original screens" })).toBeFocused();
  });

  test("the sample report combines filters and restores all seven rows", async ({ page }) => {
    await page.goto(url("demo", "/ledger-service"));
    const rows = page.locator("tbody tr:visible");
    await expect(rows).toHaveCount(7);
    await page.getByRole("button", { name: /High 5/ }).click();
    await expect(rows).toHaveCount(5);
    await page.getByLabel("Language", { exact: true }).selectOption("TypeScript");
    await expect(rows).toHaveCount(4);
    await page.getByLabel("Review status", { exact: true }).selectOption("Investigating");
    await expect(rows).toHaveCount(1);
    await page.getByRole("button", { name: /Medium 1/ }).click();
    await expect(page.locator("[data-empty]")).toBeVisible();
    await page.getByRole("button", { name: "Clear filters" }).click();
    await expect(rows).toHaveCount(7);
    await page.locator("tbody a[data-screen]").click();
    await expect(page.getByRole("dialog").getByRole("img")).toHaveAttribute("src", /serve-finding-detail/);
    await page.getByRole("button", { name: "Close", exact: true }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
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
