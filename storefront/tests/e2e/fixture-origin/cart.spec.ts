import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { setCartCookie } from "../support/cart";
import { injectCouponRefusal } from "../support/fixture-origin";
import { fixtures, recording } from "../support/magento";

// The cart's states as the Cart boards draw them (P5-1), against the fixture origin's recordings of
// Shubo_E2eFixtures' board carts: each has a fixed masked ID, so the recordings are the same from
// run to run. These are also the states the design tests load (design/manifest.ts). While recording,
// the board carts are put back first, since the drawer's tests add to them.

test.beforeAll(async () => {
  if (recording()) {
    // Its own carts only: the type specs beside it add to theirs.
    await fixtures.resetCarts([
      "e2e-board-cart",
      "e2e-board-cart-nocoupon",
      "e2e-board-updating",
      "e2e-board-drawer",
    ]);
  }
});

const drawer = (page: Page) => page.locator('[data-slot="cart-drawer"]');
const lines = (page: Page) => page.locator('[data-slot="cart-line"]');
/** The cart's three board lines, newest first. */
const BOARD_LINES = ["Linen Wrap Dress", "Wool Mini Skirt", "E2E Low stock"];
/** The Linen Wrap Dress with Olive and S chosen (the demo catalogue's option IDs). */
const DRESS = "/linen-wrap-dress?color=10&size=31";

async function addFromBuyBox(page: Page) {
  const button = page.locator('[data-slot="add-to-cart"]:visible');
  await expect(button).toBeEnabled();
  await button.click();
  await expect(drawer(page).locator('[data-slot="cart-announcement"]')).toBeVisible();
  await expect(drawer(page).locator('[data-slot="cart-line"][data-pending]')).toHaveCount(0);
}

test("the cart page shows Magento's lines, a line that needs attention and the coupon", async ({
  page,
  context,
}) => {
  await setCartCookie(context, "e2e-board-cart");
  await page.goto("/cart");
  await expect(lines(page)).toHaveCount(3);
  for (const [index, name] of BOARD_LINES.entries()) {
    await expect(lines(page).nth(index)).toContainText(name);
  }
  await expect(lines(page).first()).toContainText("Colour: Olive");
  await expect(lines(page).first()).toContainText("$129.00 each");
  await expect(page.locator('[data-slot="cart-attention"]')).toHaveText(en.cart.attention);
  await expect(lines(page).nth(2).getByRole("alert")).toHaveText("Not enough items for sale");
  await expect(page.getByRole("button", { name: en.cart.checkout })).toBeDisabled();
  await expect(page.getByText(en.cart.checkoutBlocked)).toBeVisible();
  const summary = page.locator('[data-slot="cart-summary"]');
  await expect(
    summary.getByRole("button", { name: en.cart.removeCode.replace("{code}", "WELCOME10") }),
  ).toBeVisible();
  await expect(summary.locator('[data-slot="cart-totals"]')).toContainText("$244.00");
  await expect(summary.locator('[data-slot="cart-totals"]')).toContainText("−$24.40");
  await expect(page.locator('[data-slot="cart-total"]')).toHaveText("$219.60");
  await expect(page.locator('[data-slot="cart-count"]')).toHaveText("4");
});

test("a refused coupon shows Magento's message under the field", async ({ page, context }) => {
  await setCartCookie(context, "e2e-board-cart-nocoupon");
  await page.goto("/cart");
  await injectCouponRefusal("e2e-board-cart-nocoupon", "SUMMER15");
  const form = page.locator('[data-slot="coupon-form"]');
  await form.getByRole("textbox").fill("SUMMER15");
  await form.getByRole("button", { name: en.cart.apply }).click();
  await expect(form.getByRole("alert")).toHaveText(
    "The coupon code isn't valid. Verify the code and try again.",
  );
  await expect(form.getByRole("textbox")).toHaveAttribute("aria-invalid", "true");
  await expect(page.locator('[data-slot="cart-total"]')).toHaveText("$244.00");
});

test("an empty discount code says so under the field and sends nothing (#348)", async ({
  page,
  context,
}) => {
  await setCartCookie(context, "e2e-board-cart-nocoupon");
  await page.goto("/cart");
  // Counted from here: the page's own cart summary action runs once it has loaded.
  await page.waitForLoadState("networkidle");
  const form = page.locator('[data-slot="coupon-form"]');
  const actions: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"])
      actions.push(request.url());
  });
  const field = form.getByRole("textbox", { name: en.cart.discountCode });
  await form.getByRole("button", { name: en.cart.apply }).click();
  await expect(form.getByRole("alert")).toHaveText(en.cart.codeRequired);
  await expect(field).toHaveAttribute("aria-invalid", "true");
  await expect(field).toBeFocused();
  await field.fill("SUMMER15");
  await expect(form.getByRole("alert")).toHaveCount(0);
  await expect(field).not.toHaveAttribute("aria-invalid");
  expect(actions).toEqual([]);
});

test("the buy box's quantity stepper takes buttons, arrow keys and a typed quantity (#348)", async ({
  page,
}) => {
  // A product with no "only n left", so the stepper can go above 2.
  await page.goto("/e2e-simple");
  const stepper = page.locator('[data-slot="buy-box"]:visible [data-slot="quantity-stepper"]');
  const field = stepper.getByRole("textbox", { name: en.product.quantity });
  const decrease = stepper.getByRole("button", { name: en.cart.decrease });
  const increase = stepper.getByRole("button", { name: en.cart.increase });
  await expect(page.locator('[data-slot="add-to-cart"]:visible')).toBeEnabled();
  await expect(field).toHaveValue("1");
  await expect(decrease).toBeDisabled();
  await increase.click();
  await expect(field).toHaveValue("2");
  await expect(decrease).toBeEnabled();
  await field.focus();
  await page.keyboard.press("ArrowUp");
  await expect(field).toHaveValue("3");
  await page.keyboard.press("ArrowDown");
  await expect(field).toHaveValue("2");
  await field.fill("5");
  await page.keyboard.press("Enter");
  await expect(field).toHaveValue("5");
  // An empty field puts the quantity back when it loses focus.
  await field.fill("");
  await page.keyboard.press("Tab");
  await expect(field).toHaveValue("5");
  // The buttons stay in the tab order, as before the stepper moved onto NumberField.
  await expect(increase).toBeFocused();
});

test("an empty cart shows the categories and new products", async ({ page }) => {
  await page.goto("/cart");
  // Only the visible copy: the streamed one can still sit in React's hidden segment (#361).
  const empty = page.locator('[data-slot="cart-empty"]:visible');
  await expect(empty.getByRole("heading", { level: 2, name: en.cart.empty })).toBeVisible();
  await expect(empty.getByRole("navigation", { name: en.cart.categories })).toBeVisible();
  await expect(empty.locator('[data-slot="product-card"]')).toHaveCount(4);
  await expect(page.locator('[data-slot="cart-count"]')).toHaveText("0");
});

test("Add to cart opens the drawer with the line, Magento's totals and the coupon (D-087)", async ({
  page,
  context,
}) => {
  await setCartCookie(context, "e2e-board-drawer");
  await page.goto(DRESS);
  await addFromBuyBox(page);
  await expect(drawer(page).locator('[data-slot="cart-announcement"]')).toHaveText(
    en.cart.added.replace("{product}", "Linen Wrap Dress, S, Olive"),
  );
  await expect(lines(page)).toHaveCount(3);
  await expect(lines(page).first()).toHaveAttribute("data-added", "true");
  await expect(drawer(page).locator('[data-slot="cart-drawer-count"]')).toHaveText("4 items");
  await expect(page.locator('[data-slot="cart-total"]')).toHaveText("$219.60");
  await expect(page.locator('[data-slot="cart-count"]')).toHaveText("4");
});

test("while a change is on its way the totals read Updating… and Checkout waits", async ({
  page,
  context,
}) => {
  await setCartCookie(context, "e2e-board-updating");
  await page.goto(DRESS);
  await addFromBuyBox(page);
  await expect(lines(page).nth(2).getByRole("alert")).toHaveText("Not enough items for sale");
  await page.route("**/*", (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? new Promise(() => {})
      : route.fallback(),
  );
  const second = lines(page).nth(1);
  await second.getByRole("button", { name: en.cart.increase }).click();
  await second.getByRole("button", { name: en.cart.increase }).click();
  await expect(second.locator('[data-slot="quantity-value"]')).toHaveValue("3");
  await expect(second.locator('[data-slot="cart-line-total"]')).toHaveText(en.cart.updatingFigure);
  await expect(second.getByRole("status", { name: en.cart.updating })).toBeVisible();
  await expect(page.locator('[data-slot="cart-total"]')).toHaveText(en.cart.updatingFigure);
  await expect(drawer(page).getByRole("button", { name: en.cart.checkout })).toBeDisabled();
});

test("removing the last line leaves the empty drawer", async ({ page }) => {
  await page.goto("/e2e-simple");
  await addFromBuyBox(page);
  await drawer(page)
    .getByRole("button", { name: en.cart.removeLine.replace("{name}", "E2E Simple") })
    .click();
  await expect(drawer(page).locator('[data-slot="cart-drawer-empty"]')).toBeVisible();
  await expect(drawer(page).getByRole("heading", { name: en.cart.empty })).toBeVisible();
  await expect(drawer(page).locator('[data-slot="cart-drawer-count"]')).toHaveText("0 items");
});
