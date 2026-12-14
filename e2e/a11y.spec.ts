import AxeBuilder from "@axe-core/playwright";
import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

// WCAG 2.2 AA. Any serious or critical violation fails the build.
const pages: [Parameters<typeof url>[0], string][] = [
  ["marketing", "/"],
  ["marketing", "/nyctos"],
  ["marketing", "/download"],
  ["marketing", "/docs"],
  ["marketing", "/docs/nyx/quickstart"],
  ["marketing", "/docs/nyx/cli"],
  ["marketing", "/blog"],
  ["benchmark", "/"],
  ["benchmark", "/datasets/owasp-java"],
  ["benchmark", "/runs"],
  ["benchmark", "/methodology"],
  ["demo", "/"],
  ["demo", "/ledger-service"],
];

for (const [site, path] of pages) {
  for (const scheme of ["light", "dark"] as const) {
    test(`${site}${path} (${scheme}) has no serious accessibility violations`, async ({ page }) => {
      await page.emulateMedia({ colorScheme: scheme });
      await page.goto(url(site, path));
      await page.waitForLoadState("networkidle");
      const { violations } = await new AxeBuilder({ page }).withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]).analyze();
      const bad = violations.filter((v) => v.impact === "serious" || v.impact === "critical");
      expect(bad.map((v) => `${v.id}: ${v.nodes.length} node(s)`)).toEqual([]);
    });
  }
}
