import { readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";

import { en } from "@/messages/en";

import { setCartCookie } from "../support/cart";
import {
  configurableValueUids,
  recordedCartAdd,
  withProductOptionUids,
  injectData,
  injectErrors,
  removeInjection,
  requestCount,
} from "../support/fixture-origin";
import {
  CANCELLATION_NUMBER,
  cancellationInput,
  cancellationPath,
  offerCancellation,
  ownCancellationLink,
} from "../support/guest-order";
import { hydrated } from "../support/hydration";
import { focusShown, tabTo } from "../support/keyboard";

// Spec 07 section 10, check 3 (P7-8, #82): from the product page's options to the checkout with the
// keyboard alone. No focus() call: every control under test is reached with Tab. The carts are
// this file's own IDs, answered from the board carts' recordings, so no spec beside it shares them.

type CartData = { itemsV2: { items: Record<string, unknown>[] } };

function recorded(operation: string, file: string): Record<string, unknown> {
  const recording = path.resolve("tests/fixtures/origin", operation, `${file}.json`);
  return (
    JSON.parse(readFileSync(recording, "utf8")) as { response: { data: Record<string, unknown> } }
  ).response.data;
}

const DRESS = "W-DRS-01";
// The dress's option value UIDs, read by label so a catalogue reinstall cannot break the match (#800).
let OLIVE: string;
let SAND: string;
let SIZE_S: string;
let dressOptions: Map<string, Map<string, string>>;

test.beforeAll(async () => {
  dressOptions = await configurableValueUids("linen-wrap-dress");
  const colour = dressOptions.get("Colour");
  OLIVE = colour?.get("Olive") ?? "";
  SAND = colour?.get("Sand") ?? "";
  SIZE_S = dressOptions.get("Size")?.get("S") ?? "";
  if (!OLIVE || !SAND || !SIZE_S) throw new Error("the dress's Olive, Sand or S option is missing");
});

const injected: [string, Record<string, unknown>][] = [];

async function answer(operation: string, variables: Record<string, unknown>, data: unknown) {
  await removeInjection(operation, variables);
  injected.push([operation, variables]);
  await injectData(operation, variables, data, 20);
}

test.afterEach(async () => {
  for (const [operation, variables] of injected.splice(0))
    await removeInjection(operation, variables);
});

/** An add of the dress in this colour and size S, whichever order the options are sent in. */
async function answerAdd(cartId: string, colour: string, cart: unknown) {
  for (const selected of [
    [colour, SIZE_S],
    [SIZE_S, colour],
  ]) {
    await answer(
      "AddToCart",
      { cartId, items: [{ sku: DRESS, quantity: 1, selected_options: selected }] },
      { addProductsToCart: { user_errors: [], cart } },
    );
  }
}

/** A cart of the test's own that holds a recorded cart, and whose page prefetches nothing. */
async function openCart(context: BrowserContext, data: unknown, count: number): Promise<string> {
  const cartId = `e2e-keyboard-${crypto.randomUUID()}`;
  await context.route("**/*", (route) =>
    route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
  );
  await answer("Cart", { cartId }, { cart: data });
  await answer(
    "CartQuantity",
    { cartId },
    { cart: { total_quantity: count, itemsV2: { total_count: count } } },
  );
  await setCartCookie(context, cartId);
  return cartId;
}

const boardCart = () => recorded("Cart", "8f4ccb9bf2047be2").cart as CartData;
/** The drawer's board cart before the add of the dress, and after it. */
const drawerCart = () => recorded("Cart", "b4aaaf2f022ef7f2").cart as CartData;
const drawerCartWithDress = (): CartData =>
  recordedCartAdd("e2e-board-drawer", "W-DRS-01", [SIZE_S, OLIVE], dressOptions) as CartData;

for (const [label, viewport] of [
  ["desktop", { width: 1280, height: 900 }],
  ["phone", { width: 360, height: 800 }],
] as const) {
  test(`add to cart, the drawer and the checkout by keyboard alone (${label})`, async ({
    page,
    context,
  }) => {
    test.slow();
    const cartId = await openCart(context, drawerCart(), 2);
    await answerAdd(cartId, OLIVE, drawerCartWithDress());
    await answer("CheckoutCart", { cartId }, recorded("CheckoutCart", "8f4ccb9bf2047be2"));
    await page.setViewportSize(viewport);
    await page.goto("/linen-wrap-dress?color=10&size=31");

    const add = page.locator('[data-slot="add-to-cart"]:visible');
    await hydrated(add);
    await expect(add).toBeEnabled();
    await tabTo(page, add);
    expect(await focusShown(page)).toBe(true);
    await page.keyboard.press("Enter");

    const drawer = page.getByRole("dialog", { name: en.cart.title });
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('[data-slot="cart-line"]')).toHaveCount(3);
    await expect(drawer.locator('[data-slot="cart-line"][data-pending]')).toHaveCount(0);
    const inside = () => drawer.evaluate((element) => element.contains(document.activeElement));
    await expect.poll(inside).toBe(true);

    // The focus stays in the drawer all the way round, both ways.
    const checkout = drawer.getByRole("link", { name: en.cart.checkout, exact: true });
    await tabTo(page, checkout);
    for (const key of ["Tab", "Shift+Tab"]) {
      for (let step = 0; step < 30; step++) {
        await page.keyboard.press(key);
        await expect.poll(inside, `${key}, press ${step + 1}`).toBe(true);
      }
    }

    // Escape closes it and gives the focus back to what opened it.
    await page.keyboard.press("Escape");
    await expect(drawer).toBeHidden();
    await expect(add).toBeFocused();

    await page.keyboard.press("Enter");
    await expect(drawer).toBeVisible();
    await expect(drawer.locator('[data-slot="cart-line"][data-pending]')).toHaveCount(0);
    await tabTo(page, checkout);
    expect(await focusShown(page)).toBe(true);
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/checkout$/);
    await expect(
      page.getByRole("heading", { level: 1, name: en.checkout.pageTitle }),
    ).toBeVisible();
  });
}

for (const place of ["the cart page", "the drawer"] as const) {
  test.describe(`a line's editor in ${place}`, () => {
    /** The first line's Edit pressed; answers the lines, that button and the editor. */
    async function openEditor(page: Page, context: BrowserContext) {
      const cart =
        place === "the cart page"
          ? withProductOptionUids(boardCart(), "W-DRS-01", dressOptions)
          : drawerCartWithDress();
      let cartId: string;
      let lines = page.locator('main [data-slot="cart-line"]');
      if (place === "the cart page") {
        cartId = await openCart(context, cart, 3);
        await page.goto("/cart");
      } else {
        cartId = await openCart(context, drawerCart(), 2);
        await answerAdd(cartId, OLIVE, cart);
        await page.goto("/linen-wrap-dress?color=10&size=31");
        const add = page.locator('[data-slot="add-to-cart"]:visible');
        await hydrated(add);
        await add.click();
        lines = page.locator('[data-slot="cart-drawer"] [data-slot="cart-line"]');
        await expect(lines).toHaveCount(3);
        await answer("Cart", { cartId }, { cart });
      }
      const edit = lines.first().getByRole("button", { name: /^Edit / });
      await expect(edit).toBeEnabled();
      await hydrated(edit);
      await tabTo(page, edit);
      await page.keyboard.press("Enter");
      const editor = page.locator('[data-slot="cart-line-editor"]');
      await expect(editor.getByRole("button", { name: en.cart.cancel })).toBeEnabled();
      return { cartId, cart, lines, edit, editor };
    }

    test("Cancel gives the focus back to Edit", async ({ page, context }) => {
      const { edit, editor } = await openEditor(page, context);
      await tabTo(page, editor.getByRole("button", { name: en.cart.cancel }));
      await page.keyboard.press("Enter");
      await expect(editor).toHaveCount(0);
      await expect(edit).toBeFocused();
    });

    test("Save gives the focus to the changed line's Edit", async ({ page, context }) => {
      const { cartId, cart, lines, editor } = await openEditor(page, context);
      const [old, ...rest] = cart.itemsV2.items;
      // Magento answers the change with a new line, and then takes the old one away.
      const sand = {
        ...old,
        uid: "OTk5OQ==",
        configurable_options: [
          {
            configurable_product_option_value_uid: SAND,
            option_label: "Colour",
            value_label: "Sand",
          },
          { configurable_product_option_value_uid: SIZE_S, option_label: "Size", value_label: "S" },
        ],
      };
      const having = (items: unknown[]) => ({ ...cart, itemsV2: { ...cart.itemsV2, items } });
      await answerAdd(cartId, SAND, having([sand, old, ...rest]));
      await answer(
        "RemoveCartLine",
        { cartId, uid: old!.uid },
        { removeItemFromCart: { cart: having([sand, ...rest]) } },
      );
      await tabTo(page, editor.getByRole("button", { name: /^Colour Sand/ }));
      await page.keyboard.press("Enter");
      const save = editor.getByRole("button", { name: en.cart.saveChanges });
      await expect(save).toBeEnabled();
      await tabTo(page, save);
      await page.keyboard.press("Enter");
      await expect(editor).toHaveCount(0);
      await expect(lines.first()).toContainText("Colour: Sand");
      await expect(lines.first().getByRole("button", { name: /^Edit / })).toBeFocused();
    });
  });
}

test("Remove on the cart page keeps the focus in the list", async ({ page, context }) => {
  const cart = boardCart();
  const cartId = await openCart(context, cart, 3);
  const [first, ...rest] = cart.itemsV2.items;
  await answer(
    "RemoveCartLine",
    { cartId, uid: first!.uid },
    { removeItemFromCart: { cart: { ...cart, itemsV2: { ...cart.itemsV2, items: rest } } } },
  );
  await page.goto("/cart");
  const lines = page.locator('main [data-slot="cart-line"]');
  const remove = lines.first().getByRole("button", { name: /^Remove / });
  await expect(remove).toBeEnabled();
  await hydrated(remove);
  await tabTo(page, remove);
  await page.keyboard.press("Enter");
  await expect(lines).toHaveCount(2);
  await expect(page.locator('main [data-slot="cart-lines"]')).toBeFocused();
  await page.keyboard.press("Tab");
  await expect(lines.first().locator('[data-slot="cart-line-name"]')).toBeFocused();
  // The page takes the line out before Magento answers, so all of this can pass with the request on
  // its way; its answer is this test's, and goes with it.
  await expect.poll(() => requestCount("RemoveCartLine", { cartId, uid: first!.uid })).toBe(1);
});

test("Remove of the last line on the cart page gives the focus to the empty cart's message (#785)", async ({
  page,
  context,
}) => {
  const cart = boardCart();
  const [only] = cart.itemsV2.items;
  const having = (items: unknown[]) => ({ ...cart, itemsV2: { ...cart.itemsV2, items } });
  const cartId = await openCart(context, having([only]), 1);
  await answer(
    "RemoveCartLine",
    { cartId, uid: only!.uid },
    { removeItemFromCart: { cart: having([]) } },
  );
  await page.goto("/cart");
  const remove = page.locator('main [data-slot="cart-line"]').getByRole("button", {
    name: /^Remove /,
  });
  await expect(remove).toBeEnabled();
  await hydrated(remove);
  await tabTo(page, remove);
  await page.keyboard.press("Enter");
  const message = page
    .locator('main [data-slot="cart-empty"]')
    .getByRole("heading", { name: en.cart.empty });
  await expect(message).toBeFocused();
  expect(await focusShown(page)).toBe(true);
  await expect.poll(() => requestCount("RemoveCartLine", { cartId, uid: only!.uid })).toBe(1);
  await expect(message).toBeFocused();
  // The next Tab goes on from there: the sign-in link under the message.
  await page.keyboard.press("Tab");
  await expect(
    page.locator('main [data-slot="cart-empty"]').getByRole("link", { name: en.cart.signIn }),
  ).toBeFocused();
});

test("a cart that turns out empty when the page reads it takes no focus (#785)", async ({
  page,
  context,
}) => {
  const cart = boardCart();
  const cartId = await openCart(context, cart, 3);
  await page.goto("/");
  await expect(page.locator('[data-slot="cart-count"]:visible')).toHaveText("4");
  // Emptied in another tab: this page still knows the lines, and draws them until its read is taken
  // in, before it is painted: the lines are seen only in what is taken out.
  await page.evaluate(() => {
    const seen: string[] = [];
    Object.assign(window, { __seen: seen });
    new MutationObserver((records) => {
      for (const node of records.flatMap((record) => [...record.removedNodes]))
        if (node instanceof Element && node.querySelector('[data-slot="cart-line-edit"]'))
          seen.push("lines");
    }).observe(document.body, { subtree: true, childList: true });
  });
  const empty = { ...cart, total_quantity: 0, itemsV2: { ...cart.itemsV2, items: [] } };
  await answer("Cart", { cartId }, { cart: empty });
  const link = page.locator('header a[href="/cart"]:visible');
  await link.click();
  // Nothing holds the focus, as after Back.
  await link.blur();
  const message = page.locator('main [data-slot="cart-empty-title"]:visible');
  await expect(message).toBeVisible();
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __seen: string[] }).__seen)).not.toEqual(
    [],
  );
  await expect(message).not.toBeFocused();
});

test("a guest cancels an order: no answer keeps the focus on the button, the answer takes it", async ({
  page,
}) => {
  const link = ownCancellationLink(8210);
  const input = cancellationInput(link);
  await offerCancellation("open", 20, link);
  await removeInjection("ConfirmGuestOrderCancel", input);
  await injectErrors("ConfirmGuestOrderCancel", input, [{ message: "Internal server error" }]);
  await page.goto(cancellationPath(link));
  const view = page.locator('[data-slot="guest-cancellation"]:not([aria-busy])');
  const cancel = view.getByRole("button", {
    name: en.account.guestCancelConfirm.replace("{number}", CANCELLATION_NUMBER),
  });
  await hydrated(cancel);
  await tabTo(page, cancel);
  await page.keyboard.press("Enter");
  await expect(view.getByRole("alert")).toHaveText(en.account.guestCancelFailed);
  await expect(cancel).toBeFocused();
  await injectData("ConfirmGuestOrderCancel", input, {
    confirmCancelOrder: { error: null, errorV2: null, order: { number: CANCELLATION_NUMBER } },
  });
  await page.keyboard.press("Enter");
  const title = view.getByRole("heading", { level: 1 });
  await expect(title).toHaveText(en.account.guestCancelDoneTitle);
  await expect(title).toBeFocused();
});

for (const [name, route] of [
  ["a category", "/women/clothing"],
  ["the 404 page", "/e2e-no-such-page"],
] as const) {
  test(`the first Tab on ${name} offers "Skip to content", past the header`, async ({
    page,
    context,
  }) => {
    await context.route("**/*", (route) =>
      route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
    );
    await page.goto(route);
    const skip = page.getByRole("link", { name: en.header.skip });
    const box = () => skip.evaluate((element) => element.getBoundingClientRect().width);
    expect(await box()).toBeLessThanOrEqual(1);
    await page.keyboard.press("Tab");
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport({ ratio: 1 });
    expect(await box()).toBeGreaterThan(24);
    expect(await focusShown(page)).toBe(true);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    expect(
      await page.evaluate(() => document.querySelector("main")!.contains(document.activeElement)),
    ).toBe(true);
    // Out of sight again.
    expect(await box()).toBeLessThanOrEqual(1);
  });
}

// #789, D-254: the filters are over 40 stops. A category reached from another one must not jump to
// the listing the router keeps hidden.
for (const [name, route, next, stops] of [
  ["a category", "/women/clothing", undefined, 1],
  ["a category reached from another one", "/women/clothing", "/women", 1],
  // The search box and its button come first in the search's content.
  ["a search", "/search?q=linen", undefined, 4],
] as const) {
  test(`"Skip to products" on ${name} leads from the content's start to the first product`, async ({
    page,
  }) => {
    await page.goto(route);
    if (next) {
      const crumb = page
        .getByRole("navigation", { name: en.category.breadcrumb })
        .locator(`a[href="${next}"]`);
      await hydrated(crumb);
      await crumb.click();
      await expect(page).toHaveURL((url) => url.pathname === next);
    }
    const skip = page.getByRole("link", { name: en.category.skipToProducts });
    await expect(skip).toHaveCount(1);
    const box = () => skip.evaluate((element) => element.getBoundingClientRect().width);
    expect(await box()).toBeLessThanOrEqual(1);
    await page.getByRole("link", { name: en.header.skip }).focus();
    await page.keyboard.press("Enter");
    let presses = 0;
    while (presses < stops && !(await skip.evaluate((it) => it === document.activeElement))) {
      await page.keyboard.press("Tab");
      presses += 1;
    }
    await expect(skip).toBeFocused();
    await expect(skip).toBeInViewport({ ratio: 1 });
    expect(await focusShown(page)).toBe(true);
    await page.keyboard.press("Enter");
    await page.keyboard.press("Tab");
    const first = page.locator('[data-slot="product-card"] a').filter({ visible: true }).first();
    await expect(first).toBeFocused();
    expect(await box()).toBeLessThanOrEqual(1);
  });
}

test("a refused sign-in leaves the focus on its button", async ({ page }) => {
  const email = `e2e-keyboard-${crypto.randomUUID()}@example.com`;
  const variables = { email, password: "xxxxxxxx" };
  await injectErrors("GenerateCustomerToken", variables, [
    {
      message: "The account sign-in was incorrect or your account is disabled temporarily.",
      extensions: { category: "graphql-authentication" },
    },
  ]);
  injected.push(["GenerateCustomerToken", variables]);
  await page.goto("/sign-in");
  const form = page.locator(`[data-slot="sign-in"]`);
  const send = form.getByRole("button", { name: en.account.signIn, exact: true });
  await hydrated(send);
  await tabTo(page, form.getByLabel(en.account.email, { exact: true }));
  await page.keyboard.type(email);
  await tabTo(page, form.getByLabel(en.account.password, { exact: true }));
  await page.keyboard.type(variables.password);
  await tabTo(page, send);
  await page.keyboard.press("Enter");
  await expect(form.getByRole("alert")).toBeVisible();
  await expect(send).toBeFocused();
});
