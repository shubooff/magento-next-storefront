import { expect } from "@playwright/test";
import type { Locator } from "@playwright/test";

/**
 * The width of the resized file the browser chose for an image, and of the image's box, in CSS
 * pixels. Both are read at once, and again until there is a file: without a media host (the
 * fixture origin) the image fails to load, and Chromium's `currentSrc` is empty for some
 * milliseconds between the failure and its `error` event, also after it has named the file.
 */
export async function chosenFile(image: Locator): Promise<{ file: number; box: number }> {
  let read = { file: 0, box: 0 };
  await image.scrollIntoViewIfNeeded();
  await expect
    .poll(async () => {
      read = await image.evaluate((img: HTMLImageElement) => ({
        file: Number(/\/img\/(\d+)\//.exec(img.currentSrc)?.[1] ?? 0),
        box: img.getBoundingClientRect().width,
      }));
      return read.file;
    })
    .toBeGreaterThan(0);
  return read;
}
