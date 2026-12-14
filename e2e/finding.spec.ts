import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

test("the order example pairs both source locations with actions", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(url("marketing", "/#typescript"));
  const example = page.locator(".story article:visible");
  await expect(example).toHaveCount(1);
  await expect(example.getByRole("heading")).toContainText("someone else’s order");
  const steps = example.getByRole("listitem");
  await expect(steps).toHaveCount(2);
  await expect(steps.first()).toContainText(/address.*orders\.ts:18/);
  await expect(steps.last()).toContainText(/saves.*store\.ts:42/);
  await expect(example).toContainText("order belongs to this customer");
  await expect(page.getByRole("button", { name: "Play examples" })).toBeVisible();
  const position = () => page.locator("#report").evaluate((e) => e.getBoundingClientRect().top + scrollY);
  const y = await position();
  for (const name of ["Java", "Python", "Go", "TypeScript"]) {
    await page.getByRole("button", { name: "Next example" }).click();
    await expect(page.getByLabel("Choose an example").locator("option:checked")).toHaveText(name + " example");
    await expect(steps).toHaveCount(2);
    await expect(example.locator("code")).toHaveCount(2);
    expect(Math.abs((await position()) - y)).toBeLessThan(1);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
