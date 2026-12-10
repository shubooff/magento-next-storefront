import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { setCartCookie } from "../support/cart";
import { hydrated } from "../support/hydration";
import { fixtures, recording } from "../support/magento";

// A product's custom options in the cart (P5-10, #418; D-150), against the fixture origin's
// recordings: E2E-CUSTOM added to Shubo_E2eFixtures' empty cart `e2e-cart-custom` (a fixed masked ID,
// so the add's recording answers the same cart from run to run). While recording, that cart is
// emptied first. Options and values are found by their titles, never by a pinned uid.

test.beforeAll(async () => {
  if (recording()) await fixtures.resetCarts(["e2e-cart-custom"]);
});

const drawer = (page: Page) => page.locator('[data-slot="cart-drawer"]');
const announcement = (page: Page) => drawer(page).locator('[data-slot="cart-announcement"]');
const lines = (page: Page) => drawer(page).locator('[data-slot="cart-line"]');
const addButton = (page: Page) =>
  page.locator('[data-slot="buy-box"]:visible [data-slot="add-to-cart"]');
const options = (page: Page) => page.locator('[data-slot="custom-options"]:visible');
const monogram = (page: Page) => options(page).getByLabel(/^Monogram/);

test("a required option is asked for, then the product is added with its options shown on the line", async ({
  page,
  context,
}) => {
  await setCartCookie(context, "e2e-cart-custom");
  await page.goto("/e2e-custom");
  // Nothing is sent while the monogram is empty.
  await expect(addButton(page)).toBeEnabled();
  await addButton(page).click();
  await expect(monogram(page)).toHaveAttribute("aria-invalid", "true");
  await expect(announcement(page)).toHaveCount(0);

  await hydrated(monogram(page));
  await monogram(page).fill("ABC");
  await expect(monogram(page)).not.toHaveAttribute("aria-invalid", "true");
  await options(page)
    .getByLabel(/^Gift wrap/)
    .selectOption({ label: "Linen pouch, +$6.00" });
  await addButton(page).click();
  await expect(announcement(page)).toHaveText(
    en.cart.added.replace("{product}", "E2E Custom options, ABC, Linen pouch"),
  );
  await expect(drawer(page).locator('[data-slot="cart-line"][data-pending]')).toHaveCount(0);
  await expect(lines(page)).toHaveCount(1);
  const line = lines(page).first();
  await expect(line).toContainText("ABC");
  await expect(line).toContainText("Linen pouch");
  await expect(line).toContainText("$46.00");
});

test("a product with a required file option is not sold online", async ({ page }) => {
  await page.goto("/e2e-custom-file");
  await expect(page.getByText(en.product.notAvailable).first()).toBeVisible();
  await expect(page.locator('[data-slot="add-to-cart"]')).toHaveCount(0);
});
