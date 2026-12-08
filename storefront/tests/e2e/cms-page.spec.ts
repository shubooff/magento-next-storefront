import { expect, test } from "@playwright/test";

import { E2E_CMS_PAGE, E2E_HERO_TITLE, PUCK_CSS } from "./support/editor";

// The public CMS page (P3-5; spec 04, sections 4.2 and 11), in both projects: Shubo_E2eFixtures'
// `e2e-cms` holds a valid Hero, a block type the storefront does not know and a Hero whose props do
// not match its schema. Its static shell is checked in shell/static-shell.spec.ts.

test("a published tree renders at its public URL", async ({ page }) => {
  const response = await page.goto(`/${E2E_CMS_PAGE}`);
  expect(response?.status()).toBe(200);
  const main = page.locator('main[data-template="cms"]');
  await expect(main.locator('[data-content="blocks"]')).toBeVisible();
  // The page names no heading of its own and starts with a Hero: its title is the page's <h1>
  // (D-108), and there is no other.
  const hero = main.locator('[data-block="hero"]');
  await expect(hero).toHaveCount(1);
  await expect(hero.getByRole("heading", { level: 1 })).toHaveText(E2E_HERO_TITLE);
  await expect(main.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(main.getByRole("navigation", { name: "Breadcrumb" })).toContainText("E2E CMS page");
  await expect(hero).toContainText("Rendered from the published tree.");
});

// Spec 04 check 19 (D-114; #222's test before P3-13): the shop shows a CMS page only from its
// published tree. Magento's own `enable-cookies` page (core's data, on every install, not the demo's)
// is HTML only: it answers 404 like an unknown URL, with nothing of its HTML.
test("a page with HTML content and no published tree answers 404", async ({ page }) => {
  const response = await page.goto("/enable-cookies");
  expect(response?.status()).toBe(404);
  await expect(page.locator('main[data-template="not-found"]')).toBeVisible();
  await expect(page.getByText("Cookies", { exact: false })).toHaveCount(0);
});

// Spec 04 check 6.
test("an unknown block type and a block with invalid props render nothing; the page is a 200", async ({
  page,
}) => {
  const response = await page.goto(`/${E2E_CMS_PAGE}`);
  expect(response?.status()).toBe(200);
  const main = page.locator('main[data-template="cms"]');
  await expect(main.locator('[data-block="hero"]')).toHaveCount(1);
  await expect(main.getByText("E2E removed block")).toHaveCount(0);
  await expect(main.getByText("E2E invalid hero")).toHaveCount(0);
  await expect(main.getByText("42", { exact: true })).toHaveCount(0);
});

// Spec 04, section 6 ("Editor styles"; P0-6 S4): Puck's stylesheet stays in the editor route's CSS
// (editor-shell.spec.ts finds it there, so the markers are current).
test("shop pages load no Puck CSS", async ({ page, request }) => {
  for (const path of [`/${E2E_CMS_PAGE}`, "/", "/e2e-simple", "/e2e/types"]) {
    await page.goto(path);
    const sheets = await page
      .locator('link[rel="stylesheet"]')
      .evaluateAll((links) => links.map((link) => (link as HTMLLinkElement).href));
    expect(sheets.length, path).toBeGreaterThan(0);
    for (const href of sheets) {
      expect(await (await request.get(href)).text(), `${path}: ${href}`).not.toMatch(PUCK_CSS);
    }
    const inline = await page.locator("style").allTextContents();
    expect(inline.join("\n"), `${path}: inline styles`).not.toMatch(PUCK_CSS);
  }
});

// Spec 04, section 4.2, step 3: one failing block cannot take the page down (rule 21). On a fully
// static page a block whose Magento read fails, and a block that throws a plain error, each render
// nothing in the prerender itself (D-112).
test("a block whose read fails and a block that throws render nothing; the blocks around them render", async ({
  page,
}) => {
  const response = await page.goto("/default/e2e/cms-blocks.test");
  expect(response?.status()).toBe(200);
  const html = await response!.text();
  expect(html).toContain("Before the broken block");
  expect(html).toContain("After the broken block");
  expect(html.match(/data-block-error/g)).toHaveLength(2);
  await expect(
    page.getByRole("heading", { level: 2, name: "Before the broken block" }),
  ).toBeVisible();
  await expect(
    page.getByRole("heading", { level: 2, name: "After the broken block" }),
  ).toBeVisible();
  await expect(page.locator("[data-block-error]")).toHaveCount(2);
  await expect(page.locator("[data-block-error]").first()).toBeHidden();
  await expect(page.locator("[data-block-error]").last()).toBeHidden();
});
