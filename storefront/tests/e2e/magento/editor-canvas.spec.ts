import { expect, test } from "@playwright/test";
import type { Browser, FrameLocator, Page } from "@playwright/test";

import { homePageIdentifier } from "@/lib/store/config";

import { E2E_CMS_BLOCKS_PAGE, editorEntryCode } from "../support/editor";
import { graphqlGet } from "../support/magento";

// #329 against local Magento (spec 04, section 6): the editor canvas draws the page around the blocks
// as the shop does, so each block sits where it will on the shop. The canvas lays the page out at the
// Puck viewport's width inside its iframe (its zoom scales the iframe, not the layout), so a block's
// box in the iframe is compared with the same block's box on the live page in a window of that width.
// Only horizontal positions and the first block's offset below the breadcrumb are compared: the
// canvas previews products and images with placeholders, so heights differ. Both tests only read:
// the fixtures' `e2e-cms-blocks` and the demo's home page. A block type is matched with its first
// occurrence on each side, so a draft that differs from the published tree does not break the test.

type Box = { readonly left: number; readonly width: number; readonly inner: number | null };

/** The first top-level block of each type in `root`: its box and its first heading's left edge. */
function boxesIn(root: Element): Record<string, Box> {
  const boxes: Record<string, Box> = {};
  for (const block of root.querySelectorAll<HTMLElement>("[data-block]")) {
    const type = block.dataset.block ?? "";
    if (type in boxes || block.parentElement?.closest("[data-block]")) continue;
    const box = block.getBoundingClientRect();
    const heading = block.querySelector("h1, h2")?.getBoundingClientRect();
    boxes[type] = {
      left: Math.round(box.left),
      width: Math.round(box.width),
      inner: heading ? Math.round(heading.left) : null,
    };
  }
  return boxes;
}

async function canvasBoxes(canvas: FrameLocator, frame: string) {
  return canvas.locator(`[data-frame="${frame}"]`).evaluate(boxesIn);
}

async function liveBoxes(browser: Browser, baseURL: string, path: string, width: number) {
  const context = await browser.newContext({ baseURL, viewport: { width, height: 900 } });
  const page = await context.newPage();
  await page.goto(path);
  const main = page.locator("main").first();
  await expect(main.locator("[data-block]").first()).toBeVisible();
  const boxes = await main.evaluate(boxesIn);
  // The first block's offset below the breadcrumb, where the page has one.
  const offset = await main.evaluate((element) => {
    const trail = element.querySelector("nav")?.getBoundingClientRect();
    const first = element.querySelector("[data-block]")?.getBoundingClientRect();
    return trail && first ? Math.round(first.top - trail.top) : null;
  });
  await context.close();
  return { boxes, offset };
}

/** Switches Puck's viewport and waits for the iframe to lay the page out at that width. */
async function viewport(page: Page, canvas: FrameLocator, label: string, width: number) {
  const html = canvas.locator("html");
  // Puck disables the active viewport's button.
  if ((await html.evaluate((element) => element.clientWidth)) !== width) {
    await page.getByTitle(`Switch to ${label} viewport`).click();
  }
  await expect.poll(() => canvas.locator("html").evaluate((html) => html.clientWidth)).toBe(width);
}

async function openEditor(page: Page, identifier: string) {
  const { code } = await editorEntryCode(0, identifier);
  await page.goto(`/editor/enter?code=${code}`);
  await expect(page.locator('[data-slot="editor-workspace"]')).toHaveAttribute(
    "data-state",
    "ready",
    { timeout: 15_000 },
  );
  const canvas = page.frameLocator('[data-slot="editor-canvas"] iframe');
  await expect(canvas.locator("[data-block]").first()).toBeVisible();
  return canvas;
}

function expectSameBoxes(canvas: Record<string, Box>, live: Record<string, Box>, at: string) {
  const types = Object.keys(live).filter((type) => type in canvas);
  expect(types.length, `${at}: blocks on both sides`).toBeGreaterThanOrEqual(3);
  for (const type of types) {
    const [a, b] = [canvas[type], live[type]];
    expect(Math.abs(a.left - b.left), `${at} ${type} left`).toBeLessThanOrEqual(1);
    expect(Math.abs(a.width - b.width), `${at} ${type} width`).toBeLessThanOrEqual(1);
    if (a.inner !== null && b.inner !== null) {
      expect(Math.abs(a.inner - b.inner), `${at} ${type} heading`).toBeLessThanOrEqual(1);
    }
  }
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

  for (const [label, width] of [
    ["Small", 360],
    ["Medium", 768],
    ["Large", 1280],
  ] as const) {
    await viewport(page, canvas, label, width);
    const onCanvas = await canvasBoxes(canvas, "page");
    const offset = await canvas.locator('[data-frame="page"]').evaluate((element) => {
      const trail = element.querySelector("nav")?.getBoundingClientRect();
      const first = element.querySelector("[data-block]")?.getBoundingClientRect();
      return trail && first ? Math.round(first.top - trail.top) : null;
    });
    const live = await liveBoxes(browser, baseURL ?? "", `/${E2E_CMS_BLOCKS_PAGE}`, width);
    expectSameBoxes(onCanvas, live.boxes, label);
    expect(offset, `${label}: first block below the breadcrumb`).toBe(live.offset);
  }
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
