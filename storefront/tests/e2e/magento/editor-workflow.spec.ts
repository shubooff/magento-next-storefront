import { randomBytes } from "node:crypto";

import { expect, test } from "@playwright/test";
import type { APIRequestContext, Page } from "@playwright/test";

import { en } from "@/messages/en";

import { dragBlock, editorControls, editorPages, testEditor } from "../support/editor";
import { requiredTestEnv } from "../support/env";
import { graphqlGet } from "../support/magento";

// Spec 04 checks 1, 2 (second half), 3, 7 and 8 against local Magento (P3-8). Every test writes only
// to a CMS page of its own (`e2e-editor-<name>`, Shubo_E2eFixtures), made at its start and deleted at
// its end with its document and revisions; the permission test uses the test admin `e2e-editor` in a
// role of its own, never an existing admin or role. Entry codes come from the fixtures' control route,
// as "Edit visually" makes them (the admin button and two-factor sign-in are P3-3's, checked there).
//
// Magento's cache bridge delivers a publish's tag to the storefront it is configured for (the local
// preview on port 3000), not to this test server; so after a publish the test sends the tag Magento
// emits (`cms_p_<id>`) to this server's manual revalidation endpoint, as the bridge would.

type Stored = { content: { type: string; props: Record<string, unknown> }[] };

const name = (base: string) => `${base}-${randomBytes(3).toString("hex")}`;

async function openPage(page: Page, id: number, asTestEditor = false) {
  const code = await editorPages.code(id, asTestEditor);
  await page.goto(`/editor/enter?code=${code}`);
  await expect(page.locator('[data-slot="editor-workspace"]')).toHaveAttribute(
    "data-state",
    "ready",
    { timeout: 15_000 },
  );
  return editorControls(page);
}

function heroHeading(page: Page) {
  return editorControls(page).canvas.locator('[data-block="hero"] h2');
}

async function setHeroTitle(page: Page, title: string) {
  await heroHeading(page).first().click();
  await page
    .getByRole("textbox", { name: en.blocks.hero.title, exact: true })
    .filter({ visible: true })
    .fill(title);
  await expect(heroHeading(page).first()).toHaveText(title);
}

/** Sends the tag a publish of page `id` emits to this server, as the cache bridge would. */
async function deliverTag(request: APIRequestContext, id: number) {
  const response = await request.post("/api/revalidate/manual", {
    headers: { authorization: `Bearer ${requiredTestEnv("OPS_TOKEN")}` },
    data: { tags: [`cms_p_${id}`] },
  });
  expect(response.status()).toBe(200);
}

async function publishedTree(
  identifier: string,
): Promise<{ json: string | null; rev: number | null }> {
  const { cmsPage } = await graphqlGet<{
    cmsPage: { blocks_json: string | null; blocks_revision: number | null } | null;
  }>("query ($id: String!) { cmsPage(identifier: $id) { blocks_json blocks_revision } }", {
    id: identifier,
  });
  return { json: cmsPage?.blocks_json ?? null, rev: cmsPage?.blocks_revision ?? null };
}

/** The public page shows `text` once a reload has the published tree (the cache refreshes behind). */
async function expectPublic(page: Page, path: string, text: string) {
  await expect(async () => {
    await page.goto(path);
    await expect(page.locator("main")).toContainText(text, { timeout: 1_000 });
  }).toPass({ timeout: 15_000 });
}

test("check 1, 3 and 7: build a page, save, publish, restore an earlier revision", async ({
  page,
  request,
}) => {
  test.setTimeout(120_000);
  const pageName = name("round-trip");
  const identifier = `e2e-editor-${pageName}`;
  const id = await editorPages.create(pageName);
  try {
    const editor = await openPage(page, id);
    await expect(editor.canvas.locator("[data-block]")).toHaveCount(0);

    // A Hero and a ProductCarousel with three products, dragged in with the mouse.
    await dragBlock(page, "Hero");
    await expect(editor.canvas.locator('[data-block="hero"]')).toHaveCount(1);
    await setHeroTitle(page, "Round trip, first");
    await dragBlock(page, "ProductCarousel");
    // With no products yet the canvas shows the block's placeholder, which selects it.
    const placeholder = editor.canvas.locator("[data-editor-empty]");
    await expect(placeholder).toHaveCount(1);
    await placeholder.click();
    const picker = page.locator('[data-field="product-picker"]').filter({ visible: true });
    await picker.getByRole("button", { name: en.editor.fields.addProducts }).click();
    const dialog = page.locator('[data-slot="picker-dialog"]');
    await dialog.getByRole("searchbox").fill("E2E Simple");
    for (const sku of ["E2E-SIMPLE", "E2E-CONFIG", "E2E-VIRTUAL"]) {
      await dialog.locator(`[data-result="${sku}"]`).click();
    }
    await dialog.getByRole("button", { name: "Add 3 selected" }).click();
    const carousel = editor.canvas.locator('[data-block="product-carousel"]');
    await expect(carousel.locator('[data-slot="product-card"]')).toHaveCount(3);

    await editor.save.click();
    await expect(editor.notice).toHaveText(en.editor.saved);

    // Check 3: a draft save changes nothing publicly. The shop is read in a tab of its own.
    expect(await publishedTree(identifier)).toEqual({ json: null, rev: null });
    const shop = await page.context().newPage();
    await shop.goto(`/${identifier}`);
    await expect(shop.locator("main")).not.toContainText("Round trip, first");

    // Check 1: publish; the public URL shows it, and the stored tree holds only references.
    await editor.publish.click();
    await expect(editor.notice).toHaveText(`${en.editor.publishedAs} 1.`);
    const first = await publishedTree(identifier);
    expect(first.rev).toBe(1);
    const stored = JSON.parse(first.json ?? "{}") as Stored;
    expect(stored.content.map((block) => block.type)).toEqual(["Hero", "ProductCarousel"]);
    const products = stored.content[1]!.props.products as Record<string, unknown>[];
    expect(products.map((p) => p.sku)).toEqual(["E2E-SIMPLE", "E2E-CONFIG", "E2E-VIRTUAL"]);
    for (const product of products)
      expect(Object.keys(product).sort()).toEqual(["id", "name", "sku"]);
    await deliverTag(request, id);
    await expectPublic(shop, `/${identifier}`, "Round trip, first");
    await expect(shop.locator('main [data-slot="product-card"]')).toHaveCount(3);

    // Check 7: publish a second revision, then restore the first and publish it.
    await setHeroTitle(page, "Round trip, second");
    await editor.publish.click();
    await expect(editor.notice).toHaveText(`${en.editor.publishedAs} 2.`);
    await deliverTag(request, id);
    await expectPublic(shop, `/${identifier}`, "Round trip, second");

    await editor.revisions.click();
    const list = page.getByRole("region", { name: en.editor.revisions });
    await list.getByRole("button", { name: `${en.editor.restore} 1` }).click();
    await expect(editor.notice).toHaveText(en.editor.restored);
    await expect(heroHeading(page)).toHaveText("Round trip, first");
    await editor.publish.click();
    await expect(editor.notice).toHaveText(`${en.editor.publishedAs} 3.`);
    await deliverTag(request, id);
    await expectPublic(shop, `/${identifier}`, "Round trip, first");
    await expect(shop.locator("main")).not.toContainText("Round trip, second");
  } finally {
    await editorPages.remove(pageName);
  }
});

test("check 8: two editors on the same page, the second save gets the conflict dialog", async ({
  browser,
}) => {
  const pageName = name("two-editors");
  const id = await editorPages.create(pageName);
  const first = await browser.newContext();
  const second = await browser.newContext();
  try {
    const one = await first.newPage();
    const two = await second.newPage();
    const editorOne = await openPage(one, id);
    const editorTwo = await openPage(two, id);
    await dragBlock(one, "Hero");
    await setHeroTitle(one, "From the first editor");
    await editorOne.save.click();
    await expect(editorOne.notice).toHaveText(en.editor.saved);

    await dragBlock(two, "Hero");
    await editorTwo.save.click();
    const dialog = two.locator('[data-slot="conflict-dialog"]');
    await expect(dialog).toBeVisible();
    await dialog.getByRole("button", { name: en.editor.loadTheirs }).click();
    await expect(heroHeading(two)).toHaveText("From the first editor");
  } finally {
    await first.close();
    await second.close();
    await editorPages.remove(pageName);
  }
});

test("check 2: taking the publish permission away fails the next publish without a new login", async ({
  page,
}) => {
  const pageName = name("permission");
  const id = await editorPages.create(pageName);
  try {
    await testEditor.set(true);
    const editor = await openPage(page, id, true);
    await dragBlock(page, "Hero");
    await setHeroTitle(page, "Allowed");
    await editor.publish.click();
    await expect(editor.notice).toHaveText(`${en.editor.publishedAs} 1.`);

    await testEditor.set(false);
    await setHeroTitle(page, "Not allowed");
    await editor.publish.click();
    // The draft is still saved (edit stays allowed); Magento refuses the publish itself.
    await expect(editor.notice).toHaveText(en.editor.denied);
    await expect(editor.published).toHaveText(`${en.editor.published} 1`);
    await expect(page.locator('[data-slot="editor-workspace"]')).toHaveAttribute(
      "data-state",
      "ready",
    );
    expect((await publishedTree(`e2e-editor-${pageName}`)).rev).toBe(1);
  } finally {
    await editorPages.remove(pageName);
    await testEditor.remove();
  }
});
