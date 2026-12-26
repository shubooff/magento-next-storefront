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

/** What each layout's picture leaves of the window: the header, the eyebrow and one line of headline. */
const REST = { overlay: 204, split: 212 } as const;

for (const [layout, path] of LAYOUTS) {
  test(`${layout}: the picture is as high as a short window allows beside the headline`, async ({
    page,
  }) => {
    const { picture, image, headline } = await hero(page, path, { width: 720, height: 450 });
    expect(picture.height).toBeCloseTo(450 - REST[layout], 0);
    // The headline is in the window when the Hero stands right under the header; the split one's
    // test page has a heading above it.
    const header = (await page.locator("header").first().boundingBox())!;
    const underHeader = headline.y + headline.height - picture.y + header.y + header.height;
    expect(underHeader).toBeLessThanOrEqual(450);
    for (const side of ["x", "y", "width", "height"] as const) {
      expect(image[side], side).toBeCloseTo(picture[side], 0);
    }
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

test("a cropped phone picture keeps its own focal point, never the wide one's", async ({
  page,
}) => {
  await page.setViewportSize({ width: 720, height: 450 });
  await page.goto("/default/e2e/cms-hero-sides.test");
  const image = (index: number) =>
    page.locator('main [data-block="hero"]').nth(index).locator('[data-slot="hero-image"] img');
  await expect(image(5)).toHaveCSS("object-position", "50% 50%");
  await expect(image(6)).toHaveCSS("object-position", "40% 10%");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(image(5)).toHaveCSS("object-position", "20% 90%");
  await expect(image(6)).toHaveCSS("object-position", "20% 90%");
});
