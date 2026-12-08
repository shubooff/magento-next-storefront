import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import {
  MOTION,
  motionFailures,
  propertyFailures,
  reducedMotionFailures,
  markAnimations,
  runningAnimations,
} from "./motion";
import type { RunningAnimation } from "./motion";

// Opening and closing a sheet (spec 11, section 5.3): the open and close animations against
// duration-slow and ease-standard, focus moving in and back to the trigger, aria-modal, the scroll
// lock (#409), and reduced motion. Reused by every drawer (the menu drawer here; the filter and cart drawers later).

export type DrawerReport = {
  open: RunningAnimation[];
  close: RunningAnimation[];
  failures: string[];
};

type Drawer = {
  trigger: (page: Page) => ReturnType<Page["locator"]>;
  dialog: (page: Page) => ReturnType<Page["locator"]>;
  /** The drawer's own close button. */
  close?: (page: Page) => ReturnType<Page["locator"]>;
  /**
   * Opened and closed once before the check: a dialog whose code loads on its first open (the
   * full-screen gallery, spec 11 section 1.1) starts its animation after that load, which the
   * check's 200 ms window is not about. The motion checked is the same on every open.
   */
  warm?: boolean;
  /** Its moving parts, where they are not a sheet's (PANELS). */
  panels?: string;
};

/**
 * The sheet's own moving parts: the panel and its scrim (components/ui/sheet.tsx), and the
 * full-screen gallery's dialog (DS-8).
 */
const PANELS =
  '[data-slot="sheet-overlay"], [data-slot="sheet-content"], [data-slot="full-screen-gallery"]';

export const DRAWERS: Record<string, Drawer> = {
  "menu-drawer": {
    // Not by role: once the drawer is open the page behind it is hidden from the accessibility tree.
    trigger: (page) => page.locator('[data-slot="mobile-nav-trigger"]').first(),
    dialog: (page) => page.getByRole("dialog", { name: en.header.menu }),
    close: (page) =>
      page
        .getByRole("dialog", { name: en.header.menu })
        .getByRole("button", { name: en.header.closeMenu }),
  },
  "full-screen-gallery": {
    trigger: (page) => page.locator('[data-slot="gallery-open"]').first(),
    dialog: (page) => page.locator('[role="dialog"][data-slot="full-screen-gallery"]'),
    close: (page) =>
      page
        .locator('[data-slot="full-screen-gallery"]')
        .getByRole("button", { name: en.product.closeFullScreen }),
    warm: true,
  },
  // The command palette (DS-9): opened from the header's search box, a link with the shortcut.
  "search-palette": {
    trigger: (page) => page.locator('header [data-slot="search-link"]').first(),
    dialog: (page) => page.locator('[role="dialog"][data-slot="search-palette"]'),
    close: (page) =>
      page.locator('[data-slot="search-palette"]').getByRole("button", { name: en.search.close }),
    panels: '[data-slot="dialog-overlay"], [data-slot="search-palette"]',
  },
  "filter-drawer": {
    trigger: (page) => page.locator('[data-slot="filter-drawer-trigger"]').first(),
    dialog: (page) => page.getByRole("dialog", { name: en.listing.filters }),
    close: (page) =>
      page
        .getByRole("dialog", { name: en.listing.filters })
        .getByRole("button", { name: en.listing.closeFilters }),
  },
};

/**
 * The panel's and scrim's animations after an action, read while they run: a sheet starts its
 * transition a frame or two after the action (its starting style is set first), so this waits up
 * to 200 ms for one to start, and reports none if none does.
 */
async function animationsAfter(
  page: Page,
  action: () => Promise<void>,
  panels = PANELS,
): Promise<RunningAnimation[]> {
  await markAnimations(page);
  await action();
  const deadline = Date.now() + 200;
  const read = () => runningAnimations(page, undefined, panels, { since: true });
  let found = await read();
  while (!found.length && Date.now() < deadline) {
    await page.evaluate(() => new Promise((resolve) => requestAnimationFrame(resolve)));
    found = await read();
  }
  return found;
}

/**
 * Where a wheel would reach the page behind an open dialog: a point on the scrim beside the panel
 * (its widest free strip of the viewport), or the dialog's centre when it covers the viewport (a
 * full-screen dialog that does not scroll passes the wheel on to the page).
 */
export function wheelPoint(
  box: { x: number; y: number; width: number; height: number } | null,
  viewport: { width: number; height: number },
): { x: number; y: number } {
  if (!box) return { x: viewport.width / 2, y: viewport.height / 2 };
  const right = viewport.width - (box.x + box.width);
  const bottom = viewport.height - (box.y + box.height);
  const strips = [
    { room: box.x, point: { x: box.x / 2, y: viewport.height / 2 } },
    { room: right, point: { x: viewport.width - right / 2, y: viewport.height / 2 } },
    { room: box.y, point: { x: viewport.width / 2, y: box.y / 2 } },
    { room: bottom, point: { x: viewport.width / 2, y: viewport.height - bottom / 2 } },
  ].sort((a, b) => b.room - a.room);
  return strips[0]!.room >= 8
    ? strips[0]!.point
    : { x: box.x + box.width / 2, y: box.y + box.height / 2 };
}

const WHEEL_PX = 400;
/** The least room to scroll that shows a page moving (the shell's test page has 142 px). */
const MIN_ROOM_PX = 32;
const scrollY = (page: Page) => page.evaluate(() => window.scrollY);

/**
 * The scroll lock (spec 11, section 5.3): while the dialog is open, a wheel over the scrim leaves
 * the page behind where it was. The page must have room to scroll, or the check proves nothing.
 */
async function scrollLockFailures(
  page: Page,
  dialog: ReturnType<Page["locator"]>,
): Promise<{ failures: string[]; point: { x: number; y: number } }> {
  const point = wheelPoint(await dialog.boundingBox(), page.viewportSize()!);
  const room = await page.evaluate(
    () => document.documentElement.scrollHeight - document.documentElement.clientHeight,
  );
  if (room < MIN_ROOM_PX) {
    return {
      point,
      failures: [`the page behind has ${room} px to scroll: too little to check the scroll lock`],
    };
  }
  const before = await scrollY(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, WHEEL_PX);
  await page.waitForTimeout(MOTION.slow);
  const moved = (await scrollY(page)) - before;
  await page.mouse.move(0, 0);
  return {
    point,
    failures: moved
      ? [`the page behind scrolled ${moved} px under the open dialog (no scroll lock)`]
      : [],
  };
}

/**
 * The scroll lock's control: with the dialog closed, the same wheel scrolls the page, so a page
 * that stood still while it was open was held by the lock. The page is put back at its top.
 */
async function wheelScrollsFailures(
  page: Page,
  point: { x: number; y: number },
): Promise<string[]> {
  const before = await scrollY(page);
  await page.mouse.move(point.x, point.y);
  await page.mouse.wheel(0, WHEEL_PX);
  await page.waitForTimeout(MOTION.slow);
  const moved = (await scrollY(page)) - before;
  await page.mouse.move(0, 0);
  await page.evaluate(() => window.scrollTo(0, 0));
  return moved > 0
    ? []
    : [
        "with the dialog closed the same wheel does not scroll the page either: the scroll lock check proves nothing",
      ];
}

/** Opens and closes the drawer with the keyboard and reports its motion and focus. */
export async function drawerReport(
  page: Page,
  name: string,
  reduced: boolean,
): Promise<DrawerReport> {
  const drawer = DRAWERS[name];
  if (!drawer) throw new Error(`no drawer named ${name}`);
  const trigger = drawer.trigger(page);
  const dialog = drawer.dialog(page);
  if (drawer.warm) {
    await trigger.click();
    await dialog.waitFor({ state: "visible" });
    await page.keyboard.press("Escape");
    await dialog.waitFor({ state: "hidden" });
    await page.mouse.move(0, 0);
  }
  await trigger.focus();
  const open = await animationsAfter(page, () => page.keyboard.press("Enter"), drawer.panels);
  await dialog.waitFor({ state: "visible" });
  const failures: string[] = [];
  // Modal: aria-modal on the dialog, or the page behind it inert or hidden from assistive tech.
  const modal =
    (await dialog.getAttribute("aria-modal")) === "true" ||
    (await trigger.evaluate((element) =>
      Boolean(element.closest('[inert], [aria-hidden="true"]')),
    ));
  if (!modal) failures.push("the page behind the open drawer is neither inert nor aria-hidden");
  if (!(await dialog.evaluate((element) => element.contains(document.activeElement)))) {
    failures.push("focus did not move into the drawer");
  }
  await page.waitForTimeout(MOTION.slow * 2);
  const lock = await scrollLockFailures(page, dialog);
  failures.push(...lock.failures);
  const close = await animationsAfter(page, () => page.keyboard.press("Escape"), drawer.panels);
  await dialog.waitFor({ state: "hidden" });
  if (!(await trigger.evaluate((element) => element === document.activeElement))) {
    failures.push("focus did not return to the trigger after Escape");
  }
  if (drawer.close) {
    await trigger.press("Enter");
    await dialog.waitFor({ state: "visible" });
    await page.waitForTimeout(MOTION.slow * 2);
    await drawer.close(page).click();
    await dialog.waitFor({ state: "hidden" });
    if (!(await trigger.evaluate((element) => element === document.activeElement))) {
      failures.push("focus did not return to the trigger after the close button");
    }
  }
  if (!lock.failures.length) failures.push(...(await wheelScrollsFailures(page, lock.point)));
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

export function describeAnimations(label: string, animations: RunningAnimation[]): string[] {
  return animations.map(
    (animation) =>
      `${label}: ${animation.target} ${animation.kind} ${animation.property} ${animation.duration} ms ${animation.easing}`,
  );
}
