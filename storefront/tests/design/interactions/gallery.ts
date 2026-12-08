import type { Page } from "@playwright/test";

import { DRAWERS, drawerReport } from "./drawers";
import type { DrawerReport } from "./drawers";

// The full-screen gallery (DS-8, the board "Product · desktop · full-screen gallery"): the
// drawer check (open with Enter, Esc and Close return focus to the trigger, modal, motion against
// duration-slow), then what the board's note asks of it: the arrow keys and a swipe move, a
// double-click zooms through a CSS transform and back.

const COUNT = '[data-slot="full-screen-gallery"] .figure';
const STAGE = '[data-slot="full-screen-stage"]';

export async function galleryReport(
  page: Page,
  name: string,
  reduced: boolean,
): Promise<DrawerReport> {
  const report = await drawerReport(page, name, reduced);
  const failures = [...report.failures];
  const drawer = DRAWERS[name]!;
  const dialog = drawer.dialog(page);
  await drawer.trigger(page).click();
  await dialog.waitFor({ state: "visible" });
  const count = page.locator(COUNT);
  const first = (await count.textContent())?.trim() ?? "";
  if (!/^1 \/ \d+$/.test(first)) failures.push(`the count reads "${first}", not "1 / N"`);
  await page.keyboard.press("ArrowRight");
  if ((await count.textContent())?.trim().split(" ")[0] !== "2") {
    failures.push("ArrowRight did not move to the second image");
  }
  await page.keyboard.press("ArrowLeft");
  if ((await count.textContent())?.trim().split(" ")[0] !== "1") {
    failures.push("ArrowLeft did not move back to the first image");
  }
  const box = (await page.locator(STAGE).boundingBox())!;
  const y = box.y + box.height / 2;
  await page.mouse.move(box.x + box.width * 0.75, y);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.5, y, { steps: 5 });
  await page.mouse.move(box.x + box.width * 0.25, y, { steps: 5 });
  await page.mouse.up();
  if ((await count.textContent())?.trim().split(" ")[0] !== "2") {
    failures.push("a swipe to the left did not move to the next image");
  }
  const zoomed = () =>
    page
      .locator(`${STAGE} > div`)
      .first()
      .evaluate((element) => getComputedStyle(element).transform);
  await page.mouse.dblclick(box.x + box.width / 2, y);
  await page.waitForTimeout(400);
  if ((await zoomed()) === "none" || (await zoomed()).startsWith("matrix(1, 0, 0, 1,")) {
    failures.push("a double-click did not zoom in");
  }
  await page.mouse.dblclick(box.x + box.width / 2, y);
  await page.waitForTimeout(400);
  if (!(await zoomed()).startsWith("matrix(1, 0, 0, 1,")) {
    failures.push("a second double-click did not zoom back out");
  }
  await page.keyboard.press("Escape");
  await dialog.waitFor({ state: "hidden" });
  return { ...report, failures: [...new Set(failures)] };
}
