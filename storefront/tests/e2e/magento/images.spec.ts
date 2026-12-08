import { expect, test } from "@playwright/test";
import type { Response } from "@playwright/test";

import { IMAGE_SIZES } from "@/lib/image/sizes";

// Images (spec 03, section 7; roadmap P2-11): next/image goes through the custom loader to the
// resizer behind Magento's edge (imgproxy, magento/compose.yaml), never to /_next/image. Against
// local Magento's demo catalogue, on the product stub's main image.

const PRODUCT = "/linen-wrap-dress";
const RESIZED =
  /^https?:\/\/[^/]+\/img\/(160|320|640|960|1280|1920)\/catalog\/product\/(?!cache\/)[^?#]+$/;

test("the product image comes from the resizer at a ladder width, in WebP", async ({ page }) => {
  const optimiser: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname.startsWith("/_next/image")) optimiser.push(request.url());
  });
  const resized = new Map<string, Response>();
  page.on("response", (response) => {
    if (RESIZED.test(response.url())) resized.set(new URL(response.url()).pathname, response);
  });

  await page.goto(PRODUCT);
  const image = page.locator('main[data-template="product"] img').first();
  await expect(image).toBeVisible();

  expect(await image.getAttribute("sizes")).toBe(IMAGE_SIZES.gallery);
  const candidates = (await image.getAttribute("srcset"))?.split(", ") ?? [];
  expect(candidates.length).toBeGreaterThan(0);
  for (const candidate of candidates) {
    const [url, descriptor] = candidate.split(" ");
    expect(url).toMatch(RESIZED);
    expect(url).toContain(`/img/${descriptor?.replace("w", "")}/`);
  }

  await expect
    .poll(() => image.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0), {
      message: "the resizer serves the image (magento/compose.yaml's img service is running)",
    })
    .toBe(true);
  const currentSrc = await image.evaluate((img: HTMLImageElement) => img.currentSrc);
  expect(currentSrc).toMatch(RESIZED);
  const response = resized.get(new URL(currentSrc).pathname);
  expect(response?.status()).toBe(200);
  expect(response?.headers()["content-type"]).toBe("image/webp");

  await page.waitForLoadState("networkidle");
  expect(optimiser).toEqual([]);
});

test("the resizer refuses a width outside the ladder", async ({ page, request }) => {
  await page.goto(PRODUCT);
  const src = await page.locator('main[data-template="product"] img').first().getAttribute("src");
  expect(src).toMatch(RESIZED);
  const offLadder = src!.replace(/\/img\/\d+\//, "/img/700/");
  expect((await request.get(src!)).status()).toBe(200);
  expect((await request.get(offLadder)).status()).toBe(400);
});
