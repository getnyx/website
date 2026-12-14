import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

for (const site of ["marketing", "benchmark", "demo"] as const) {
  test(`${site} uses the shared mobile menu and site footer`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(url(site));

    const menu = page.locator("header .menu-toggle");
    await expect(menu).toHaveAccessibleName("Menu");
    await expect(menu).toHaveText("");
    await expect(menu.locator("svg")).toBeVisible();
    const navigation = page.getByRole("navigation", { name: "Mobile" });
    await menu.press("Enter");
    await expect(navigation).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(navigation).toBeHidden();
    await expect(menu).toBeFocused();

    const footer = page.getByRole("contentinfo");
    await expect(footer).toHaveCount(1);
    await expect(footer.getByRole("link", { name: "Nyx home" })).toBeVisible();
    await expect(footer.getByRole("navigation", { name: "Footer" })).toBeVisible();
    expect(await footer.evaluate(el => el.scrollWidth <= el.clientWidth)).toBe(true);
  });
}
