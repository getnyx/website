import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

test.describe("demo.getnyx.io", () => {
  test("lists the allowlisted targets", async ({ page }) => {
    await page.goto(url("demo"));
    await expect(page.locator("h1")).toHaveCount(1);
    for (const name of ["OWASP Juice Shop", "OWASP NodeGoat", "PyGoat"]) await expect(page.getByText(name).first()).toBeVisible();
  });

  test("explorer opens a finding and keeps triage for the tab only", async ({ page }) => {
    await page.goto(url("demo", "/targets/juice-shop"));
    await expect(page.getByText(/Preloaded result\./)).toBeVisible();
    await expect(page.getByText(/^\d[\d,]* findings$/)).toBeVisible();
    await page.getByRole("list", { name: "Findings" }).getByRole("button").first().click();
    await expect(page).toHaveURL(/\?finding=/);
    await page.getByLabel("False positive").check();
    await page.reload();
    await expect(page.getByLabel("False positive")).toBeChecked();
    await page.getByLabel("Triage status").selectOption("false_positive");
    await expect(page.getByText(/^1 of .* findings match$/)).toBeVisible();
  });

  test("triage does not survive into a new tab", async ({ context, page }) => {
    await page.goto(url("demo", "/targets/juice-shop"));
    await page.getByRole("list", { name: "Findings" }).getByRole("button").first().click();
    await page.getByLabel("Confirmed").check();
    const other = await context.newPage();
    await other.goto(url("demo", "/targets/juice-shop"));
    await expect(other.getByRole("button", { name: "Download my triage" })).toBeDisabled();
  });

  test("JSON and SARIF downloads work", async ({ page }) => {
    await page.goto(url("demo", "/targets/pygoat"));
    const [json] = await Promise.all([page.waitForEvent("download"), page.getByRole("button", { name: "Download JSON" }).click()]);
    expect(json.suggestedFilename()).toBe("nyx-pygoat.json");
    const sarif = page.getByRole("link", { name: /Download SARIF \(Nyx output\)/ });
    await expect(sarif).toHaveAttribute("href", "/data/pygoat.sarif");
  });

  test("with no API, live scanning says it is unavailable and offers no start button", async ({ page }) => {
    await page.goto(url("demo", "/targets/nodegoat"));
    await expect(page.getByText(/unavailable/i).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Start scan" })).toHaveCount(0);
  });

  test("unknown target is a 404", async ({ page }) => {
    const res = await page.goto(url("demo", "/targets/not-a-target"));
    expect(res?.status()).toBe(404);
  });
});
