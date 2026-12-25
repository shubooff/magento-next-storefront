import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";
import { ACCEPTANCE } from "@/tests/fixtures/cms/acceptance-tree";

import { openAcceptance } from "./support/editor";

// The block set in the editor (P3-6; spec 04, section 4.4), in both projects: Puck's drawer offers
// the block set, and each block's acceptance example renders its shared view on the canvas, its
// products and categories from P3-7's editor lookups. Against local Magento the editor opens
// Shubo_E2eFixtures' `e2e-cms-blocks` and only reads; against the fixture origin the same tree is
// seeded as a draft. A field edit is in fixture-origin/editor-blocks.spec.ts.

const LABELS = [
  en.blocks.hero.label,
  en.blocks.richText.label,
  en.blocks.mediaText.label,
  en.blocks.productCarousel.label,
  en.blocks.productGrid.label,
  en.blocks.categoryTiles.label,
  en.blocks.specTable.label,
  en.blocks.banner.label,
  en.blocks.uspBar.label,
  en.blocks.faq.label,
  en.blocks.video.label,
  en.blocks.columns.label,
  en.blocks.brandStrip.label,
  en.blocks.image.label,
  en.blocks.promo.label,
  en.blocks.linkList.label,
  en.blocks.notice.label,
];

test("Puck's drawer offers the block set", async ({ page }) => {
  const canvas = await openAcceptance(page, 9200);
  await expect(canvas.locator('[data-block="hero"]')).toBeVisible();
  const editor = page.locator('[data-slot="editor-canvas"]');
  // The block list starts closed on a page with blocks (#328); the header's toggle opens it.
  await page.getByRole("button", { name: en.editor.toggleBlocks }).click();
  for (const label of LABELS) {
    await expect(editor.getByText(label, { exact: true }).first(), label).toBeVisible();
  }
});

test("every block's acceptance example renders on the canvas", async ({ page }) => {
  const canvas = await openAcceptance(page, 9201);
  const block = (name: string) => canvas.locator(`[data-block="${name}"]`);

  await expect(block("usp-bar")).toContainText(ACCEPTANCE.usp);
  await expect(block("hero").getByRole("heading", { level: 2 })).toHaveText(ACCEPTANCE.heroTitle);
  await expect(block("hero").getByRole("link", { name: ACCEPTANCE.heroPrimary })).toHaveAttribute(
    "href",
    "/e2e/types",
  );
  await expect(block("hero").getByRole("img", { name: "A floral scarf" })).toBeAttached();
  await expect(block("category-tiles").getByRole("link")).toHaveText([
    "E2E product types",
    "E2E paging",
  ]);
  // The shop's own cards from the lookup: the deleted product left out and named above the block.
  const carousel = block("product-carousel");
  await expect(carousel.getByRole("heading", { level: 2 })).toHaveText(ACCEPTANCE.carouselHeading);
  await expect(carousel.locator('[data-slot="product-card"]')).toHaveCount(3);
  await expect(carousel.locator('[data-slot="product-card"]').first()).toContainText(
    /\$[\d,]+\.\d{2}/,
  );
  await expect(canvas.locator("[data-editor-missing]")).toContainText(
    "A product that was deleted (E2E-NO-SUCH-SKU)",
  );
  // Its arrows are there, invisible while every card fits (D-108).
  await expect(carousel.locator('[data-slot="carousel-controls"] button')).toHaveCount(2);
  await expect(block("banner")).toHaveAttribute("data-tone", "signal");
  await expect(
    block("media-text").getByRole("link", { name: ACCEPTANCE.mediaTextAction }),
  ).toHaveAttribute("href", "/e2e-cms");
  // The category grid's products are not read on the canvas: placeholders.
  const categoryGrid = block("product-grid").first();
  await expect(categoryGrid).toContainText(ACCEPTANCE.categoryGridHeading);
  await expect(categoryGrid.locator('ul[aria-busy="true"] > li')).toHaveCount(4);
  await expect(block("product-grid").nth(1).locator('[data-slot="product-card"]')).toHaveCount(2);
  // Puck's own rich-text editor, inline on the canvas.
  await expect(block("rich-text").first()).toContainText("We deliver in two to four working days.");
  await expect(block("spec-table").getByRole("rowheader")).toHaveText(["XS", "S"]);
  await expect(block("faq").getByRole("button", { name: ACCEPTANCE.faqQuestion })).toBeVisible();
  await expect(
    block("video").getByRole("button", { name: `Play video: ${ACCEPTANCE.videoTitle}` }),
  ).toBeVisible();
  // The store's brands, which the editor page reads.
  await expect(block("brand-strip").getByRole("list").getByRole("link")).toHaveText([
    "Northlane",
    "Atelier Vale",
    "Common Thread",
  ]);
  await expect(block("image").getByRole("link", { name: "A floral scarf" })).toHaveAttribute(
    "href",
    "/e2e/types",
  );
  await expect(block("image")).toContainText(ACCEPTANCE.imageCaption);
  // As wide as on the shop: the page's column, not the menu's.
  const promo = block("promo");
  await expect(promo.getByRole("link", { name: ACCEPTANCE.promoLabel })).toBeVisible();
  const widthOf = (name: string) =>
    block(name).evaluate((element) => element.getBoundingClientRect().width);
  expect(await widthOf("promo")).toBe(await widthOf("image"));
  await expect(block("link-list").getByRole("link")).toHaveText([
    ACCEPTANCE.linkAnchor,
    ACCEPTANCE.linkCategory,
    ACCEPTANCE.linkPage,
  ]);
  await expect(block("notice")).toContainText(ACCEPTANCE.noticeText);
  await expect(
    block("notice").getByRole("link", { name: ACCEPTANCE.noticeAction }),
  ).toHaveAttribute("href", "/e2e/paging");
  const columns = block("columns");
  await expect(columns).toContainText(ACCEPTANCE.columnStart);
  await expect(columns).toContainText(ACCEPTANCE.columnEnd);
});
