import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

// The Hero in a short window (#790, D-253): below md its picture leaves room for the headline, as at
// 200 % zoom on a 1440 × 900 screen; on the boards' phone and from md nothing is cut.

const LAYOUTS = [
  ["overlay", "/"],
  ["split", "/default/e2e/cms-hero-sides.test"],
] as const;

async function hero(page: Page, path: string, viewport: { width: number; height: number }) {
  await page.setViewportSize(viewport);
  await page.goto(path);
  const block = page.locator('main [data-block="hero"]').first();
  const picture = (await block.locator('[data-slot="hero-image"]').boundingBox())!;
  const image = (await block.locator('[data-slot="hero-image"] img').boundingBox())!;
  const headline = (await block.getByRole("heading").boundingBox())!;
  return { picture, image, headline };
}

test("at 720 × 450 the home page's headline is in the window", async ({ page }) => {
  const { headline } = await hero(page, "/", { width: 720, height: 450 });
  expect(headline.y + headline.height).toBeLessThanOrEqual(450);
});

for (const [layout, path] of LAYOUTS) {
  test(`${layout}: the picture is as high as a short window allows, and covers its box`, async ({
    page,
  }) => {
    const { picture, image } = await hero(page, path, { width: 720, height: 450 });
    expect(picture.height).toBeCloseTo(450 - 204, 0);
    expect(image).toEqual(picture);
    // A window hardly higher than the header still shows a strip of it.
    const strip = await hero(page, path, { width: 320, height: 256 });
    expect(strip.picture.height).toBeCloseTo(128, 0);
  });
}

test("on the boards' phone and desktop the picture keeps its proportions", async ({ page }) => {
  const phone = await hero(page, "/", { width: 390, height: 844 });
  expect(phone.picture.height).toBeCloseTo(390 / (4 / 5), 0);
  const split = await hero(page, "/default/e2e/cms-hero-sides.test", { width: 390, height: 844 });
  expect(split.picture.width / split.picture.height).toBeCloseTo(4 / 3, 1);
  const desktop = await hero(page, "/", { width: 1440, height: 900 });
  expect(desktop.picture.height).toBeCloseTo(1440 / (21 / 9), 0);
});
