import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { homePageIdentifier } from "@/lib/store/config";

import {
  canvasBoxes,
  expectLivePage,
  expectSameBoxes,
  liveBoxes,
  openCanvas,
  viewport,
} from "../support/canvas-boxes";
import { E2E_CMS_BLOCKS_PAGE, editorEntryCode } from "../support/editor";
import { graphqlGet } from "../support/magento";

// #329 against local Magento (spec 04, section 6): the editor canvas draws the page around the blocks
// as the shop does, so each block sits where it will on the shop. The canvas lays the page out at the
// Puck viewport's width inside its iframe (its zoom scales the iframe, not the layout), so a block's
// box in the iframe is compared with the same block's box on the live page in a window of that width.
// Only horizontal positions and the first block's offset below the breadcrumb are compared: the
// canvas previews products and images with placeholders, so heights differ. Both tests only read:
// the fixtures' `e2e-cms-blocks` and the demo's home page. A page with a heading and a description
// (#365) is in editor-preview.spec.ts. A block type is matched with its first
// occurrence on each side, so a draft that differs from the published tree does not break the test.

async function openEditor(page: Page, identifier: string) {
  const { code } = await editorEntryCode(0, identifier);
  const canvas = await openCanvas(page, code);
  await expect(canvas.locator("[data-block]").first()).toBeVisible();
  return canvas;
}

test("a CMS page's blocks sit in the live page's column at each Puck viewport", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(90_000);
  const canvas = await openEditor(page, E2E_CMS_BLOCKS_PAGE);
  // Magento's part of the page is drawn read-only: the breadcrumb.
  await expect(canvas.locator('[data-frame="page"] [data-set-in-magento] nav')).toBeVisible();

  await expectLivePage(page, canvas, browser, baseURL ?? "", `/${E2E_CMS_BLOCKS_PAGE}`);
});

test("the home page's bands span the canvas, their content in the live page's column", async ({
  page,
  browser,
  baseURL,
}) => {
  test.setTimeout(60_000);
  const { storeConfig } = await graphqlGet<{ storeConfig: { cms_home_page: string | null } }>(
    "{ storeConfig { cms_home_page } }",
  );
  const home = homePageIdentifier(storeConfig.cms_home_page);
  test.skip(home === null, "the store names no home page");
  const canvas = await openEditor(page, home ?? "");
  await viewport(page, canvas, "Large", 1280);

  const onCanvas = await canvasBoxes(canvas, "home");
  const bands = await canvas
    .locator('[data-frame="home"] [data-bleed] > [data-puck-component] > [data-band]')
    .evaluateAll((elements) =>
      elements.map((element) => {
        const box = element.getBoundingClientRect();
        return [Math.round(box.left), Math.round(box.width)];
      }),
    );
  expect(bands.length).toBeGreaterThanOrEqual(2);
  for (const band of bands) expect(band).toEqual([0, 1280]);

  const live = await liveBoxes(browser, baseURL ?? "", "/", 1280);
  expectSameBoxes(onCanvas, live.boxes, "home");
});
