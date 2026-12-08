import type { Page } from "@playwright/test";

import type { DrawerReport } from "./drawers";
import {
  markAnimations,
  MOTION,
  motionFailures,
  reducedMotionFailures,
  runningAnimations,
} from "./motion";

// The CMS blocks that move or open (DS-11, the Home and CmsPage boards; spec 07 §6, spec 11 §1.1):
// the BrandStrip's loop and its pauses, the carousel's arrows, and the FAQ's answers.

export const STRIP = '[data-block="brand-strip"]';
const TRACK = `${STRIP} [data-slot="brand-strip-track"]`;
/** The loop's one exception to the duration tokens (spec 11 §5.3): 40 s, linear, endless. */
const LOOP_MS = 40_000;

type TrackState = { name: string; playState: string; duration: number; easing: string } | null;

async function trackAnimation(page: Page): Promise<TrackState> {
  return page.evaluate((selector) => {
    const track = document.querySelector(selector);
    const animation = track
      ?.getAnimations()
      .find((item) => (item as CSSAnimation).animationName !== undefined) as
      | CSSAnimation
      | undefined;
    if (!animation) return null;
    const timing = animation.effect?.getComputedTiming();
    return {
      name: animation.animationName,
      playState: animation.playState,
      duration: Number(timing?.duration ?? 0),
      easing: getComputedStyle(track!).animationTimingFunction,
    };
  }, TRACK);
}

const translateX = (page: Page) =>
  page.evaluate(
    (selector) => new DOMMatrix(getComputedStyle(document.querySelector(selector)!).transform).m41,
    TRACK,
  );

/**
 * The BrandStrip: moving, its track loops by `transform` in 40 s, linear and endless, and stands
 * still while hovered, after its Pause button (which then reads "Play"), and back at its start while
 * a brand holds keyboard focus. Under reduced motion nothing runs and the track stands at its start.
 */
export async function brandStripReport(
  page: Page,
  _name: string,
  reduced: boolean,
): Promise<DrawerReport> {
  const failures: string[] = [];
  const strip = page.locator(STRIP);
  await strip.scrollIntoViewIfNeeded();
  // The loop stands still while the strip is off screen; it runs once the observer sees it.
  if (!reduced) {
    await page
      .waitForFunction(
        (selector) =>
          document
            .querySelector(selector)
            ?.getAnimations()
            .some((animation) => animation.playState === "running") ?? false,
        TRACK,
        { timeout: 2000 },
      )
      .catch(() => undefined);
  }
  const running = await trackAnimation(page);
  if (reduced) {
    if (running && running.duration > MOTION.reducedMax)
      failures.push(`the loop runs under reduced motion (${running.duration} ms)`);
    if (Math.abs(await translateX(page)) > 0.5)
      failures.push("the track is not at its start under reduced motion");
    return { open: [], close: [], failures };
  }
  if (!running) return { open: [], close: [], failures: ["the track has no loop"] };
  if (running.duration !== LOOP_MS) failures.push(`the loop takes ${running.duration} ms → 40000`);
  if (running.easing !== "linear") failures.push(`the loop's easing ${running.easing} → linear`);
  const moving = (await runningAnimations(page, STRIP)).filter((item) => item.endless);
  for (const item of moving)
    if (item.property !== "transform") failures.push(`the loop animates ${item.property}`);
  if (running.playState !== "running") failures.push(`the loop is ${running.playState} on load`);

  // Hover: paused in place.
  await page.locator(`${STRIP} [data-slot="brand-strip-frame"]`).hover();
  if ((await trackAnimation(page))?.playState !== "paused")
    failures.push("the loop does not pause while hovered");
  await page.mouse.move(0, 0);

  // The Pause button: paused until pressed again, its text and name saying so.
  const button = strip.locator('[data-slot="brand-strip-pause"]');
  await button.click();
  await page.mouse.move(0, 0);
  if ((await trackAnimation(page))?.playState !== "paused")
    failures.push("the loop does not stop after the Pause button");
  if ((await button.textContent())?.trim() !== "Play")
    failures.push(`the paused button reads "${await button.textContent()}" → "Play"`);
  await button.click();
  await page.mouse.move(0, 0);
  if ((await trackAnimation(page))?.playState !== "running")
    failures.push("the loop does not run again after Play");

  // Keyboard focus on the first brand: the track stands at its start, so the brand is on screen.
  await button.focus();
  await page.keyboard.press("Shift+Tab");
  await page.keyboard.press("Tab");
  await page.keyboard.press("Tab");
  const focusedInTrack = await page.evaluate(
    (selector) => document.querySelector(selector)?.contains(document.activeElement) ?? false,
    TRACK,
  );
  if (!focusedInTrack) failures.push("Tab after the Pause button does not reach the first brand");
  else if (Math.abs(await translateX(page)) > 0.5)
    failures.push("the track is not at its start while a brand holds focus");
  return { open: moving, close: [], failures };
}

export const CAROUSEL = '[data-block="product-carousel"]';

/**
 * The carousel's arrows (spec 07 §6): Next scrolls the cards by a view and Previous back; each is
 * off at its end; nothing moves by itself. Moving, the scroll is smooth; under reduced motion it is
 * instant. Scrolling is not an animation, so no animation may start either way.
 */
export async function carouselReport(
  page: Page,
  _name: string,
  reduced: boolean,
): Promise<DrawerReport> {
  const failures: string[] = [];
  const carousel = page.locator(CAROUSEL).first();
  await carousel.scrollIntoViewIfNeeded();
  const list = carousel.locator('[data-slot="carousel-list"]');
  const previous = carousel.getByRole("button", { name: "Previous products" });
  const next = carousel.getByRole("button", { name: "Next products" });
  if (!(await next.isVisible())) return { open: [], close: [], failures: ["no arrows shown"] };
  if (await previous.isEnabled()) failures.push("Previous is on at the start");
  const scrollLeft = () => list.evaluate((element) => element.scrollLeft);
  const width = await list.evaluate((element) => element.clientWidth);
  await markAnimations(page);
  await next.click();
  const after = reduced ? await scrollLeft() : null;
  if (reduced && Math.abs((after ?? 0) - width) > 1)
    failures.push(`Next under reduced motion scrolled to ${after}, not at once to ${width}`);
  await page
    .waitForFunction(
      ({ selector, target }) =>
        Math.abs((document.querySelector(selector)?.scrollLeft ?? 0) - target) <= 1,
      { selector: `${CAROUSEL} [data-slot="carousel-list"]`, target: width },
      { timeout: 2000 },
    )
    .catch(() => failures.push(`Next did not scroll the cards by a view (${width} px)`));
  const started = await runningAnimations(page, CAROUSEL, undefined, { since: true });
  failures.push(
    ...(reduced ? reducedMotionFailures(started) : motionFailures(started, MOTION.fast)),
  );
  await next
    .evaluate(
      (button) =>
        new Promise<void>((resolve, reject) => {
          const started = performance.now();
          const check = () => {
            if ((button as HTMLButtonElement).disabled) resolve();
            else if (performance.now() - started > 1000) reject(new Error("still on"));
            else requestAnimationFrame(check);
          };
          check();
        }),
    )
    .catch(() => failures.push("Next is still on at the end"));
  await previous.click();
  await page
    .waitForFunction(
      (selector) => (document.querySelector(selector)?.scrollLeft ?? 1) <= 1,
      `${CAROUSEL} [data-slot="carousel-list"]`,
      { timeout: 2000 },
    )
    .catch(() => failures.push("Previous did not scroll back to the start"));
  return { open: started, close: [], failures };
}

export const FAQ = '[data-block="faq"]';

/**
 * The FAQ (the CmsPage boards): the first answer open; a question opens its answer by click, Enter
 * or Space, the chevron turning over duration-fast and ease-standard, nothing else moving (no
 * height animation); under reduced motion nothing runs longer than 0.01 ms.
 */
export async function faqReport(
  page: Page,
  _name: string,
  reduced: boolean,
): Promise<DrawerReport> {
  const failures: string[] = [];
  const faq = page.locator(FAQ);
  const triggers = faq.locator('[data-slot="accordion-trigger"]');
  if ((await triggers.first().getAttribute("aria-expanded")) !== "true")
    failures.push("the first question is not open");
  const second = triggers.nth(1);
  await markAnimations(page);
  await second.click();
  const opened = await runningAnimations(page, FAQ, undefined, { since: true });
  failures.push(...(reduced ? reducedMotionFailures(opened) : motionFailures(opened, MOTION.fast)));
  if ((await second.getAttribute("aria-expanded")) !== "true")
    failures.push("a click does not open the answer");
  const panel = faq.locator('[data-slot="accordion-content"]').nth(1);
  if (!(await panel.isVisible())) failures.push("the opened answer is not shown");
  await page.waitForTimeout(MOTION.slow);
  await second.press("Enter");
  if ((await second.getAttribute("aria-expanded")) !== "false")
    failures.push("Enter does not close the answer");
  await second.press(" ");
  if ((await second.getAttribute("aria-expanded")) !== "true")
    failures.push("Space does not open the answer");
  return { open: opened, close: [], failures };
}

export const BLOCK_REPORTS = {
  "brand-strip": brandStripReport,
  carousel: carouselReport,
  faq: faqReport,
} as const;
