import { expect, test } from "@playwright/test";

// #335: the demo's lookbook page keeps each image's box from the first paint. Its HTML had four
// images without a width or height (D-117 measured them); since P3-13 the shop shows only its
// published tree (D-114), whose Image blocks carry each file's size. Every resized image is held
// back 400 ms, so an image without a size would move the page below it whenever it arrives; the
// page must not move at either width while all four load.

const PAGE = "/lookbook";
const VIEWPORTS = [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
];

for (const viewport of VIEWPORTS) {
  test(`${PAGE}: the lookbook's images keep their box, no layout shift at ${viewport.width}×${viewport.height} (#335)`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    await page.route(/\/img\/\d+\//, async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 400));
      await route.continue();
    });
    await page.addInitScript(() => {
      // The shifted nodes are kept so a failure names what moved (a shift too small to see, such
      // as 0.000014 on the GitHub runner, says nothing by itself).
      const record = window as unknown as { __shift: number; __moved: string[] };
      record.__shift = 0;
      record.__moved = [];
      const describe = (node: Node | null) =>
        node instanceof Element
          ? `${node.tagName.toLowerCase()}${node.id ? `#${node.id}` : ""}.${[...node.classList].join(".")}`
          : String(node?.nodeName ?? "?");
      const rect = (r: DOMRectReadOnly) => `${r.x},${r.y} ${r.width}×${r.height}`;
      new PerformanceObserver((list) => {
        for (const entry of list.getEntries() as (PerformanceEntry & {
          value: number;
          hadRecentInput: boolean;
          sources?: {
            node: Node | null;
            previousRect: DOMRectReadOnly;
            currentRect: DOMRectReadOnly;
          }[];
        })[]) {
          if (entry.hadRecentInput) continue;
          record.__shift += entry.value;
          for (const source of entry.sources ?? []) {
            record.__moved.push(
              `${entry.value} ${describe(source.node)}: ${rect(source.previousRect)} → ${rect(source.currentRect)}`,
            );
          }
        }
      }).observe({ type: "layout-shift", buffered: true });
    });

    await page.goto(PAGE);
    const images = page.locator("main figure img");
    await expect(images).toHaveCount(4);
    for (const image of await images.all()) {
      await expect(image).toHaveAttribute("width", /^[1-9]\d*$/);
      await expect(image).toHaveAttribute("height", /^[1-9]\d*$/);
      // The lazy ones load as they come into view.
      await image.scrollIntoViewIfNeeded();
    }
    await expect
      .poll(() =>
        images.evaluateAll((list) =>
          list.every(
            (img) =>
              (img as HTMLImageElement).complete && (img as HTMLImageElement).naturalWidth > 0,
          ),
        ),
      )
      .toBe(true);

    // The box the attributes reserved is the loaded image's (within a pixel). Its width is its
    // column's, never the file's, and the candidate the browser chose from the srcset (by the
    // Image block's `sizes`, IMAGE_SIZES.block) is at least that wide.
    const boxes = await images.evaluateAll((list) =>
      list.map((element) => {
        const img = element as HTMLImageElement;
        const rect = img.getBoundingClientRect();
        return {
          width: rect.width,
          expectedWidth: img.parentElement!.clientWidth,
          candidate: Number(/\/img\/(\d+)\//.exec(img.currentSrc)?.[1] ?? 0),
          height: rect.height,
          expected: (rect.width * img.naturalHeight) / img.naturalWidth,
          reserved:
            (rect.width * Number(img.getAttribute("height"))) / Number(img.getAttribute("width")),
        };
      }),
    );
    for (const box of boxes) {
      expect(Math.abs(box.width - box.expectedWidth)).toBeLessThanOrEqual(1);
      expect(box.candidate).toBeGreaterThanOrEqual(box.width);
      expect(Math.abs(box.height - box.expected)).toBeLessThanOrEqual(1);
      expect(Math.abs(box.height - box.reserved)).toBeLessThanOrEqual(1);
    }
    await page.evaluate(
      () => new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve))),
    );
    const { shift, moved } = await page.evaluate(() => {
      const record = window as unknown as { __shift: number; __moved: string[] };
      return { shift: record.__shift, moved: record.__moved };
    });
    expect(shift, `layout shifts:\n${moved.join("\n")}`).toBe(0);
  });
}
