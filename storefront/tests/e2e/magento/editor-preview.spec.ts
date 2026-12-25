import { randomBytes } from "node:crypto";

import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

import { expectLivePage, openCanvas } from "../support/canvas-boxes";
import { dragBlock, editorControls, editorPages } from "../support/editor";

// P3-10's done-when against local Magento (spec 04, section 6): an unpublished draft of a disabled
// page renders at /editor/preview/cms-page/<id> between the shop's header and footer, the route is a
// 404 without the editor cookie, and the response is noindex. The page is the test's own
// (`e2e-editor-<name>`, Shubo_E2eFixtures), made disabled with a content heading and deleted at the end.

test("an unpublished draft of a disabled page renders in the full-page preview", async ({
  page,
  playwright,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const name = `preview-${randomBytes(3).toString("hex")}`;
  const id = await editorPages.create(name, { active: false, heading: "Preview heading" });
  try {
    await page.goto(`/editor/enter?code=${await editorPages.code(id)}`);
    const editor = editorControls(page);
    await expect(page.locator('[data-slot="editor-workspace"]')).toHaveAttribute(
      "data-state",
      "ready",
      { timeout: 15_000 },
    );
    // The canvas draws the page's frame (#329): Magento's content heading above the blocks.
    await expect(editor.canvas.locator('[data-frame="page"] h1')).toHaveText("Preview heading");
    await dragBlock(page, "Hero");
    const hero = editor.canvas.locator('[data-block="hero"] h2');
    await hero.first().click();
    await page
      .getByRole("textbox", { name: en.blocks.hero.title, exact: true })
      .filter({ visible: true })
      .fill("Draft of a disabled page");
    await editor.save.click();
    await expect(editor.notice).toHaveText(en.editor.saved);
    await expect(editor.published).toHaveText(en.editor.neverPublished);

    // The shop does not show a disabled page.
    const shop = await page.context().newPage();
    expect((await shop.goto(`/e2e-editor-${name}`))?.status()).toBe(404);
    await shop.close();

    const response = await page.goto(`/editor/preview/cms-page/${id}`);
    expect(response?.status()).toBe(200);
    expect(response?.headers()["x-robots-tag"]).toContain("noindex");
    await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
    await expect(page.locator('[data-slot="header"]')).toBeVisible();
    await expect(page.locator('[data-slot="footer"]')).toBeVisible();
    await expect(page.locator('[data-slot="preview-state"]')).toContainText(en.editor.inactive);
    const main = page.locator('main[data-template="editor-preview"]');
    await expect(main.getByRole("heading", { level: 1, name: "Preview heading" })).toBeVisible();
    await expect(main.locator('[data-block="hero"] :is(h1, h2)')).toHaveText(
      "Draft of a disabled page",
    );

    // Without the editor cookie: the proxy's 404.
    const anonymous = await playwright.request.newContext(baseURL ? { baseURL } : {});
    const refused = await anonymous.get(`/editor/preview/cms-page/${id}`, { maxRedirects: 0 });
    expect(refused.status()).toBe(404);
    await anonymous.dispose();
  } finally {
    await editorPages.remove(name);
  }
});

// #365: the shop shows a page's meta description under its content heading, so the canvas does too:
// without the line every block would sit higher than on the shop.
test("under a heading and its description the blocks sit where the live page's do", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(120_000);
  const name = `line-${randomBytes(3).toString("hex")}`;
  const line = "Linen dresses, shirts and trousers, cut for warm days and washed soft.";
  const id = await editorPages.create(name, { heading: "The linen page", description: line });
  try {
    const canvas = await openCanvas(page, await editorPages.code(id));
    await expect(canvas.locator('[data-frame="page"] h1 + p')).toHaveText(line);
    await dragBlock(page, "Hero");
    await canvas.locator('[data-block="hero"] h2').first().click();
    await page
      .getByRole("textbox", { name: en.blocks.hero.title, exact: true })
      .filter({ visible: true })
      .fill("Under the line");
    const editor = editorControls(page);
    await editor.publish.click();
    await expect(editor.notice).toHaveText(`${en.editor.publishedAs} 1.`);
    await expectLivePage(page, canvas, browser, baseURL ?? "", `/e2e-editor-${name}`, 1);
  } finally {
    await editorPages.remove(name);
  }
});
