import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

// The product page (P2-4) against local Magento's demo catalogue (Shubo_SampleCatalog, spec 08
// section 7): its related products, upsells and tier prices. Shubo_E2eFixtures has none of these.

test("related products are shown as a rail of product cards", async ({ page }) => {
  await page.goto("/leather-tote");
  await expect(page.getByRole("heading", { level: 1, name: "Leather Tote" })).toBeVisible();
  const related = page.locator('[data-slot="product-rail"][data-rail="related"]');
  await expect(related.getByRole("heading", { level: 2, name: en.product.related })).toBeVisible();
  await expect(related.getByRole("link", { name: "Canvas Weekender" })).toHaveAttribute(
    "href",
    "/canvas-weekender",
  );
  await expect(related.getByRole("link", { name: "Mini Crossbody Bag" })).toBeVisible();
  await expect(page.locator('[data-rail="upsell"]')).toHaveCount(0);
  // Rail images load lazily: the gallery's first image stays the only preloaded one.
  await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(1);
});

test("upsell products get their own rail", async ({ page }) => {
  await page.goto("/strappy-sandals");
  const upsell = page.locator('[data-slot="product-rail"][data-rail="upsell"]');
  await expect(upsell.getByRole("heading", { level: 2, name: en.product.upsell })).toBeVisible();
  await expect(upsell.getByRole("link", { name: "Chelsea Boots" })).toBeVisible();
});

test("tier prices are listed below the price", async ({ page }) => {
  await page.goto("/merino-hiking-socks");
  await expect(page.locator('[data-slot="tier-prices"]')).toContainText(
    /Buy 3 or more for \$[\d,]+\.\d{2} each/,
  );
});

test("a reduced price shows the regular price struck through", async ({ page }) => {
  await page.goto("/mini-crossbody-bag");
  const price = page.locator('[data-slot="product-price"]');
  await expect(price.locator("s")).toContainText(en.product.regularPrice);
});

test("the gallery shows the product's images, the base image first", async ({ page }) => {
  await page.goto("/leather-tote");
  const gallery = page.locator('[data-slot="product-gallery"]');
  // The main image (the base image, the page's one high-priority image) and a thumbnail per image,
  // whose pictures are decorative: the buttons name them.
  await expect(gallery.getByRole("img")).toHaveCount(1);
  await expect(gallery.getByRole("img")).toHaveAttribute("fetchpriority", "high");
  await expect(gallery.getByRole("button", { name: /^Image \d of 3$/ })).toHaveCount(3);
  await expect(gallery.getByRole("button", { name: "Image 1 of 3" })).toHaveAttribute(
    "aria-current",
    "true",
  );
});
