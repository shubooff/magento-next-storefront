import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import {
  expectHardNavigation,
  PASSWORD,
  register,
  sessionCookie,
  signIn,
  signInCard,
  signOut,
  uniqueEmail,
} from "../support/account";
import { cartCount, readCartCookieOf } from "../support/cart";
import { fixtures } from "../support/magento";

// The cart's lifecycle (P5-3, spec 05 section 4.3) against local Magento: the guest cart merged at
// sign-in, once, also when two tabs sign in at the same moment (check 3); a session Magento no
// longer takes, met by a cart action (check 5); and a cart Magento deleted (check 6). Each test
// registers its own customer (`e2e-…@example.com`) or is a guest of its own. E2E-SIMPLE and the
// paging products have 100 in stock (Shubo_E2eFixtures).

test.beforeAll(async () => {
  await fixtures.reset();
});

const drawer = (page: Page) => page.locator('[data-slot="cart-drawer"]');
const addButton = (page: Page) => page.locator('[data-slot="add-to-cart"]:visible');
const lines = (page: Page) => page.locator('[data-slot="cart-line"]');
/** The visible empty cart (a streamed copy may sit hidden for a moment, #361). */
const emptyCart = (page: Page) => page.locator('[data-slot="cart-empty"]:visible');

/** Adds the product at `path` from its buy box, once stock is read, and waits for Magento's answer. */
async function addFromProductPage(page: Page, path: string) {
  await page.goto(path);
  const button = addButton(page);
  await expect(button).toBeEnabled();
  await button.click();
  await expect(drawer(page)).toBeVisible();
  await expect(drawer(page).locator('[data-slot="cart-announcement"]')).toBeVisible();
  await expect(drawer(page).locator('[data-slot="cart-announcement"]')).not.toHaveAttribute(
    "role",
    "alert",
  );
}

async function cartCookie(page: Page) {
  return (await page.context().cookies()).find((cookie) => cookie.name === "sf_cart");
}

test("a guest cart of two is merged into the account's cart of one, once, also from two tabs at once (spec 05 check 3)", async ({
  page,
  context,
}) => {
  // The account's own cart: one E2E Simple, kept in Magento after sign-out.
  const email = uniqueEmail("merge");
  await register(page, email);
  await addFromProductPage(page, "/e2e-simple");
  await page.goto("/account");
  await signOut(page);
  expect(await cartCookie(page)).toBeUndefined();

  // As a guest: two other products.
  await addFromProductPage(page, "/e2e-page-01");
  await addFromProductPage(page, "/e2e-page-02");
  await expect(cartCount(page)).toHaveText("2");
  expect(await readCartCookieOf(context)).toMatchObject({ owner: "guest" });

  // Two tabs on sign-in with the same guest cart cookie, submitted at the same moment: one merges
  // under the customer's lock, the other skips it or finds the guest cart already merged.
  const second = await context.newPage();
  await page.goto("/sign-in?next=%2Fcart");
  await second.goto("/sign-in?next=%2Fcart");
  for (const tab of [page, second]) {
    const card = signInCard(tab);
    await card.getByLabel(en.account.email, { exact: true }).fill(email);
    await card.getByLabel(en.account.password, { exact: true }).fill(PASSWORD);
  }
  await Promise.all(
    [page, second].map((tab) =>
      signInCard(tab).getByRole("button", { name: en.account.signIn }).click(),
    ),
  );
  await Promise.all([page, second].map((tab) => expect(tab).toHaveURL(/\/cart$/)));
  await second.close();

  // Three items on three lines, none twice; the cookie names the customer's cart.
  await page.reload();
  await expect(lines(page)).toHaveCount(3);
  await expect(cartCount(page)).toHaveText("3");
  for (const name of ["E2E Simple", "E2E Paging 01", "E2E Paging 02"]) {
    await expect(lines(page).filter({ hasText: name })).toHaveCount(1);
  }
  for (const line of await lines(page).all()) {
    await expect(line.locator('[data-slot="quantity-value"]')).toHaveValue("1");
  }
  expect(await readCartCookieOf(context)).toMatchObject({ owner: "customer" });

  // A later sign-in (no guest cart any more) adds nothing.
  await page.goto("/account");
  await signOut(page);
  await page.goto("/sign-in?next=%2Fcart");
  await expectHardNavigation(page, () => signIn(page, email, PASSWORD), /\/cart$/);
  await expect(lines(page)).toHaveCount(3);
  await expect(cartCount(page)).toHaveText("3");
});

test("a session Magento no longer takes: the next cart action signs out cleanly, to sign-in (spec 05 check 5)", async ({
  page,
}) => {
  const email = uniqueEmail("expire");
  await register(page, email);
  await addFromProductPage(page, "/e2e-simple");
  await page.goto("/cart");
  const line = lines(page).first();
  await expect(line.locator('[data-slot="quantity-value"]')).toHaveValue("1");

  await fixtures.expireCustomerTokens(email);

  await expectHardNavigation(
    page,
    () => line.getByRole("button", { name: en.cart.increase }).click(),
    /\/sign-in\?expired=1&next=%2Fcart$/,
  );
  await expect(signInCard(page).getByRole("alert")).toHaveText(en.account.sessionExpired);
  expect(await sessionCookie(page)).toBeUndefined();
  expect(await cartCookie(page)).toBeUndefined();
  await expect(cartCount(page)).toHaveText("0");

  // Signing in again goes back to the cart, which Magento kept as it was.
  await expectHardNavigation(page, () => signIn(page, email, PASSWORD), /\/cart$/);
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first().locator('[data-slot="quantity-value"]')).toHaveValue("1");
});

test("a page load after the token stopped working shows the signed-out state and ends the session", async ({
  page,
}) => {
  const email = uniqueEmail("expire-load");
  await register(page, email);
  await addFromProductPage(page, "/e2e-simple");
  await fixtures.expireCustomerTokens(email);

  const response = await page.goto("/cart");
  expect(response?.status()).toBe(200);
  await expect(emptyCart(page)).toBeVisible();
  await expect(cartCount(page)).toHaveText("0");
  await expect.poll(() => sessionCookie(page)).toBeUndefined();
  await expect.poll(() => cartCookie(page)).toBeUndefined();
});

test("a guest cart deleted in Magento: the next page load shows an empty cart and the cookie is gone (spec 05 check 6)", async ({
  page,
  context,
}) => {
  await addFromProductPage(page, "/e2e-simple");
  const cookie = await readCartCookieOf(context);
  expect(cookie).toMatchObject({ owner: "guest" });
  expect(await fixtures.deleteCart(cookie!.cartId)).toBe(true);

  await page.goto("/cart");
  await expect(emptyCart(page)).toBeVisible();
  await expect(page.getByRole("heading", { level: 2, name: en.cart.empty })).toBeVisible();
  await expect(cartCount(page)).toHaveText("0");
  await expect.poll(() => cartCookie(page)).toBeUndefined();

  // The next add makes a new cart.
  await addFromProductPage(page, "/e2e-simple");
  await expect(cartCount(page)).toHaveText("1");
  const next = await readCartCookieOf(context);
  expect(next?.cartId).not.toBe(cookie!.cartId);
});

test("a customer's cart deleted in Magento: an empty cart, the cookie gone, still signed in (spec 05 check 6)", async ({
  page,
  context,
}) => {
  await register(page, uniqueEmail("delete-cart"));
  await addFromProductPage(page, "/e2e-simple");
  const cookie = await readCartCookieOf(context);
  expect(cookie).toMatchObject({ owner: "customer" });
  expect(await fixtures.deleteCart(cookie!.cartId)).toBe(true);

  await page.goto("/cart");
  await expect(emptyCart(page)).toBeVisible();
  await expect(cartCount(page)).toHaveText("0");
  await expect.poll(() => cartCookie(page)).toBeUndefined();
  expect(await sessionCookie(page)).toBeDefined();

  await addFromProductPage(page, "/e2e-simple");
  await expect(cartCount(page)).toHaveText("1");
  expect(await readCartCookieOf(context)).toMatchObject({ owner: "customer" });
});
