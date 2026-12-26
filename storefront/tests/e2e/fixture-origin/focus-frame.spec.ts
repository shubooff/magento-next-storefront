import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";
import { PNG } from "pngjs";

// The focus frame of links that stand side by side (#784): 2 px of --ring, 2 px outside the link
// (D-084), which a neighbour drawn after it must not cover. Read from the pixels, because the
// computed outline is the same whether it is covered or not. The home page has every block that
// draws links as tiles: the category tiles, the brands, and the lookbook's linked images.

const MARGIN = 6;

/** The sides of the link's frame that are not all in the frame's colour, with what share is. */
async function coveredSides(page: Page, link: Locator): Promise<string[]> {
  await link.evaluate((element) => element.scrollIntoView({ block: "center" }));
  await link.focus();
  const { box, ring } = await link.evaluate((element) => {
    const { x, y, width, height } = element.getBoundingClientRect();
    const context = document.createElement("canvas").getContext("2d")!;
    context.fillStyle = getComputedStyle(element).outlineColor;
    context.fillRect(0, 0, 1, 1);
    return { box: { x, y, width, height }, ring: [...context.getImageData(0, 0, 1, 1).data] };
  });
  const clip = {
    x: Math.round(box.x) - MARGIN,
    y: Math.round(box.y) - MARGIN,
    width: Math.round(box.width) + 2 * MARGIN,
    height: Math.round(box.height) + 2 * MARGIN,
  };
  const png = PNG.sync.read(await page.screenshot({ clip, scale: "css", animations: "disabled" }));
  const isRing = (x: number, y: number) => {
    const at = (png.width * y + x) * 4;
    return [0, 1, 2].every((channel) => Math.abs(png.data[at + channel]! - ring[channel]!) <= 24);
  };
  // The best of the lines the frame can fall on, as a box can start at a fraction of a pixel.
  const share = (length: number, pixel: (along: number, depth: number) => boolean) =>
    Math.max(
      ...[1, 2, 3, 4].map((depth) => {
        const inner = Array.from({ length: length - 2 * MARGIN }, (_, index) => index + MARGIN);
        return inner.filter((along) => pixel(along, depth)).length / inner.length;
      }),
    );
  const sides = {
    top: share(png.width, (along, depth) => isRing(along, depth)),
    bottom: share(png.width, (along, depth) => isRing(along, png.height - 1 - depth)),
    left: share(png.height, (along, depth) => isRing(depth, along)),
    right: share(png.height, (along, depth) => isRing(png.width - 1 - depth, along)),
  };
  return Object.entries(sides)
    .filter(([, shown]) => shown < 1)
    .map(([side, shown]) => `${side} ${Math.round(shown * 100)} %`);
}

for (const colorScheme of ["light", "dark"] as const) {
  for (const [label, viewport] of [
    ["desktop", { width: 1440, height: 900 }],
    ["phone", { width: 390, height: 844 }],
  ] as const) {
    test(`the focus frame shows whole around every tile of the home page (${label}, ${colorScheme})`, async ({
      page,
      context,
    }) => {
      // Focusing a link prefetches its page, which this test does not need.
      await context.route("**/*", (route) =>
        route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
      );
      await page.setViewportSize(viewport);
      await page.emulateMedia({ colorScheme, reducedMotion: "reduce" });
      await page.goto("/");
      // The keyboard was the last input, so a focused link shows its frame.
      await page.keyboard.press("Tab");
      const covered: string[] = [];
      for (const block of ["category-tiles", "brand-strip", "columns"]) {
        const links = page.locator(`main [data-block="${block}"] a`);
        expect(await links.count(), block).toBeGreaterThan(1);
        for (const [index, link] of (await links.all()).entries()) {
          const sides = await coveredSides(page, link);
          if (sides.length > 0) covered.push(`${block} ${index + 1}: ${sides.join(", ")}`);
        }
      }
      expect(covered).toEqual([]);
    });
  }
}
