import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { en } from "@/messages/en";
import { ACCEPTANCE } from "@/tests/fixtures/cms/acceptance-tree";

import { serveHeroMedia } from "./support/media";

// The two blocks that move (#227; spec 04, section 4.4; spec 07, section 6; spec 11, section 1.1;
// D-087, D-097), in both projects, on the test page that renders the acceptance tree with the live
// renderer: the BrandStrip's loop and its pauses, and the Hero's background video after its poster.

const PAGE = "/default/e2e/cms-acceptance.test";
const DESKTOP = { width: 1440, height: 900 };
const m = en.blocks;

function strip(page: Page): Locator {
  return page.locator('[data-block="brand-strip"]');
}

/** The test page with the strip on screen: below the fold it stands still (spec 11, section 1.1). */
async function openStrip(page: Page): Promise<void> {
  await page.goto(PAGE);
  await strip(page).scrollIntoViewIfNeeded();
}

/** The track's loop: `running`, `paused`, or `none` when it has no animation. */
function loopState(page: Page): Promise<string> {
  return strip(page)
    .locator('[data-slot="brand-strip-track"]')
    .evaluate((track) => track.getAnimations()[0]?.playState ?? "none");
}

test.describe("BrandStrip", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize(DESKTOP);
  });

  test("loops the store's brands from Magento, each once for assistive technology, linking to its search", async ({
    page,
  }) => {
    await openStrip(page);
    await expect(strip(page).getByRole("heading", { level: 2 })).toHaveText(
      ACCEPTANCE.brandsHeading,
    );
    const list = strip(page).getByRole("list", { name: m.brandStrip.list });
    await expect(list.getByRole("link")).toHaveText(["Northlane", "Atelier Vale", "Common Thread"]);
    await expect(list.getByRole("link", { name: "Atelier Vale" })).toHaveAttribute(
      "href",
      /^\/search\?q=Atelier%20Vale&brand=\d+$/,
    );
    await expect.poll(() => loopState(page)).toBe("running");
    const transform = () =>
      strip(page)
        .locator('[data-slot="brand-strip-track"]')
        .evaluate((track) => getComputedStyle(track).transform);
    const before = await transform();
    await expect.poll(transform).not.toBe(before);
  });

  test("pauses while hovered, and stops at its start while it holds keyboard focus", async ({
    page,
  }) => {
    await openStrip(page);
    await expect.poll(() => loopState(page)).toBe("running");
    await strip(page).locator('[data-slot="brand-strip-frame"]').hover();
    await expect.poll(() => loopState(page)).toBe("paused");
    await page.mouse.move(0, 0);
    await expect.poll(() => loopState(page)).toBe("running");

    // Late in the loop the first copy's links have moved off the frame's left edge; keyboard focus
    // puts the track back at its start, so the focused brand is on screen.
    await strip(page)
      .locator('[data-slot="brand-strip-track"]')
      .evaluate((track) => {
        const loop = track.getAnimations()[0]!;
        loop.currentTime = 30_000;
      });
    const northlane = strip(page).getByRole("link", { name: "Northlane" });
    await northlane.focus();
    await expect.poll(() => loopState(page)).toBe("none");
    await expect(northlane).toBeInViewport({ ratio: 1 });
    // Tab moves through each brand once; the repeats are not in the tab order.
    await page.keyboard.press("Tab");
    await expect(strip(page).getByRole("link", { name: "Atelier Vale" })).toBeFocused();
    await expect(strip(page).getByRole("link", { name: "Atelier Vale" })).toBeInViewport({
      ratio: 1,
    });
    await page.keyboard.press("Tab");
    await expect(strip(page).getByRole("link", { name: "Common Thread" })).toBeFocused();
    await page.keyboard.press("Tab");
    await expect(strip(page).locator(":focus")).toHaveCount(0);
    await expect.poll(() => loopState(page)).toBe("running");
    await expect(strip(page).locator('[data-slot="brand-strip-frame"]')).toHaveJSProperty(
      "scrollLeft",
      0,
    );
  });

  test("its Pause button stops the loop until pressed again (WCAG 2.2.2)", async ({ page }) => {
    await openStrip(page);
    const pause = strip(page).getByRole("button", { name: m.brandStrip.pauseName });
    await expect(pause).toHaveText(m.brandStrip.pause);
    await pause.click();
    const play = strip(page).getByRole("button", { name: m.brandStrip.playName });
    await expect(play).toHaveText(m.brandStrip.play);
    await page.mouse.move(0, 0);
    await expect.poll(() => loopState(page)).toBe("paused");
    await page.waitForTimeout(300);
    expect(await loopState(page)).toBe("paused");
    await play.click();
    await page.mouse.move(0, 0);
    await expect.poll(() => loopState(page)).toBe("running");
  });

  test("pauses while off screen", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 500 });
    await openStrip(page);
    await expect.poll(() => loopState(page)).toBe("running");
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect(strip(page).locator('[data-slot="brand-strip-frame"]')).toHaveAttribute(
      "data-paused",
      "",
    );
    await expect.poll(() => loopState(page)).toBe("paused");
  });

  test("stands still under reduced motion, at its start, and scrolls sideways by hand (D-108)", async ({
    page,
  }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto(PAGE);
    await expect(strip(page).getByRole("link", { name: "Northlane" })).toBeVisible();
    expect(await loopState(page)).toBe("none");
    const frame = strip(page).locator('[data-slot="brand-strip-frame"]');
    const room = await frame.evaluate((element) => element.scrollWidth - element.clientWidth);
    expect(room).toBeGreaterThan(0);
    await frame.evaluate((element) => element.scrollBy({ left: 200 }));
    await expect(frame).toHaveJSProperty("scrollLeft", 200);
  });
});

test.describe("Hero video", () => {
  const video = (page: Page) => page.locator('[data-block="hero"] [data-slot="hero-video"]');
  const poster = (page: Page) => page.locator('[data-block="hero"]').getByRole("img");

  test("plays after the page's load, over the poster, which stays the page's LCP image", async ({
    page,
  }) => {
    await page.setViewportSize(DESKTOP);
    const requests = await serveHeroMedia(page);
    await page.goto(PAGE);
    await expect(video(page)).toHaveAttribute("data-shown", "");
    await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
    expect(requests).toHaveLength(1);

    const [loopStart, loadStart] = await page.evaluate(() => {
      const loop = performance
        .getEntriesByType("resource")
        .find((entry) => entry.name.endsWith("/hero-loop.webm"));
      const navigation = performance.getEntriesByType(
        "navigation",
      )[0] as PerformanceNavigationTiming;
      return [loop?.startTime ?? -1, navigation.loadEventStart];
    });
    expect(loadStart).toBeGreaterThan(0);
    expect(loopStart).toBeGreaterThanOrEqual(loadStart);

    // After the video shows, so a frame of it could have become a candidate.
    await page.waitForTimeout(500);
    const lcp = await page.evaluate(
      () =>
        new Promise<{ tag: string; url: string }>((resolve) => {
          new PerformanceObserver((list) => {
            const last = list.getEntries().at(-1) as PerformanceEntry & {
              element?: Element;
              url?: string;
            };
            resolve({ tag: last.element?.tagName ?? "", url: last.url ?? "" });
          }).observe({ type: "largest-contentful-paint", buffered: true });
        }),
    );
    expect(lcp).toEqual({ tag: "IMG", url: expect.stringContaining("linen-edit.png") });
  });

  test("its Pause button stops the loop and plays it again (WCAG 2.2.2)", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await serveHeroMedia(page);
    await page.goto(PAGE);
    const pause = page.getByRole("button", { name: m.hero.pauseVideo });
    await pause.click();
    await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    const play = page.getByRole("button", { name: m.hero.playVideo });
    await page.waitForTimeout(300);
    expect(await video(page).evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
    await play.click();
    await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
  });

  test("pauses while off screen", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await serveHeroMedia(page);
    await page.goto(PAGE);
    await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => !v.paused)).toBe(true);
    await page.evaluate(() => window.scrollTo(0, document.body.scrollHeight));
    await expect.poll(() => video(page).evaluate((v: HTMLVideoElement) => v.paused)).toBe(true);
  });

  for (const [what, setUp] of [
    ["on a phone", (page: Page) => page.setViewportSize({ width: 390, height: 844 })],
    [
      "under reduced motion",
      async (page: Page) => {
        await page.setViewportSize(DESKTOP);
        await page.emulateMedia({ reducedMotion: "reduce" });
      },
    ],
  ] as const) {
    test(`never loads ${what}: the poster only`, async ({ page }) => {
      await setUp(page);
      const requests = await serveHeroMedia(page);
      await page.goto(PAGE);
      await page.waitForLoadState("load");
      await expect(poster(page)).toBeVisible();
      await page.waitForTimeout(1000);
      expect(requests).toEqual([]);
      await expect(video(page)).toBeHidden();
      await expect(page.getByRole("button", { name: m.hero.pauseVideo })).toHaveCount(0);
    });
  }
});
