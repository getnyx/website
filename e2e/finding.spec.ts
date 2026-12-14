import { expect, test } from "@playwright/test";
import { url } from "../playwright.config";

const examples = [
  { id: "java", name: "Java", outcome: /private invoice/, files: ["FileController.java:7", "Storage.java:7"] },
  { id: "python", name: "Python", outcome: /three profiles/, files: ["views.py:8", "db.py:6"] },
  { id: "go", name: "Go", outcome: /payroll/, files: ["handler.go:6", "fetch.go:6"] },
  { id: "typescript", name: "TypeScript", outcome: /Jo’s address/, files: ["orders.ts:18", "store.ts:42"] },
] as const;

test("each illustration and its finding use one space and one language selector", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.goto(url("marketing", "/#typescript"));
  await page.evaluate(() => document.fonts.ready);
  const slide = page.locator("#outcome article:visible");
  const swap = page.locator(".swap");
  const top = () => swap.evaluate(e => e.getBoundingClientRect().top + scrollY);
  const y = await top();
  for (const item of examples) {
    await page.getByRole("button", { name: "Next example" }).click();
    await expect(page.getByLabel("Choose an example").locator("option:checked")).toHaveText(item.name + " example");
    await expect(slide).toHaveCount(1);
    await expect(slide).toHaveAttribute("data-example", item.id);
    const outcome = slide.getByRole("img", { name: item.outcome });
    await expect(outcome).toBeVisible();
    await expect(slide.locator(".finding")).toBeHidden();
    expect(Math.abs(await top() - y)).toBeLessThan(1);
    await swap.click();
    await expect(page).toHaveURL(new RegExp("#report-" + item.id + "$"));
    await expect(swap).toHaveAttribute("aria-expanded", "true");
    await expect(outcome).toBeHidden();
    await expect(slide.getByRole("listitem")).toHaveCount(2);
    await expect(slide.locator("code")).toHaveText([...item.files]);
    await expect(slide.locator(".why")).toBeVisible();
    expect(Math.abs(await top() - y)).toBeLessThan(1);
    await swap.click();
    await expect(outcome).toBeVisible();
    await expect(page).toHaveURL(new RegExp("#" + item.id + "$"));
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});

test("a shared report pairs files with actions and stays open across selections and reloads", async ({ page }) => {
  await page.goto(url("marketing", "/#report-typescript"));
  const slide = page.locator("#outcome article:visible");
  await expect(slide.getByRole("heading")).toContainText("someone else’s order");
  const steps = slide.getByRole("listitem");
  await expect(steps.first()).toContainText(/Sam.*address.*orders\.ts:18/);
  await expect(steps.last()).toContainText(/Jo’s order.*store\.ts:42/);
  await expect(slide.locator(".why")).toContainText("order belongs to Sam");
  await expect(page.getByRole("button", { name: "Play examples" })).toBeVisible();
  await page.getByLabel("Choose an example").selectOption({ label: "Python example" });
  await expect(page).toHaveURL(/#report-python$/);
  await page.reload();
  await expect(slide.locator(".finding")).toBeVisible();
  await expect(slide.locator("code")).toHaveText([...examples[1].files]);
  const back = page.getByRole("button", { name: "Back to illustration" });
  await back.press("Enter");
  await expect(page).toHaveURL(/#python$/);
  await expect(slide.getByRole("img", { name: /three profiles/ })).toBeVisible();
  await expect(page.getByRole("button", { name: "Trace this finding" })).toBeFocused();
  await page.keyboard.press("ArrowLeft");
  await expect(page).toHaveURL(/#java$/);
  await expect(slide.getByRole("img", { name: /private invoice/ })).toBeVisible();
});

test("the report preview shows all four screens and links to the sample and guide", async ({ page }) => {
  await page.goto(url("marketing", "/#report"));
  const product = page.locator("#report");
  const preview = product.locator("#product-image > img:visible");
  await expect(product.getByRole("heading", { name: "Inside a Nyx report" })).toBeInViewport();
  await expect(preview).toHaveAttribute("src", /serve-finding-detail\.png$/);
  await expect(preview).toBeInViewport();
  for (const [name,file] of [
    ["Overview", "overview"], ["Findings", "findings-list"],
    ["Finding detail", "finding-detail"], ["Triage", "triage"],
  ] as const) {
    const button = product.getByRole("button", {name,exact:true});
    await button.click();
    await expect(button).toHaveAttribute("aria-pressed", "true");
    await expect(preview).toHaveCount(1);
    await expect(preview).toHaveAttribute("src", "/docs/nyx/assets/screenshots/docs/serve-" + file + ".png");
    await preview.evaluate((img: HTMLImageElement) => img.decode());
    await expect(preview).toHaveAttribute("alt", /.+/);
  }
  await page.keyboard.press("Home");
  await expect(product.getByRole("button", { name: "Overview" })).toBeFocused();
  await expect(preview).toHaveAttribute("src", /serve-overview\.png$/);
  await expect(product.getByRole("link", { name: "Open sample report" })).toHaveAttribute("href", "https://demo.getnyx.io/ledger-service");
  await expect(product.getByRole("link", { name: "Browser UI guide" })).toHaveAttribute("href", "/docs/nyx/serve");
});

test("enlarging, resizing and switching captures preserves the illustrated example", async ({ page }) => {
  await page.goto(url("marketing", "/#go"));
  const open = page.getByRole("button", { name: "Enlarge Nyx screenshot" });
  await open.press("Enter");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await expect(dialog.getByRole("img")).toHaveAttribute("src", /serve-finding-detail\.png$/);
  await dialog.getByRole("button", { name: "Next screen" }).click();
  await expect(dialog.getByRole("heading")).toHaveText("Triage");
  await expect(dialog.getByRole("img")).toHaveAttribute("src", /serve-triage\.png$/);
  const fit = dialog.getByRole("button", { name:"Fit screenshot to window" });
  await fit.click();
  await expect(fit).toHaveAttribute("aria-pressed","true");
  expect(await dialog.locator(".expand").evaluate(el => el.scrollWidth <= el.clientWidth + 1)).toBe(true);
  await page.keyboard.press("Escape");
  await expect(open).toBeFocused();
  await expect(page.locator("#report .views [aria-pressed=true]")).toHaveText("Triage");
  await expect(page.locator("#outcome article:visible")).toHaveAttribute("data-example", "go");
});

test("the screenshot supports desktop magnification or touch panning", async ({ page, isMobile }) => {
  await page.goto(url("marketing", "/#report"));
  const screenshot = page.locator(".product-scroll");
  if (isMobile) {
    await expect.poll(() => screenshot.evaluate(el => el.scrollLeft)).toBeGreaterThan(0);
    expect(await screenshot.evaluate(el => el.scrollWidth > el.clientWidth)).toBe(true);
  } else {
    await screenshot.hover({ position: { x: 260, y: 120 } });
    const glass = page.locator(".glass.active img");
    await expect(glass).toBeVisible();
    expect(await glass.evaluate(el => el.clientWidth)).toBeGreaterThan(await screenshot.evaluate(el => el.clientWidth));
    await page.mouse.move(0,0);
    await expect(page.locator(".glass.active")).toHaveCount(0);
  }
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth)).toBe(true);
});
