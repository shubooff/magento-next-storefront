import { expect, test } from "@playwright/test";
import type { Locator } from "@playwright/test";

import { en } from "@/messages/en";

import { setCartCookie } from "../support/cart";
import { hydrated } from "../support/hydration";

// The drawers' top row and the phone menu's groups, on a phone and, for the cart, on the desktop.

/** From the close button to the drawer's right edge, once the drawer has slid in. */
async function expectInCorner(drawer: Locator, close: string) {
  await expect
    .poll(() =>
      drawer.evaluate((element, name) => {
        const button = [...element.querySelectorAll("button")].find((b) => b.textContent === name)!;
        return element.getBoundingClientRect().right - button.getBoundingClientRect().right;
      }, close),
    )
    .toBe(16);
}

for (const [name, viewport] of [
  ["a phone", { width: 390, height: 844 }],
  ["the desktop", { width: 1440, height: 900 }],
] as const) {
  test(`the cart drawer's close button stands in the corner, on ${name} (#787)`, async ({
    page,
    context,
  }) => {
    await setCartCookie(context, "e2e-board-drawer");
    await page.setViewportSize(viewport);
    await page.goto("/linen-wrap-dress?color=10&size=31");
    const add = page.locator('[data-slot="add-to-cart"]:visible');
    await hydrated(add);
    await expect(add).toBeEnabled();
    await add.click();
    await expectInCorner(page.locator('[data-slot="cart-drawer"]'), en.cart.close);
  });
}

test.describe("the phone menu", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("its close button stands in the corner, as the filter drawer's (#787)", async ({ page }) => {
    await page.goto("/women");
    const menu = page.locator('[data-slot="mobile-nav-trigger"]:visible');
    await hydrated(menu);
    await menu.click();
    await expectInCorner(page.getByRole("dialog", { name: en.header.menu }), en.header.closeMenu);
    await page.keyboard.press("Escape");
    const filters = page.locator('[data-slot="filter-drawer-trigger"]:visible');
    await filters.click();
    await expectInCorner(
      page.getByRole("dialog", { name: en.listing.filters }),
      en.listing.closeFilters,
    );
  });

  test("a group's name is a link, stronger than what is inside it, which is indented (#793)", async ({
    page,
  }) => {
    await page.goto("/");
    const trigger = page.locator('[data-slot="mobile-nav-trigger"]:visible');
    await hydrated(trigger);
    await trigger.click();
    const menu = page.getByRole("dialog", { name: en.header.menu });
    await menu.getByRole("button", { name: "Women", exact: true }).click();
    const link = (name: string) => menu.getByRole("link", { name, exact: true });
    const look = (name: string) =>
      link(name).evaluate((element) => ({
        x: element.getBoundingClientRect().x,
        weight: getComputedStyle(element).fontWeight,
        colour: getComputedStyle(element).color,
      }));
    await expect(link("Clothing")).toHaveAttribute("href", "/women/clothing");
    // The drawer has slid in.
    await expect.poll(async () => (await look("Clothing")).x).toBe(28);
    const group = await look("Clothing");
    const inside = await look("Dresses");
    expect(group.weight).toBe("500");
    expect(inside.weight).toBe("400");
    expect(inside.colour).not.toBe(group.colour);
    expect(inside.x).toBe(40);
    // A child without children is a group's name too.
    expect(await look("Shoes")).toEqual(group);
    await link("Clothing").click();
    await expect(page).toHaveURL(/\/women\/clothing$/);
  });
});
