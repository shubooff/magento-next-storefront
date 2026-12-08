import type { ElementHandle, Locator, Page } from "@playwright/test";

import type { DrawerReport } from "./drawers";
import { MOTION, motionFailures } from "./motion";
import type { RunningAnimation } from "./motion";

// The card-to-product image morph (spec 07 section 8, spec 11 sections 1.1 and 5.3, D-134), from
// the search results, whose cards include the dress:
// - Prefetched, by mouse and by keyboard: the card is pointed at (or focused) until the dress's
//   prefetch has answered, then clicked (or Enter). One view transition runs. Its only moving parts
//   are the pair of the card's image and the gallery's main image, by transform and opacity, over
//   duration-slow with ease-standard. Under reduced motion no view transition starts at all.
// - Not prefetched (every prefetch refused), by a real hover then click, and by focus then Enter:
//   no view transition starts at all, with or without reduced motion.

export const MORPH_PRODUCT = "/linen-wrap-dress";
/** Where the check starts. */
export const START = "/search?q=linen";
const NAME = "product-image-linen-wrap-dress";
export const CARD_LINK = `article[data-slot="product-card"] a[href="${MORPH_PRODUCT}"]`;
export const GALLERY = '[data-slot="product-gallery"] [data-slot="gallery-image"]';

type Recorded = {
  finished: boolean;
  error?: string;
  animations: {
    pseudo: string;
    kind: string;
    properties: string[];
    duration: number;
    easing: string;
    frames: Record<string, unknown>[];
  }[];
};

type Window = { __morph: Recorded[]; __longTasks: number[]; __click: number[] };

/**
 * Records every view transition the page starts from now on and, once its animations run (two
 * frames after `ready`, so after the card's `onShare` has replaced the group's keyframes), each
 * animation on a `::view-transition` pseudo-element. Also the long tasks and the Event Timing
 * durations of clicks and key presses. A transition that fails or cannot start is recorded as
 * finished, with its error.
 */
async function record(page: Page) {
  await page.evaluate(() => {
    const w = window as unknown as Window;
    w.__morph = [];
    w.__longTasks = [];
    w.__click = [];
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) w.__longTasks.push(entry.duration);
    }).observe({ type: "longtask" });
    new PerformanceObserver((list) => {
      for (const entry of list.getEntries()) {
        if (["click", "pointerup", "keydown", "keyup"].includes(entry.name)) {
          w.__click.push(entry.duration);
        }
      }
    }).observe({ type: "event", durationThreshold: 16 } as PerformanceObserverInit);
    const start = Document.prototype.startViewTransition;
    Document.prototype.startViewTransition = function (this: Document, options: never) {
      const entry: Recorded = { finished: false, animations: [] };
      let transition: ViewTransition;
      try {
        transition = start.call(this, options);
      } catch (error) {
        w.__morph.push({ ...entry, finished: true, error: String(error) });
        throw error;
      }
      w.__morph.push(entry);
      const frame = () => new Promise((resolve) => requestAnimationFrame(resolve));
      transition.ready
        .then(frame)
        .then(frame)
        .then(() => {
          for (const animation of document.getAnimations()) {
            const effect = animation.effect as KeyframeEffect | null;
            const pseudo = effect?.pseudoElement ?? "";
            if (!pseudo.startsWith("::view-transition")) continue;
            const css = animation as Animation & { animationName?: string };
            const frames = (effect?.getKeyframes() ?? []) as Record<string, unknown>[];
            const properties = [
              ...new Set(
                frames.flatMap((item) =>
                  Object.keys(item).filter(
                    (key) => !["offset", "easing", "composite", "computedOffset"].includes(key),
                  ),
                ),
              ),
            ].map((key) => key.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`));
            const style = getComputedStyle(document.documentElement, pseudo);
            entry.animations.push({
              pseudo,
              kind: css.animationName ? `animation ${css.animationName}` : "script",
              properties,
              duration: Number(effect?.getComputedTiming().duration ?? 0),
              // A CSS animation's effect reports linear; it runs with its computed timing function.
              easing: (css.animationName
                ? style.animationTimingFunction
                : String(effect?.getTiming().easing ?? "linear")
              ).replace(/\s+/g, ""),
              frames,
            });
          }
        })
        .catch((error: unknown) => {
          entry.error = String(error);
        });
      const done = () => {
        entry.finished = true;
      };
      transition.finished.then(done, (error: unknown) => {
        entry.error ??= String(error);
        done();
      });
      return transition;
    };
  });
}

async function recorded(page: Page) {
  await page.waitForFunction(
    () => (window as unknown as Window).__morph.every((entry) => entry.finished),
    undefined,
    { timeout: 5000 },
  );
  return page.evaluate(() => {
    const w = window as unknown as Window;
    return { transitions: w.__morph, longTasks: w.__longTasks, clicks: w.__click };
  });
}

/**
 * The animations that move something. React's own zero-length ones, which hide the page's root
 * group and size the overlay to nothing, run for no time and are left out.
 */
function moving(transitions: Recorded[]): RunningAnimation[] {
  return transitions.flatMap((transition) =>
    transition.animations
      .filter((animation) => animation.duration > 0)
      .flatMap((animation) =>
        animation.properties.map((property) => ({
          target: animation.pseudo,
          kind: animation.kind,
          property,
          duration: animation.duration,
          endless: animation.duration === Infinity,
          easing: animation.easing,
        })),
      ),
  );
}

/**
 * The page after the click: the product's URL, its gallery's image shown, the clicked card hidden
 * (the router keeps the results mounted in an Activity) and no view transition name left on the
 * card's image or the gallery's.
 */
async function endStateFailures(page: Page, card: ElementHandle<Element>): Promise<string[]> {
  const failures: string[] = [];
  await page.waitForURL(`**${MORPH_PRODUCT}`);
  const gallery = page.locator(GALLERY).first();
  await gallery.waitFor({ state: "visible" });
  await page.waitForTimeout(MOTION.slow + 100);
  const name = await gallery.evaluate((element) => getComputedStyle(element).viewTransitionName);
  if (name !== "none") failures.push(`the gallery's image keeps view-transition-name ${name}`);
  const left = await card.evaluate((element) => getComputedStyle(element).viewTransitionName);
  if (left !== "none") failures.push(`the card's image keeps view-transition-name ${left}`);
  if (await card.evaluate((element) => element.isConnected && element.checkVisibility())) {
    failures.push("the clicked card is still shown");
  }
  return failures;
}

/**
 * The card's link and its image box. The product page is rendered once first, so its cached reads
 * are filled: a cold server's first prefetch of a page can leave out content whose cache entry is
 * still being filled.
 */
async function startCard(page: Page): Promise<{ link: Locator; card: ElementHandle<Element> }> {
  await page.request.get(MORPH_PRODUCT);
  const link = page.locator(CARD_LINK).first();
  const card = await link.evaluateHandle(
    (element) =>
      element.closest("article")?.querySelector('[data-slot="product-card-image"]') ?? element,
  );
  return { link, card };
}

type Way = "mouse" | "keyboard";

/** Points at the link (hover, or keyboard focus) and then follows it (click, or Enter). */
async function follow(page: Page, link: Locator, way: Way, waitBetween: () => Promise<unknown>) {
  if (way === "mouse") {
    await link.hover();
    await waitBetween();
    await record(page);
    await link.click();
  } else {
    await link.focus();
    await waitBetween();
    await record(page);
    await page.keyboard.press("Enter");
  }
}

/** The prefetched case: the morph runs (or, under reduced motion, no view transition starts). */
async function prefetchedFailures(page: Page, way: Way, reduced: boolean): Promise<string[]> {
  const failures: string[] = [];
  // The dress's page is prefetched: its App Shell when the card is in view, in full once pointed at.
  let prefetched = 0;
  const count = (response: { url(): string; request(): { headers(): Record<string, string> } }) => {
    if (
      new URL(response.url()).pathname === MORPH_PRODUCT &&
      response.request().headers()["next-router-prefetch"]
    ) {
      prefetched++;
    }
  };
  page.on("response", count);
  await page.goto(START);
  await page.waitForLoadState("networkidle");
  const { link, card } = await startCard(page);
  await link.scrollIntoViewIfNeeded();
  await follow(page, link, way, async () => {
    await page.waitForLoadState("networkidle");
    await page.waitForTimeout(300);
    if (prefetched === 0) failures.push(`prefetched, ${way}: the dress was never prefetched`);
  });
  page.off("response", count);
  failures.push(...(await endStateFailures(page, card)));
  const { transitions, longTasks, clicks } = await recorded(page);
  const label = `prefetched, ${way}`;
  for (const transition of transitions) {
    if (transition.error)
      failures.push(`${label}: the view transition failed: ${transition.error}`);
  }
  if (reduced) {
    if (transitions.length > 0) {
      failures.push(`${label}: ${transitions.length} view transitions under reduced motion`);
    }
    return failures;
  }
  const animations = moving(transitions);
  if (transitions.length !== 1) {
    failures.push(`${label}: ${transitions.length} view transitions started, not one`);
  }
  failures.push(
    ...motionFailures(animations, MOTION.slow).map((failure) => `${label}: ${failure}`),
  );
  for (const part of ["group", "old", "new"]) {
    if (
      !animations.some((animation) => animation.target === `::view-transition-${part}(${NAME})`)
    ) {
      failures.push(`${label}: no animation on ::view-transition-${part}(${NAME})`);
    }
  }
  for (const animation of animations.filter((item) => !item.target.endsWith(`(${NAME})`))) {
    failures.push(`${label}: ${animation.target} ${animation.property} animates beside the pair`);
  }
  const group = transitions[0]?.animations.find(
    (animation) => animation.pseudo === `::view-transition-group(${NAME})`,
  );
  const first = String(group?.frames[0]?.transform ?? "");
  if (group && !/scale\(/.test(first)) {
    failures.push(`${label}: the group's first frame does not scale the card's image: "${first}"`);
  }
  const longest = Math.max(0, ...longTasks);
  if (longest > 50) failures.push(`${label}: a ${longest} ms task (budget 50 ms)`);
  const slowest = Math.max(0, ...clicks);
  if (slowest > 100) failures.push(`${label}: ${slowest} ms to the next paint (budget 100 ms)`);
  return failures;
}

/** The not-prefetched case: every prefetch refused; no view transition starts at all. */
async function plainFailures(page: Page, way: Way): Promise<string[]> {
  const plain = await page.context().newPage();
  try {
    await plain.route("**/*", (route) =>
      route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
    );
    await plain.goto(START);
    await plain.waitForLoadState("networkidle");
    const { link, card } = await startCard(plain);
    await link.scrollIntoViewIfNeeded();
    await follow(plain, link, way, () => plain.waitForTimeout(500));
    const failures = await endStateFailures(plain, card);
    const { transitions } = await recorded(plain);
    if (transitions.length > 0) {
      failures.push(`not prefetched, ${way}: ${transitions.length} view transitions started`);
    }
    return failures;
  } finally {
    await plain.close();
  }
}

export async function morphReport(
  page: Page,
  _name: string,
  reduced: boolean,
): Promise<DrawerReport> {
  const failures: string[] = [];
  let open: RunningAnimation[] = [];
  for (const way of ["mouse", "keyboard"] as const) {
    failures.push(...(await prefetchedFailures(page, way, reduced)));
    if (way === "mouse") {
      open = moving(await recorded(page).then(({ transitions }) => transitions));
    }
    failures.push(...(await plainFailures(page, way)));
  }
  return { open, close: [], failures: [...new Set(failures)] };
}
