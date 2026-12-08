import type { Locator, Page } from "@playwright/test";

import { colourDistance, toOklab } from "@/scripts/design/colour.mjs";
import { TOLERANCE } from "@/scripts/design/compare.mjs";

import type { DrawerReport } from "./drawers";
import {
  MOTION,
  markAnimations,
  motionFailures,
  propertyFailures,
  reducedMotionFailures,
  runningAnimations,
} from "./motion";
import type { RunningAnimation } from "./motion";

// Opening and closing the mega menu (spec 11, section 5.3; "Header · desktop · mega menu open"):
// the panel and its overlay against duration-slow and ease-standard, the panel across the header's
// width directly under it, the flat --overlay scrim (no blur, spec 11 section 1.1), focus moving
// into the panel with Tab and back to the entry on Escape, the overlay closing it, and reduced
// motion. A disclosure menu, not a modal: focus stays on the entry until the shopper moves it.

type Menu = {
  trigger: (page: Page) => Locator;
  panel: (page: Page) => Locator;
  overlay: (page: Page) => Locator;
};

const PANELS = '[data-slot="navigation-menu-overlay"], [data-slot="navigation-menu-panel"]';

export const MENUS: Record<string, Menu> = {
  "mega-menu": {
    trigger: (page) =>
      page.locator('[data-slot="mega-menu"] [data-slot="navigation-menu-trigger"]').first(),
    panel: (page) => page.locator('[data-slot="navigation-menu-panel"]'),
    overlay: (page) => page.locator('[data-slot="navigation-menu-overlay"]'),
  },
};

async function animationsAfter(
  page: Page,
  action: () => Promise<void>,
): Promise<RunningAnimation[]> {
  await markAnimations(page);
  await action();
  const deadline = Date.now() + 200;
  const read = () => runningAnimations(page, undefined, PANELS, { since: true });
  let found = await read();
  while (!found.length && Date.now() < deadline) {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    found = await read();
  }
  return found;
}

/** Where the open panel sits and what the overlay looks like. */
async function geometryFailures(page: Page, menu: Menu): Promise<string[]> {
  const failures: string[] = [];
  const header = (await page.locator('header[data-slot="header"]').boundingBox())!;
  const panel = (await menu.panel(page).boundingBox())!;
  const width = await page.evaluate(() => document.documentElement.clientWidth);
  if (Math.abs(panel.x) > TOLERANCE.boxPx || Math.abs(panel.width - width) > TOLERANCE.boxPx) {
    failures.push(`panel x ${panel.x} width ${panel.width} → x 0 width ${width}`);
  }
  // The panel covers the header's bottom rule.
  const top = header.y + header.height - 1;
  if (Math.abs(panel.y - top) > TOLERANCE.boxPx) failures.push(`panel y ${panel.y} → ${top}`);
  const overlay = await menu.overlay(page).evaluate((element) => {
    const style = getComputedStyle(element);
    const probe = document.createElement("span");
    probe.style.color = "var(--overlay)";
    document.body.append(probe);
    const expected = getComputedStyle(probe).color;
    probe.remove();
    return {
      background: style.backgroundColor,
      expected,
      blur: `${style.backdropFilter} ${style.filter}`,
    };
  });
  if (colourDistance(toOklab(overlay.background), toOklab(overlay.expected)) > TOLERANCE.colour) {
    failures.push(`overlay background ${overlay.background} → ${overlay.expected} (--overlay)`);
  }
  if (/blur/.test(overlay.blur)) failures.push(`overlay filters ${overlay.blur} → none`);
  return failures;
}

/** Opens the menu with the keyboard, then closes it with Escape and with the overlay. */
export async function menuReport(
  page: Page,
  name: string,
  reduced: boolean,
): Promise<DrawerReport> {
  const menu = MENUS[name];
  if (!menu) throw new Error(`no menu named ${name}`);
  const trigger = menu.trigger(page);
  const panel = menu.panel(page);
  const failures: string[] = [];
  await trigger.focus();
  const open = await animationsAfter(page, () => page.keyboard.press("Enter"));
  await panel.waitFor({ state: "visible" });
  if ((await trigger.getAttribute("aria-expanded")) !== "true") {
    failures.push("the entry's aria-expanded is not true while its panel is open");
  }
  await page.waitForTimeout(MOTION.slow * 2);
  failures.push(...(await geometryFailures(page, menu)));
  await page.keyboard.press("Tab");
  if (!(await panel.evaluate((element) => element.contains(document.activeElement)))) {
    failures.push("Tab from the open entry did not move focus into the panel");
  }
  const close = await animationsAfter(page, () => page.keyboard.press("Escape"));
  await panel.waitFor({ state: "hidden" });
  if (!(await trigger.evaluate((element) => element === document.activeElement))) {
    failures.push("focus did not return to the entry after Escape");
  }
  if ((await trigger.getAttribute("aria-expanded")) !== "false") {
    failures.push("the entry's aria-expanded is not false after Escape");
  }
  // The overlay closes it too.
  await trigger.press("Enter");
  await panel.waitFor({ state: "visible" });
  await page.waitForTimeout(MOTION.slow * 2);
  const viewport = page.viewportSize()!;
  await page.mouse.click(viewport.width / 2, viewport.height - 4);
  if (
    !(await panel.waitFor({ state: "hidden", timeout: 2000 }).then(
      () => true,
      () => false,
    ))
  ) {
    failures.push("a click on the overlay did not close the panel");
  }
  if (reduced) {
    failures.push(...reducedMotionFailures([...open, ...close]));
  } else {
    if (!open.length) failures.push("opening started no animation");
    if (!close.length) failures.push("closing started no animation");
    failures.push(...motionFailures(open, MOTION.slow).map((m) => `open: ${m}`));
    failures.push(...motionFailures(close, MOTION.slow).map((m) => `close: ${m}`));
  }
  failures.push(...propertyFailures([...open, ...close]));
  return { open, close, failures: [...new Set(failures)] };
}
