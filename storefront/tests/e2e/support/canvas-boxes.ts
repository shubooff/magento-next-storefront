import { expect } from "@playwright/test";
import type { Browser, FrameLocator, Page } from "@playwright/test";

// The editor canvas against the live page, block by block (#329): what the local-Magento specs
// editor-canvas.spec.ts and editor-preview.spec.ts compare.

/** Puck's viewports, by the label of their button. */
export const VIEWPORTS = [
  ["Small", 360],
  ["Medium", 768],
  ["Large", 1280],
] as const;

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

export async function canvasBoxes(canvas: FrameLocator, frame: string) {
  return canvas.locator(`[data-frame="${frame}"]`).evaluate(boxesIn);
}

export async function liveBoxes(browser: Browser, baseURL: string, path: string, width: number) {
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
export async function viewport(page: Page, canvas: FrameLocator, label: string, width: number) {
  const html = canvas.locator("html");
  // Puck disables the active viewport's button.
  if ((await html.evaluate((element) => element.clientWidth)) !== width) {
    await page.getByTitle(`Switch to ${label} viewport`).click();
  }
  await expect.poll(() => canvas.locator("html").evaluate((html) => html.clientWidth)).toBe(width);
}

/** Opens the editor with an entry code; answers its canvas once the workspace is ready. */
export async function openCanvas(page: Page, code: string) {
  await page.goto(`/editor/enter?code=${code}`);
  await expect(page.locator('[data-slot="editor-workspace"]')).toHaveAttribute(
    "data-state",
    "ready",
    { timeout: 15_000 },
  );
  return page.frameLocator('[data-slot="editor-canvas"] iframe');
}

export function expectSameBoxes(
  canvas: Record<string, Box>,
  live: Record<string, Box>,
  at: string,
  atLeast = 3,
) {
  const types = Object.keys(live).filter((type) => type in canvas);
  expect(types.length, `${at}: blocks on both sides`).toBeGreaterThanOrEqual(atLeast);
  for (const type of types) {
    const [a, b] = [canvas[type], live[type]];
    expect(Math.abs(a.left - b.left), `${at} ${type} left`).toBeLessThanOrEqual(1);
    expect(Math.abs(a.width - b.width), `${at} ${type} width`).toBeLessThanOrEqual(1);
    if (a.inner !== null && b.inner !== null) {
      expect(Math.abs(a.inner - b.inner), `${at} ${type} heading`).toBeLessThanOrEqual(1);
    }
  }
}

/** At each Puck viewport: the blocks' boxes, and the first block's offset below the breadcrumb, are the live page's. */
export async function expectLivePage(
  page: Page,
  canvas: FrameLocator,
  browser: Browser,
  baseURL: string,
  path: string,
  atLeast?: number,
) {
  for (const [label, width] of VIEWPORTS) {
    await viewport(page, canvas, label, width);
    const onCanvas = await canvasBoxes(canvas, "page");
    const offset = await canvas.locator('[data-frame="page"]').evaluate((element) => {
      const trail = element.querySelector("nav")?.getBoundingClientRect();
      const first = element.querySelector("[data-block]")?.getBoundingClientRect();
      return trail && first ? Math.round(first.top - trail.top) : null;
    });
    const live = await liveBoxes(browser, baseURL, path, width);
    expectSameBoxes(onCanvas, live.boxes, label, atLeast);
    expect(offset, `${label}: first block below the breadcrumb`).toBe(live.offset);
  }
}
