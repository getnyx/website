import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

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

  test("with no API, the page says so and does not offer a scan", async ({ page }) => {
    await page.goto(url("demo"));
    await expect(page.getByRole("status")).toContainText(/could not be reached/i, { timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Scan" })).toBeDisabled();
  });

  test("a malformed scan link is a 404", async ({ page }) => {
    const res = await page.goto(url("demo", "/s/not-a-scan"));
    expect(res?.status()).toBe(404);
  });

  test("writes are refused once a scan is picked", async ({ request }) => {
    const res = await request.post(url("demo", "/api/scans"), {
      headers: { cookie: "nyx_demo_scan=6f1c2a8e-3b4d-4e5f-9a1b-2c3d4e5f6a7b" },
    });
    expect(res.status()).toBe(403);
  });
});
