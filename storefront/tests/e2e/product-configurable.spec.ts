import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

// A configurable product's options (P2-5; spec 03, section 4, check 4), in both projects, with
// Shubo_E2eFixtures' E2E-CONFIG: colour Black (4) or Navy (13) × size S (31) or M (32); M costs
// more than S. Its variants have no images of their own (Magento answers with its placeholder), so
// the image test uses the demo catalogue's Linen Wrap Dress (W-DRS-01), whose colours each have
// one. Locators take only visible elements: while the response streams, React keeps a
// boundary's content hidden beside its fallback until it swaps them.

const option = (page: Page, code: string, id: string) =>
  page.locator(
    `[data-slot="product-option"][data-option="${code}"]:visible [data-value="${id}"]:visible`,
  );

const price = (page: Page) => page.locator('[data-slot="product-price"]:visible');
const lead = (page: Page) => page.locator('[data-slot="product-gallery"]:visible img').first();

/** Waits until no request has started or ended on the page for a second. */
async function settle(page: Page) {
  let last = Date.now();
  const touch = () => {
    last = Date.now();
  };
  page.on("request", touch);
  page.on("requestfinished", touch);
  page.on("requestfailed", touch);
  await expect.poll(() => Date.now() - last >= 1000, { timeout: 15_000 }).toBe(true);
}

test("choosing options updates the price and URL without a request to the storefront", async ({
  page,
  baseURL,
}) => {
  await page.goto("/e2e-config");
  await expect(page.locator('[data-slot="product"]')).toHaveAttribute("data-type", "configurable");
  await expect(price(page)).toContainText(en.product.priceFrom);
  await expect(page.locator('[data-slot="add-to-cart"]:visible')).toBeDisabled();
  await expect(page.locator('[data-slot="stock-status"]:visible')).toHaveText(
    en.product.chooseOptions,
  );
  await settle(page);

  const requests: string[] = [];
  page.on("request", (request) => {
    if (baseURL && request.url().startsWith(baseURL)) requests.push(request.url());
  });
  // The picker answers once the page has hydrated.
  await expect(async () => {
    await option(page, "color", "4").click();
    await expect(page).toHaveURL(/\/e2e-config\?color=4$/, { timeout: 500 });
  }).toPass();
  await expect(page.getByText("Colour: Black")).toBeVisible();
  // A variant without an image of its own leaves the product's image in place.
  await expect(lead(page)).toHaveAttribute("alt", "E2E Configurable");

  await option(page, "size", "32").click();
  await expect(page).toHaveURL(/\/e2e-config\?color=4&size=32$/);
  await expect(price(page)).not.toContainText(en.product.priceFrom);
  const medium = await price(page).textContent();

  await option(page, "size", "31").click();
  await expect(page).toHaveURL(/\/e2e-config\?color=4&size=31$/);
  await expect(price(page)).not.toHaveText(medium ?? "");
  await expect(price(page)).toContainText(/\$[\d,]+\.\d{2}/);

  expect(requests).toEqual([]);
  // One preloaded image whatever is chosen.
  await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(1);
});

test("choosing a colour shows its variant's image first, without a request to the storefront", async ({
  page,
  baseURL,
}) => {
  await page.goto("/linen-wrap-dress");
  await expect(lead(page)).toHaveAttribute("alt", /sand, front view/);
  await settle(page);
  const requests: string[] = [];
  page.on("request", (request) => {
    if (baseURL && request.url().startsWith(baseURL)) requests.push(request.url());
  });
  await expect(async () => {
    await option(page, "color", "4").click();
    await expect(page).toHaveURL(/\/linen-wrap-dress\?color=4$/, { timeout: 500 });
  }).toPass();
  await expect(lead(page)).toHaveAttribute("alt", /black/i);
  await expect(lead(page)).toHaveAttribute("src", /black-front/);
  expect(requests).toEqual([]);
  await expect(page.locator('link[rel="preload"][as="image"]')).toHaveCount(1);
  // Reloading keeps it.
  await page.reload();
  await expect(lead(page)).toHaveAttribute("src", /black-front/);
});

test("reloading the URL restores the selection", async ({ page }) => {
  await page.goto("/e2e-config?color=4&size=32&utm_source=x");
  await expect(option(page, "color", "4")).toHaveAttribute("aria-pressed", "true");
  await expect(option(page, "size", "32")).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByText("Size: M")).toBeVisible();
  await expect(price(page)).not.toContainText(en.product.priceFrom);
  // A value the product does not have is ignored.
  await page.goto("/e2e-config?color=999&size=31");
  await expect(option(page, "size", "31")).toHaveAttribute("aria-pressed", "true");
  await expect(
    page.locator('[data-slot="product-options"]:visible [aria-pressed="true"]'),
  ).toHaveCount(1);
});

// E2E-CONFIG-NAVY-M is the fixtures' sold-out variant; the others are in stock.
test("a sold-out variant shows its label and disables the buy button", async ({ page }) => {
  await page.goto("/e2e-config?color=13");
  const box = page.locator('[data-slot="buy-box"]:visible');
  // Stock has arrived once the picker marks the sold-out size.
  await expect(option(page, "size", "32")).toHaveAttribute("data-state", "sold-out");
  await expect(option(page, "size", "32")).toHaveAccessibleName("Size M Sold out");
  await expect(option(page, "size", "32")).toContainText(en.product.soldOut);
  await expect(box.locator('[data-slot="stock-status"]')).toHaveText(en.product.chooseOptions);
  await expect(box.locator('[data-slot="add-to-cart"]')).toBeDisabled();

  await option(page, "size", "32").click();
  await expect(page).toHaveURL(/\/e2e-config\?color=13&size=32$/);
  await expect(page.getByText("Size: M, sold out")).toBeVisible();
  await expect(box).toHaveAttribute("data-stock", "sold-out");
  await expect(box.locator('[data-slot="stock-status"]')).toHaveText(en.product.soldOut);
  // Status is a word with an icon (spec 07, section 3.1): sold out is circle-x.
  await expect(box.locator('[data-slot="stock-status"] svg.lucide-circle-x')).toBeVisible();
  await expect(box.locator('[data-slot="add-to-cart"]')).toBeDisabled();

  await option(page, "size", "31").click();
  await expect(box).not.toHaveAttribute("data-stock", "sold-out");
  await expect(box.locator('[data-slot="stock-status"] svg.lucide-circle-x')).toHaveCount(0);
  await expect(box.locator('[data-slot="add-to-cart"]')).toBeEnabled();
  // The chosen size is pressed and filled in ink (Toggle's `option` variant, drawn from
  // `aria-pressed`, D-121); the sizes not chosen are not.
  await expect(option(page, "size", "31")).toHaveAttribute("aria-pressed", "true");
  await expect(option(page, "size", "32")).toHaveAttribute("aria-pressed", "false");
  const ink = await page.evaluate(() => getComputedStyle(document.body).color);
  await expect(option(page, "size", "31")).toHaveCSS("background-color", ink);
  await expect(option(page, "size", "32")).not.toHaveCSS("background-color", ink);
});

// The demo catalogue's Mohair-blend Cardigan (W-KNT-07): Magento reports the product itself sold out
// (the board "Product · desktop · sold out", which reads the recordings of this test).
test("a product whose every variant is sold out says so before a size is chosen", async ({
  page,
}) => {
  await page.goto("/mohair-blend-cardigan?color=21");
  const box = page.locator('[data-slot="buy-box"]:visible');
  await expect(box).toHaveAttribute("data-stock", "sold-out");
  await expect(page.getByText("Colour: Blush, sold out")).toBeVisible();
  const sizes = page.locator('[data-option="size"]:visible [data-slot="option-value"]');
  await expect(sizes).toHaveCount(5);
  for (const size of await sizes.all())
    await expect(size).toHaveAttribute("data-state", "sold-out");
  await expect(box.locator('[data-slot="stock-note"]')).toHaveText(en.product.allSoldOut);
  await expect(box.locator('[data-slot="add-to-cart"]')).toBeDisabled();
});
