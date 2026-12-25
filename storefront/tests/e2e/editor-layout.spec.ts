import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import {
  canvasAtRest,
  E2E_HERO_TITLE,
  editorEntryCode,
  heroTree,
  saveFixtureDraft,
} from "./support/editor";

// The editor's layout (#328; spec 04, section 6), in both projects: one header row, the block list
// closed on a page with blocks, the canvas taking the rest of the window, and every command of the
// header reachable by keyboard. Against local Magento these tests only read the fixtures' `e2e-cms`.

/** The canvas before #328 at 1440 × 900: 710 × 526 px (the issue's measurement). */
const CANVAS_BEFORE = 710 * 526;

async function openEditor(page: Page) {
  const { code, id } = await editorEntryCode();
  if (process.env.E2E_ORIGIN === "fixtures") await saveFixtureDraft(id, heroTree(E2E_HERO_TITLE));
  await page.goto(`/editor/enter?code=${code}`);
  await expect(page.locator('[data-slot="editor-workspace"]')).toHaveAttribute(
    "data-state",
    "ready",
  );
  const canvas = page.frameLocator('[data-slot="editor-canvas"] iframe');
  await expect(canvas.locator('[data-block="hero"]').first()).toBeVisible();
}

/** The canvas's iframe box and the zoom Puck draws the page at (its root's scale). */
async function measure(page: Page) {
  const box = await page.locator('[data-slot="editor-canvas"] iframe').boundingBox();
  if (!box) throw new Error("no canvas");
  const zoom = await page
    .locator("#puck-canvas-root")
    .evaluate((root) => new DOMMatrixReadOnly(getComputedStyle(root).transform).a);
  return { width: box.width, height: box.height, zoom };
}

/** Presses Tab until `target` has the focus (at most 12 times). */
async function tabTo(page: Page, target: ReturnType<Page["locator"]>) {
  for (let step = 0; step < 12; step += 1) {
    if (await target.evaluate((element) => element === document.activeElement)) return;
    await page.keyboard.press("Tab");
  }
  await expect(target).toBeFocused();
}

for (const size of [
  { width: 1440, height: 900 },
  { width: 1280, height: 800 },
]) {
  test.describe(`at ${size.width} × ${size.height}`, () => {
    test.use({ viewport: size });

    test("the canvas takes the window below one header row", async ({ page }) => {
      await openEditor(page);
      const header = page.locator('[data-slot="editor-header"]');
      await expect(header).toBeVisible();
      // One row: Puck's own header is replaced, and the page has no bar of its own above it.
      expect((await header.boundingBox())?.height).toBeLessThanOrEqual(64);
      expect((await header.boundingBox())?.y).toBe(0);
      await expect(page.getByRole("heading", { level: 1, name: en.editor.title })).toHaveClass(
        /sr-only/,
      );
      // The block list starts closed on a page with blocks.
      await expect(page.getByRole("button", { name: en.editor.toggleBlocks })).toHaveAttribute(
        "aria-pressed",
        "false",
      );
      await expect(page.getByTestId("drawer-item:Hero").filter({ visible: true })).toHaveCount(0);

      // Puck zooms once its frame has its size.
      await expect
        .poll(async () => (await measure(page)).zoom, { timeout: 10_000 })
        .toBeLessThan(1);
      const { width, height, zoom } = await measure(page);
      test.info().annotations.push({
        type: "canvas",
        description: `${Math.round(width)} × ${Math.round(height)} px, zoom ${Math.round(zoom * 100)} %`,
      });
      await test.info().attach(`editor-${size.width}x${size.height}`, {
        body: await page.screenshot(),
        contentType: "image/png",
      });
      expect(height).toBeGreaterThanOrEqual(size.height - 160);
      if (size.width === 1440) {
        // #328's measure: at least twice the canvas's area before, the desktop page at 75 % or more.
        expect(width * height).toBeGreaterThanOrEqual(2 * CANVAS_BEFORE);
        expect(zoom).toBeGreaterThanOrEqual(0.75);
      }
    });
  });
}

test("every command of the header is reachable by keyboard", async ({ page }) => {
  await openEditor(page);
  const header = page.locator('[data-slot="editor-header"]');
  // Tab from the header's first button reaches More.
  await header.getByRole("button", { name: en.editor.toggleBlocks }).focus();
  const more = page.locator('[data-slot="editor-more"]');
  await tabTo(page, more);

  await page.keyboard.press("Enter");
  const menu = page.locator('[data-slot="editor-more-menu"]');
  await expect(menu).toBeVisible();
  for (const name of [
    en.editor.discard,
    en.editor.revisions,
    en.editor.fullPreview,
    en.editor.close,
  ]) {
    await expect(menu.getByRole("button", { name, exact: true })).toBeVisible();
  }
  await page.keyboard.press("Escape");
  await expect(menu).toBeHidden();
  await expect(more).toBeFocused();

  // Revisions, by keyboard alone: its list opens in a dialog.
  await page.keyboard.press("Enter");
  const revisions = menu.getByRole("button", { name: en.editor.revisions, exact: true });
  await tabTo(page, revisions);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: en.editor.revisions });
  await expect(dialog.getByRole("region", { name: en.editor.revisions })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
});

// #573: the field panel opened at Puck's own width (290 px at this window) and narrowed to ours after
// the page had been painted, and the canvas zoomed again.
test("the field panel has its width from the first paint", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.addInitScript(() => {
    const widths: string[] = [];
    Object.assign(window, { panelWidths: widths });
    const sample = () => {
      const layout = document.querySelector('[class*="PuckLayout-inner"]');
      const columns = layout ? getComputedStyle(layout).gridTemplateColumns.split(" ") : [];
      const width = columns.at(-1);
      if (width && widths.at(-1) !== width) widths.push(width);
      requestAnimationFrame(sample);
    };
    sample();
  });
  await openEditor(page);
  await canvasAtRest(page);
  const widths = await page.evaluate(
    () => (window as unknown as { panelWidths: string[] }).panelWidths,
  );
  expect(widths).toEqual(["256px"]);
});
