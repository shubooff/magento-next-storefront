import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { en } from "@/messages/en";

import { setCartCookie } from "../support/cart";
import { hydrated } from "../support/hydration";

// The cart and the drawers on a phone at 200 % page zoom (#783): a 390 × 844 phone is then a window
// of 195 × 422 CSS px. The name can be read, every button is inside the window, and nothing scrolls
// sideways. The cart's own layout for it starts
// under 280 px; from there on the boards' layout holds.

const ZOOMED = { width: 195, height: 422 };

/** What stands past the window's left or right edge, or is squeezed to nothing. */
async function cutOff(root: Locator): Promise<string[]> {
  return root.evaluate((element) => {
    const wide = document.documentElement.clientWidth;
    return [...element.querySelectorAll("a, button, input, [data-slot='cart-line-name']")]
      .filter((control) => control.checkVisibility())
      .flatMap((control) => {
        const { left, right, width } = control.getBoundingClientRect();
        if (left >= -0.5 && right <= wide + 0.5 && width >= 1) return [];
        const name = control.getAttribute("aria-label") ?? control.textContent;
        return [`${name}: ${left} to ${right} of ${wide}`];
      });
  });
}

const sideways = (page: Page) =>
  page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);

/** The name's lines hold words, not letters: wide enough for "Linen Wrap". */
async function expectReadable(name: Locator) {
  await expect.poll(async () => (await name.boundingBox())?.width ?? 0).toBeGreaterThan(80);
}

test("the cart page can be read and used in a 195 px window (#783)", async ({ page, context }) => {
  await setCartCookie(context, "e2e-board-cart");
  await page.setViewportSize(ZOOMED);
  await page.goto("/cart");
  const cart = page.locator('[data-slot="cart-page"]:not([aria-busy]):visible');
  await expect(cart.locator('[data-slot="cart-line"]')).toHaveCount(3);
  await expectReadable(cart.locator('[data-slot="cart-line-name"]').first());
  await expect.poll(() => cutOff(cart)).toEqual([]);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
  const edit = cart.getByRole("button", { name: /^Edit / }).first();
  await hydrated(edit);
  await edit.click();
  const editor = cart.locator('[data-slot="cart-line-editor"]');
  await expect(editor.getByRole("button", { name: en.cart.cancel })).toBeEnabled();
  await expect.poll(() => cutOff(editor)).toEqual([]);
  expect(await sideways(page)).toBeLessThanOrEqual(0);
});

test("the cart drawer can be read and used in a 195 px window (#783)", async ({
  page,
  context,
}) => {
  await setCartCookie(context, "e2e-board-drawer");
  await page.setViewportSize(ZOOMED);
  await page.goto("/linen-wrap-dress?color=10&size=31");
  const add = page.locator('[data-slot="add-to-cart"]:visible');
  await hydrated(add);
  await expect(add).toBeEnabled();
  await add.click();
  const drawer = page.locator('[data-slot="cart-drawer"]');
  await expect(drawer.locator('[data-slot="cart-line"]')).toHaveCount(3);
  await expect(drawer.locator('[data-slot="cart-line"][data-pending]')).toHaveCount(0);
  await expectReadable(drawer.locator('[data-slot="cart-line-name"]').first());
  await expect.poll(() => cutOff(drawer)).toEqual([]);
  const edit = drawer.getByRole("button", { name: /^Edit / }).first();
  await edit.click();
  const editor = drawer.locator('[data-slot="cart-line-editor"]');
  await expect(editor.getByRole("button", { name: en.cart.cancel })).toBeEnabled();
  await expect.poll(() => cutOff(drawer)).toEqual([]);
  await editor.getByRole("button", { name: en.cart.cancel }).click();
  // The lines keep a part of the window: the foot does not take all of it.
  const first = drawer.locator('[data-slot="cart-line"]').first();
  await first.getByRole("button", { name: /^Remove / }).scrollIntoViewIfNeeded();
  await expect(first.getByRole("button", { name: /^Remove / })).toBeInViewport({ ratio: 1 });
});

test("the filters and the menu can be used in a 195 px window (#783)", async ({ page }) => {
  await page.setViewportSize(ZOOMED);
  await page.goto("/women");
  const filters = page.locator('[data-slot="filter-drawer-trigger"]:visible');
  await hydrated(filters);
  await filters.click();
  const drawer = page.getByRole("dialog", { name: en.listing.filters });
  await expect(drawer).toBeVisible();
  await expect.poll(() => cutOff(drawer)).toEqual([]);
  await page.keyboard.press("Escape");
  await expect(drawer).toBeHidden();

  const menuButton = page.locator('[data-slot="mobile-nav-trigger"]:visible');
  await hydrated(menuButton);
  await menuButton.click();
  const menu = page.getByRole("dialog", { name: en.header.menu });
  await expect(menu.getByRole("link", { name: en.account.createAccount })).toBeVisible();
  await expect.poll(() => cutOff(menu)).toEqual([]);
});
