import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";

import { expect, test } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";

import { en } from "@/messages/en";

import { readCartCookieOf, setCartCookie } from "../support/cart";
import { failOnCspViolations } from "../support/csp";
import {
  injectData,
  removeOwnedInjections,
  replaceAnswer,
  requestCount,
} from "../support/fixture-origin";
import { boardOrder } from "../support/guest-order";
import { hydrated } from "../support/hydration";
import { setPaymentCookie } from "../support/session";
import { customerWishlist, WISHLIST_PAGE } from "../support/wishlist";
import {
  CLIENT_SECRET,
  lostPaymentIs,
  paymentIs,
  standInForStripe,
  STRIPE_SCRIPT,
} from "../support/stripe";

failOnCspViolations(test);

// Paying with a card in the browser (P6-7, #69; spec 06 section 5.4, D-223), Magento's answers
// injected and Stripe.js replaced by a stand-in: when Stripe's script loads, the bank's check on a
// placed order, another card after a failed one, a decline, a form that cannot load, and that no
// way through it places a second order or lets the client secret into a page or an address.

const FREE = {
  carrier_code: "freeshipping",
  method_code: "freeshipping",
  carrier_title: "Free shipping",
  method_title: "Orders over $100",
  available: true,
  amount: { value: 0, currency: "USD" },
};
const ADDRESS = {
  firstname: "Anna",
  lastname: "Berg",
  company: null,
  street: ["24 Harbour Street"],
  city: "Portland",
  region: { code: "OR", label: "Oregon", region_id: 49 },
  postcode: "97204",
  country: { code: "US", label: "United States" },
  telephone: "+1 503 555 0142",
  customer_address_uid: null,
};
const CARD = { code: "stripe_payments", title: "Card" };
const BANK = { code: "banktransfer", title: "Bank transfer" };
const TOTAL = 219.6;

const answer = (operation: string, variables: Record<string, unknown>, data: unknown) =>
  replaceAnswer(operation, variables, { data }, 50);

const quote = (total: number) => ({
  cart: {
    total_quantity: 1,
    applied_coupons: null,
    email: "anna.berg@example.com",
    is_virtual: false,
    shipping_addresses: [
      { ...ADDRESS, available_shipping_methods: [FREE], selected_shipping_method: FREE },
    ],
    billing_address: ADDRESS,
    available_payment_methods: [BANK, CARD],
    selected_payment_method: { code: "" },
    itemsV2: {
      items: [
        {
          __typename: "SimpleCartItem",
          uid: "MQ==",
          quantity: 1,
          errors: null,
          product: {
            sku: "E2E-SIMPLE",
            name: "E2E Simple",
            url_key: "e2e-simple",
            small_image: null,
          },
          prices: {
            price_including_tax: { value: total },
            row_total_including_tax: { value: total },
          },
          customizable_options: [],
        },
      ],
    },
    prices: {
      subtotal_including_tax: { value: total },
      discounts: null,
      grand_total: { value: total },
    },
  },
});

const CARD_SET = (cartId: string) => ({
  cartId,
  method: { code: "stripe_payments", stripe_payments: { payment_method: "pm_e2eStandin" } },
});
const methodSet = (total: number) => ({
  setPaymentMethodOnCart: {
    cart: {
      selected_payment_method: { code: "stripe_payments" },
      prices: { grand_total: { value: total } },
    },
  },
});

/** A cart of this run's own, ready to pay, and what Magento answers when its order is placed. */
async function readyToPay(context: BrowserContext, number: string) {
  const cartId = `e2e-checkout-card-${crypto.randomUUID()}`;
  const token = `card-token-${cartId}`;
  await answer("CheckoutCart", { cartId }, quote(TOTAL));
  await answer("SetCheckoutPaymentMethod", CARD_SET(cartId), methodSet(TOTAL));
  await answer(
    "OrderByCartId",
    { cartId },
    { orderByCartId: { status: "NOT_PLACED", order: null } },
  );
  await answer(
    "PlaceCheckoutOrder",
    { cartId },
    { placeOrder: { errors: [], orderV2: { number, token } } },
  );
  await answer(
    "GuestOrderByToken",
    { token },
    {
      guestOrderByToken: {
        ...boardOrder({ name: "Card", type: "stripe_payments" }),
        number,
        status: "Pending Payment",
      },
    },
  );
  await lostPaymentIs(cartId, "NO_PAYMENT");
  await setCartCookie(context, cartId);
  return cartId;
}

const step = (page: Page) => page.locator('[data-slot="checkout-step"][data-step="payment"]');
const placeButton = (page: Page) => step(page).locator('[data-slot="checkout-place-order"]');
const cardRadio = (page: Page) => step(page).getByRole("radio", { name: /Card/ });
// The live card: its placeholder can stand beside it while the page streams.
const finishCard = (page: Page) =>
  page.locator('section[data-slot="finish-payment-card"]:not([aria-busy])');
const finishButton = (page: Page) => page.locator('[data-slot="finish-payment"]');
const note = (page: Page) => page.locator('[data-slot="checkout-placement-note"]');
const orders = (cartId: string) => requestCount("PlaceCheckoutOrder", { cartId });

async function tickTerms(page: Page) {
  const agreements = step(page).locator('[data-slot="checkout-agreements"]').getByRole("checkbox");
  for (const agreement of await agreements.all()) await agreement.check({ force: true });
}

/** The checkout with a card chosen, the terms ticked and Stripe's form drawn. */
async function chooseCard(page: Page) {
  await page.goto("/checkout");
  await hydrated(placeButton(page));
  await cardRadio(page).check({ force: true });
  await tickTerms(page);
  await expect(placeButton(page)).toBeEnabled();
}

for (const [index, width] of [390, 430, 700, 1440].entries()) {
  test(`nothing under the card's form moves when it is ready (${width} px, #740)`, async ({
    page,
    context,
  }) => {
    await readyToPay(context, `00000084${index}`);
    await page.setViewportSize({ width, height: 900 });
    await page.addInitScript(() => Object.assign(window, { __stripeHeights: true }));
    await standInForStripe(context, () => undefined);
    await page.goto("/checkout");
    await hydrated(placeButton(page));
    // Every place the button had from the first frame that held the form's place.
    await page.evaluate(() => {
      const places: number[] = [];
      Object.assign(window, { __places: places });
      const look = () => {
        const button = document.querySelector('[data-slot="checkout-place-order"]');
        if (
          button &&
          document.querySelector('[data-slot="card-form"], [data-slot="card-form-loading"]')
        ) {
          places.push(button.getBoundingClientRect().top + scrollY);
        }
        requestAnimationFrame(look);
      };
      look();
    });
    await cardRadio(page).check({ force: true });
    const form = step(page).locator('[data-slot="card-form"]');
    await expect(form).toBeVisible();
    await expect(form).not.toHaveAttribute("aria-busy");
    // Past the time in which Stripe's form still changes its height.
    await page.waitForTimeout(600);
    const places = await page.evaluate(
      () => (window as unknown as { __places: number[] }).__places,
    );
    expect(places.length).toBeGreaterThan(20);
    expect(Math.max(...places) - Math.min(...places)).toBeLessThanOrEqual(1);
  });
}

test("a form that fails right after it was ready is shown as failed, and cannot pay (#747)", async ({
  page,
  context,
}) => {
  await readyToPay(context, "000000846");
  await page.addInitScript(() => Object.assign(window, { __stripeFailsLate: true }));
  await standInForStripe(context, () => undefined);
  await page.goto("/checkout");
  await hydrated(placeButton(page));
  await cardRadio(page).check({ force: true });
  const failure = step(page).locator('[data-slot="card-form-failed"]');
  await expect(failure).toContainText(en.checkout.cardFormFailed);
  // Past the time in which the form's height would have settled.
  await page.waitForTimeout(500);
  await expect(failure).toBeVisible();
  await expect(step(page).locator('[data-slot="card-form"]')).toHaveCount(0);
  await expect(placeButton(page)).toBeDisabled();
});

test("Stripe's script loads only once a card is chosen, on a document whose policy admits it", async ({
  page,
  context,
}) => {
  await readyToPay(context, "000000801");
  const calls = await standInForStripe(context, () => undefined);
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("stripe.com")) asked.push(request.url());
  });
  const response = await page.goto("/checkout");
  const policy = response?.headers()["content-security-policy"] ?? "";
  expect(policy).toContain("script-src 'self' 'unsafe-inline' https://js.stripe.com;");
  await hydrated(placeButton(page));
  await expect(step(page).getByRole("radio", { name: /Bank transfer/ })).toBeChecked();
  expect(asked).toEqual([]);
  await cardRadio(page).check({ force: true });
  await expect(step(page).getByText("Stand-in card fields")).toBeVisible();
  await expect(placeButton(page)).toBeEnabled();
  expect(asked).toEqual([STRIPE_SCRIPT]);
  // Magento's total in cents, for a card alone.
  expect(calls.find((call) => call.name === "elements")?.input).toEqual({
    mode: "payment",
    amount: 21_960,
    currency: "usd",
    types: ["card"],
  });
  expect(await requestCount("StripeSettings", {})).toBeLessThanOrEqual(1);
});

test("the bank's check opens on the placed order at once, and its confirmation says the payment is being confirmed", async ({
  page,
  context,
}) => {
  const number = "000000802";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "UNPAID");
  let approve = () => {};
  const approved = new Promise<void>((resolve) => {
    approve = resolve;
  });
  const calls = await standInForStripe(context, async (call) => {
    if (call.name === "retrievePaymentIntent") return { status: "requires_action" };
    if (call.name !== "handleNextAction") return undefined;
    await approved;
    await paymentIs(cartId, number, "RECEIVED");
    return { status: "succeeded" };
  });
  const seen: string[] = [];
  page.on("request", (request) => seen.push(request.url()));
  await chooseCard(page);
  await placeButton(page).dblclick();
  await page.waitForURL((url) => url.search === `?payment=${number}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.checkout.finishTitle);
  await expect(finishCard(page)).toContainText(number);
  await expect(finishCard(page)).toContainText("$219.60");
  await expect(note(page)).toHaveAttribute("data-state", "bank");
  await expect(finishButton(page)).toBeDisabled();
  await expect(finishButton(page)).toHaveText(en.checkout.bankWaiting);
  // The secret goes to Stripe.js alone.
  expect(await page.content()).not.toContain(CLIENT_SECRET);
  approve();
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
  await expect(page.locator('main[data-template="confirmation"]')).toContainText(
    en.checkout.confirmationPaymentReceived,
  );
  expect(await page.content()).not.toContain(CLIENT_SECRET);
  expect(seen.join("\n")).not.toContain("secret");
  expect(calls.filter((call) => call.name === "handleNextAction")).toHaveLength(1);
  expect(calls.filter((call) => call.name === "confirmCardPayment")).toEqual([]);
  expect(await orders(cartId)).toBe(1);
});

test("after a failed check the same order takes another card; nothing is ordered again", async ({
  page,
  context,
}) => {
  const number = "000000803";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "UNPAID");
  let failed = false;
  const calls = await standInForStripe(context, async (call) => {
    if (call.name === "retrievePaymentIntent") {
      return { status: failed ? "requires_payment_method" : "requires_action" };
    }
    if (call.name === "handleNextAction") {
      failed = true;
      return {
        error: "We are unable to authenticate your payment method.",
        status: "requires_payment_method",
      };
    }
    if (call.name === "confirmCardPayment") {
      await paymentIs(cartId, number, "PAID");
      return { status: "succeeded" };
    }
    return undefined;
  });
  await chooseCard(page);
  await placeButton(page).click();
  await page.waitForURL((url) => url.search === `?payment=${number}`);
  await expect(note(page)).toHaveAttribute("data-state", "refused");
  await expect(note(page)).toContainText(en.checkout.finishRefusedHelp);
  await expect(finishCard(page).getByText("Stand-in card fields")).toBeVisible();
  await expect(finishButton(page)).toBeEnabled();
  await finishButton(page).click();
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
  const paid = calls.filter((call) => call.name === "confirmCardPayment");
  expect(paid).toHaveLength(1);
  // The card's ID, and where a bank that takes over the whole page returns to: the order's own page.
  expect(paid[0]?.input).toMatchObject({ payment_method: "pm_e2eStandin" });
  expect(new URL(String(paid[0]?.input.return_url)).search).toBe(`?payment=${number}`);
  expect(await orders(cartId)).toBe(1);
});

// Magento gives a guest's order to the account with the same e-mail address and then refuses it to a
// visitor who is not signed in (tests/e2e/magento/placement.spec.ts). The payment is read by the cart,
// which stays the guest's.
test.describe("a guest whose address has an account", () => {
  const confirmation = (page: Page) => page.locator('main[data-template="confirmation"]');
  /** Magento refuses the order's token from now on, whatever answered it before. */
  const refuseTheOrder = (cartId: string) =>
    replaceAnswer(
      "GuestOrderByToken",
      { token: `card-token-${cartId}` },
      {
        errors: [
          {
            message: "Please login to view the order.",
            extensions: { category: "graphql-authorization" },
          },
        ],
      },
      50,
    );

  test("the bank's check ends on the number, the payment said to be on its way", async ({
    page,
    context,
  }) => {
    const number = "000000831";
    const cartId = await readyToPay(context, number);
    await refuseTheOrder(cartId);
    await paymentIs(cartId, number, "UNPAID");
    const calls = await standInForStripe(context, async (call) => {
      if (call.name === "retrievePaymentIntent") return { status: "requires_action" };
      if (call.name !== "handleNextAction") return undefined;
      await paymentIs(cartId, number, "RECEIVED");
      return { status: "succeeded" };
    });
    await chooseCard(page);
    await placeButton(page).click();
    await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
    await expect(confirmation(page)).toContainText(number);
    await expect(confirmation(page)).toContainText(en.checkout.confirmationPaymentReceived);
    await expect(confirmation(page)).toContainText(en.checkout.confirmationMailed);
    await expect(page.locator('[data-slot="confirmation-line"]')).toHaveCount(0);
    expect(calls.filter((call) => call.name === "handleNextAction")).toHaveLength(1);
    expect(await orders(cartId)).toBe(1);
  });

  test("an unpaid order is never said to be done, and another card finishes it", async ({
    page,
    context,
  }) => {
    const number = "000000832";
    const cartId = await readyToPay(context, number);
    await refuseTheOrder(cartId);
    await paymentIs(cartId, number, "UNPAID");
    let failed = false;
    const calls = await standInForStripe(context, async (call) => {
      if (call.name === "retrievePaymentIntent") {
        return { status: failed ? "requires_payment_method" : "requires_action" };
      }
      if (call.name === "handleNextAction") {
        failed = true;
        return { error: "Not confirmed.", status: "requires_payment_method" };
      }
      if (call.name !== "confirmCardPayment") return undefined;
      await paymentIs(cartId, number, "PAID");
      return { status: "succeeded" };
    });
    await chooseCard(page);
    await placeButton(page).click();
    await page.waitForURL((url) => url.search === `?payment=${number}`);
    await expect(note(page)).toHaveAttribute("data-state", "refused");
    // The confirmation's address while nothing is paid: the way to pay, not a thank you.
    await page.goto(`/checkout/confirmation/${number}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(
      en.checkout.confirmationUnpaidTitle,
    );
    await expect(confirmation(page)).not.toContainText(en.checkout.confirmationTitle);
    await expect(confirmation(page)).not.toContainText(en.checkout.confirmationPlaced);
    await page.getByRole("link", { name: en.checkout.finishPayment }).click();
    await page.waitForURL((url) => url.search === `?payment=${number}`);
    await hydrated(finishButton(page));
    await finishButton(page).click();
    await expect(finishCard(page).getByText("Stand-in card fields")).toBeVisible();
    await expect(finishButton(page)).toBeEnabled();
    await finishButton(page).click();
    await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
    await expect(page.getByRole("heading", { level: 1 })).toHaveText(en.checkout.confirmationTitle);
    await expect(confirmation(page)).toContainText(en.checkout.confirmationMailed);
    expect(calls.filter((call) => call.name === "confirmCardPayment")).toHaveLength(1);
    expect(await orders(cartId)).toBe(1);
  });
});

test("a reload waits for the shopper, a payment that arrived meanwhile is not asked for again", async ({
  page,
  context,
}) => {
  const number = "000000804";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "UNPAID");
  const calls = await standInForStripe(context, (call) =>
    call.name === "retrievePaymentIntent"
      ? { status: "requires_action" }
      : call.name === "handleNextAction"
        ? { error: "closed", status: "requires_payment_method" }
        : undefined,
  );
  await chooseCard(page);
  await placeButton(page).click();
  await page.waitForURL((url) => url.search === `?payment=${number}`);
  await expect(note(page)).toHaveAttribute("data-state", "refused");
  const before = calls.length;
  const response = await page.reload();
  expect(await response?.text()).not.toContain(CLIENT_SECRET);
  expect(response?.headers()["cache-control"]).toContain("no-store");
  await hydrated(finishButton(page));
  await expect(note(page)).toHaveAttribute("data-state", "unfinished");
  await expect(note(page)).toContainText(en.checkout.finishNotCharged);
  expect(calls).toHaveLength(before);
  // The money arrived (another tab, the bank's own app): the press asks Magento, not Stripe.
  await paymentIs(cartId, number, "PAID");
  await finishButton(page).click();
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
  expect(calls).toHaveLength(before);
  // Back to the checkout: the cart is ordered, so there is nothing to place.
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/cart$/);
  expect(await orders(cartId)).toBe(1);
});

test("while nobody can say where the payment stands nobody is asked to pay: the page asks again", async ({
  page,
  context,
}) => {
  const number = "000000805";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "UNKNOWN");
  const calls = await standInForStripe(context, (call) =>
    call.name === "handleNextAction"
      ? { error: "closed", status: "requires_payment_method" }
      : { status: "requires_action" },
  );
  await chooseCard(page);
  await placeButton(page).click();
  await page.waitForURL((url) => url.search === `?payment=${number}`);
  await expect(note(page)).toContainText(en.checkout.finishChecking);
  await expect(note(page)).toContainText(en.checkout.finishCheckingHelp);
  await expect(finishButton(page)).toHaveCount(0);
  // It asks by itself a few times, then the shopper can.
  const again = finishCard(page).getByRole("button", { name: en.checkout.checkAgain });
  await expect(again).toBeVisible({ timeout: 20_000 });
  await again.click();
  await expect(again).toBeEnabled();
  await expect(note(page)).toHaveAttribute("data-state", "checking");
  expect(calls.some((call) => /Action|confirm/.test(call.name))).toBe(false);
  // Only a payment known to be open can be finished, and only by the shopper's press.
  await paymentIs(cartId, number, "UNPAID");
  await again.click();
  await expect(note(page)).toHaveAttribute("data-state", "unfinished");
  await expect(finishButton(page)).toBeEnabled();
  expect(calls.some((call) => /Action|confirm/.test(call.name))).toBe(false);
  expect(await orders(cartId)).toBe(1);
});

/** The cart Magento answered to the recorded add to this cart. */
function addedCart(cartId: string): unknown {
  const folder = path.resolve("tests/fixtures/origin/AddToCart");
  for (const file of readdirSync(folder)) {
    const { variables, response } = JSON.parse(readFileSync(path.join(folder, file), "utf8"));
    if (variables.cartId === cartId) return response.data.addProductsToCart.cart;
  }
  throw new Error("no recorded add to this cart");
}

/** The order is placed, but its answer never reaches the shop; the cart is closed in Magento. */
async function loseTheAnswer(page: Page, cartId: string, number: string, token: string) {
  await loseTheOutcome(page, cartId);
  await orderIsFound(cartId, number, token);
}

/** From now on Magento says that the cart's order is placed. */
const orderIsFound = (cartId: string, number: string, token: string) =>
  answer(
    "OrderByCartId",
    { cartId },
    { orderByCartId: { status: "PLACED", order: { number, token } } },
  );

/** As `loseTheAnswer`, with Magento not saying yet whether there is an order. */
async function loseTheOutcome(page: Page, cartId: string) {
  await answer("PlaceCheckoutOrder", { cartId }, { placeOrder: null });
  await placeButton(page).click();
  await expect(note(page)).toHaveAttribute("data-state", "unknown");
  for (const operation of ["Cart", "CartQuantity", "CheckoutCart"]) {
    await replaceAnswer(
      operation,
      { cartId },
      {
        errors: [{ message: "No such cart.", extensions: { category: "graphql-no-such-entity" } }],
      },
      50,
    );
  }
}

test("a lost answer, then a shop page, then the checkout: the same card order, to be paid once", async ({
  page,
  context,
}) => {
  const number = "000000815";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "UNPAID");
  const calls = await standInForStripe(context, async (call) => {
    if (call.name === "retrievePaymentIntent") return { status: "requires_action" };
    if (call.name !== "handleNextAction") return undefined;
    await paymentIs(cartId, number, "PAID");
    return { status: "succeeded" };
  });
  await chooseCard(page);
  await loseTheAnswer(page, cartId, number, `card-token-${cartId}`);
  // The home page's badge finds the cart gone; its repair must not drop the way to the order.
  const repaired = page.waitForResponse(
    (response) =>
      response.request().method() === "POST" && new URL(response.url()).pathname === "/",
  );
  await page.goto("/");
  await repaired;
  await expect.poll(() => requestCount("OrderByCartId", { cartId })).toBeGreaterThan(0);
  await page.goto("/checkout");
  // The bank's check of the one order, opened by the checkout itself.
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`), { timeout: 30_000 });
  expect(calls.filter((call) => call.name === "handleNextAction")).toHaveLength(1);
  expect(await orders(cartId)).toBe(1);
});

test("a guest who signs in while the order is being confirmed is told of it once, and pays it (#708)", async ({
  page,
  context,
}) => {
  const number = "000000832";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "UNPAID");
  await standInForStripe(context, async (call) => {
    if (call.name !== "handleNextAction") return { status: "requires_action" };
    await paymentIs(cartId, number, "PAID");
    return { status: "succeeded" };
  });
  await chooseCard(page);
  await loseTheOutcome(page, cartId);

  // Signs in before Magento has said. The answers are this customer's alone.
  const [email, password] = [`e2e-${crypto.randomUUID()}@example.com`, "E2e-Pass-1234"];
  const claims = { uid: 4208, exp: Math.floor(Date.now() / 1000) + 3600, jti: cartId };
  const token = `e2e.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.e2e`;
  const own = `e2e-own-cart-${crypto.randomUUID()}`;
  const names = { firstname: "Anna", lastname: "Berg", email: "anna.berg@example.com" };
  const contents = addedCart("e2e-board-drawer");
  const items = [{ sku: "E2E-SIMPLE", quantity: 1 }];
  await injectData(
    "GenerateCustomerToken",
    { email, password },
    { generateCustomerToken: { token } },
    5,
  );
  for (const [operation, variables, data] of [
    ["CustomerCartId", {}, { customerCart: { id: own } }],
    ["Cart", { cartId: own }, { cart: contents }],
    ["CartQuantity", { cartId: own }, { cart: { total_quantity: 1 } }],
    [
      "AddToCart",
      { cartId: own, items },
      { addProductsToCart: { user_errors: [], cart: contents } },
    ],
    ["CustomerProfile", {}, { customer: names }],
    ["CustomerWishlistEntries", WISHLIST_PAGE, customerWishlist([])],
  ] as const) {
    await injectData(operation, variables, data, 50, undefined, token);
  }
  await page.goto("/sign-in?next=%2Fe2e-simple");
  const card = page.locator('[data-slot="sign-in"]');
  const submit = card.getByRole("button", { name: en.account.signIn });
  await hydrated(submit);
  await card.getByLabel(en.account.email, { exact: true }).fill(email);
  await card.getByLabel(en.account.password, { exact: true }).fill(password);
  await submit.click();
  await page.waitForURL(/\/e2e-simple$/);
  const add = page.locator('[data-slot="add-to-cart"]:visible');
  const line = page.locator('[data-slot="cart-drawer"] [data-slot="cart-earlier-order"]');
  // The order is still open: the way to it stays, and the add is asked for again.
  expect((await readCartCookieOf(context))?.cartId).toBe(cartId);
  await hydrated(add);
  await expect(add).toBeEnabled();
  await add.click();
  await expect(page.locator('[data-slot="cart-drawer"]')).toContainText(en.cart.unavailable);
  await expect(line).toHaveCount(0);

  await orderIsFound(cartId, number, `card-token-${cartId}`);
  await page.goto("/e2e-simple");
  await expect.poll(async () => (await readCartCookieOf(context))?.cartId).toBe(own);
  await hydrated(add);
  await expect(add).toBeEnabled();
  await add.click();
  // The cart is the account's own, so it is not called new.
  await expect(line).toHaveText(
    `${en.cart.earlierUnpaidOwnCart.replace("{number}", number)} ${en.cart.earlierFinish}`,
  );
  await line.getByRole("link", { name: en.cart.earlierFinish }).click();
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`), { timeout: 30_000 });
  expect(await orders(cartId)).toBe(1);

  await page.goto("/e2e-simple");
  await hydrated(add);
  await expect(add).toBeEnabled();
  await add.click();
  await expect(
    page.locator('[data-slot="cart-drawer"] [data-slot="cart-line"]').first(),
  ).toBeVisible();
  await expect(page.locator('[data-slot="cart-drawer"]')).toHaveAttribute("data-open", "");
  await expect(line).toHaveCount(0);
});

test("when Stripe's script does not load the bank is not blamed, and the press tries again", async ({
  page,
  context,
}) => {
  const number = "000000813";
  const cartId = `e2e-checkout-card-${crypto.randomUUID()}`;
  await setPaymentCookie(context, { number, cartId });
  await paymentIs(cartId, number, "UNPAID");
  await context.route(STRIPE_SCRIPT, (route) => route.abort());
  await page.goto(`/checkout?payment=${number}&payment_intent_client_secret=${CLIENT_SECRET}`);
  await expect(page).toHaveURL((url) => url.search === `?payment=${number}`);
  await hydrated(finishButton(page));
  await finishButton(page).click();
  await expect(finishCard(page).locator('[data-slot="finish-payment-problem"]')).toHaveText(
    en.checkout.cardFormFailedOnly,
  );
  await expect(finishButton(page)).toBeEnabled();
  await expect(note(page)).toHaveAttribute("data-state", "unfinished");
  await context.unroute(STRIPE_SCRIPT);
  await standInForStripe(context, async (call) => {
    if (call.name !== "handleNextAction") return { status: "requires_action" };
    await paymentIs(cartId, number, "PAID");
    return { status: "succeeded" };
  });
  await finishButton(page).click();
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
});

test("a lost answer of a bank transfer, then a shop page: the checkout leads to that order", async ({
  page,
  context,
}) => {
  const number = "000000816";
  const cartId = await readyToPay(context, number);
  await answer(
    "SetCheckoutPaymentMethod",
    { cartId, method: { code: "banktransfer" } },
    { setPaymentMethodOnCart: { cart: { selected_payment_method: { code: "banktransfer" } } } },
  );
  await page.goto("/checkout");
  await hydrated(placeButton(page));
  await tickTerms(page);
  await loseTheAnswer(page, cartId, number, `card-token-${cartId}`);
  await page.goto("/");
  await expect.poll(() => requestCount("OrderByCartId", { cartId })).toBeGreaterThan(0);
  await page.goto("/checkout");
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`), { timeout: 30_000 });
  expect(await orders(cartId)).toBe(1);
});

test("a lost answer, then something added: the drawer tells of the order, and leads to pay it once", async ({
  page,
  context,
}) => {
  const number = "000000819";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "UNPAID");
  await standInForStripe(context, async (call) => {
    if (call.name !== "handleNextAction") return { status: "requires_action" };
    await paymentIs(cartId, number, "PAID");
    return { status: "succeeded" };
  });
  await chooseCard(page);
  await loseTheAnswer(page, cartId, number, `card-token-${cartId}`);
  await replaceAnswer(
    "AddToCart",
    { cartId, items: [{ sku: "E2E-SIMPLE", quantity: 1 }] },
    {
      errors: [{ message: "No such cart.", extensions: { category: "graphql-no-such-entity" } }],
    },
    50,
  );
  await page.goto("/e2e-simple");
  const add = page.locator('[data-slot="add-to-cart"]:visible');
  await hydrated(add);
  await expect(add).toBeEnabled();
  await add.click();
  const line = page.locator('[data-slot="cart-drawer"] [data-slot="cart-earlier-order"]');
  await expect(line).toHaveText(
    `${en.cart.earlierUnpaid.replace("{number}", number)} ${en.cart.earlierFinish}`,
  );
  await expect(page.locator('[data-slot="cart-drawer"] [data-slot="cart-line"]')).toHaveCount(1);
  // The new cart is the recorded one; the pages after read it as the add answered it.
  const fresh = (await readCartCookieOf(context))!.cartId;
  await replaceAnswer("Cart", { cartId: fresh }, { data: { cart: addedCart(fresh) } }, 50);
  const document = page.waitForResponse(
    (response) =>
      response.request().resourceType() === "document" &&
      new URL(response.url()).search === `?payment=${number}`,
  );
  await line.getByRole("link", { name: en.cart.earlierFinish }).click();
  await document;
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`), { timeout: 30_000 });
  expect(await orders(cartId)).toBe(1);
  // Told once: the next add says nothing of it.
  await page.goto("/e2e-simple");
  await hydrated(add);
  await expect(add).toBeEnabled();
  await add.click();
  await expect(page.locator('[data-slot="cart-drawer"] [data-slot="cart-line"]')).toHaveCount(1);
  await expect(line).toHaveCount(0);
});

test("a declined card makes no order and another card can be tried", async ({ page, context }) => {
  const number = "000000806";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "PAID");
  await standInForStripe(context, () => undefined);
  await answer(
    "PlaceCheckoutOrder",
    { cartId },
    {
      placeOrder: {
        errors: [{ code: "UNDEFINED", message: "Your card was declined." }],
        orderV2: null,
      },
    },
  );
  await chooseCard(page);
  await placeButton(page).click();
  await expect(step(page).locator('[data-slot="checkout-card-note"]')).toHaveText(
    en.checkout.cardDeclined,
  );
  await answer(
    "PlaceCheckoutOrder",
    { cartId },
    { placeOrder: { errors: [], orderV2: { number, token: `card-token-${cartId}` } } },
  );
  await expect(placeButton(page)).toBeEnabled();
  await placeButton(page).click();
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
  await expect(page.locator('main[data-template="confirmation"]')).not.toContainText(
    en.checkout.confirmationPaymentReceived,
  );
});

test("a card charged without an order: the page says so and never asks to pay again (D-225)", async ({
  page,
  context,
}) => {
  const cartId = await readyToPay(context, "000000816");
  await standInForStripe(context, () => undefined);
  const refused = { errors: [{ code: "UNDEFINED", message: "Unable to place." }], orderV2: null };
  await answer("PlaceCheckoutOrder", { cartId }, { placeOrder: refused });
  // Asked before the order is sent, then after Magento refused it.
  const lost = (status: string) => ({ orderPaymentByCartId: { status, shop_told: null } });
  await replaceAnswer("LostPayment", { cartId }, { data: lost("NO_PAYMENT") }, 1);
  await injectData("LostPayment", { cartId }, lost("UNKNOWN"), 50);
  await chooseCard(page);
  await placeButton(page).click();
  await expect(note(page)).toContainText(en.checkout.chargedChecking);
  await expect(placeButton(page)).toBeDisabled();
  await lostPaymentIs(cartId, "TAKEN_WITHOUT_ORDER", false);
  await expect(note(page)).toContainText(en.checkout.charged);
  await expect(note(page)).toContainText(en.checkout.chargedTelling);
  await expect(placeButton(page)).toHaveCount(0);
  await expect(cardRadio(page)).toBeDisabled();
  // A reload shows neither the steps nor a button to pay, and hears that the shop was told.
  await lostPaymentIs(cartId, "TAKEN_WITHOUT_ORDER", true);
  await page.reload();
  await expect(note(page)).toContainText(en.checkout.chargedTold);
  await expect(page.locator('[data-slot="checkout-place-order"]')).toHaveCount(0);
  expect(await orders(cartId)).toBe(1);
  await expect(page.getByRole("link", { name: en.checkout.backToShop })).toHaveAttribute(
    "href",
    "/",
  );
});

test("a card Stripe's script throws on places no order and says so", async ({ page, context }) => {
  const cartId = await readyToPay(context, "000000817");
  await standInForStripe(context, (call) =>
    call.name === "createPaymentMethod" ? { throws: "IntegrationError" } : undefined,
  );
  await chooseCard(page);
  await placeButton(page).click();
  await expect(note(page)).toContainText(en.checkout.placeFailed);
  await expect(note(page)).toContainText(en.checkout.placeUnavailable);
  await expect(placeButton(page)).toBeEnabled();
  expect(await orders(cartId)).toBe(0);
});

test("a check left unfinished, or a card whose answer was lost, blames neither bank nor form", async ({
  page,
  context,
}) => {
  const number = "000000818";
  const cartId = `e2e-checkout-card-${crypto.randomUUID()}`;
  await setPaymentCookie(context, { number, cartId });
  await paymentIs(cartId, number, "UNPAID");
  let status = "requires_action";
  await standInForStripe(context, (call) => {
    if (call.name === "retrievePaymentIntent") return { status };
    if (call.name === "handleNextAction") return { error: "The check was left." };
    return call.name === "confirmCardPayment" ? { error: "No connection." } : undefined;
  });
  const problem = finishCard(page).locator('[data-slot="finish-payment-problem"]');
  await page.goto(`/checkout?payment=${number}`);
  await hydrated(finishButton(page));
  await finishButton(page).click();
  await expect(finishButton(page)).toBeEnabled();
  await expect(note(page)).toHaveAttribute("data-state", "unfinished");
  await expect(problem).toHaveCount(0);
  // The payment waits for a card now: one is asked for, and its lost answer refuses nothing.
  status = "requires_payment_method";
  await finishButton(page).click();
  await expect(note(page)).toHaveAttribute("data-state", "refused");
  await expect(finishCard(page).getByText("Stand-in card fields")).toBeVisible();
  await finishButton(page).click();
  await expect(note(page)).toHaveAttribute("data-state", "unfinished");
  await expect(finishButton(page)).toBeEnabled();
});

test("a total that changed is shown before a card is charged", async ({ page, context }) => {
  const number = "000000807";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "PAID");
  await standInForStripe(context, () => undefined);
  await chooseCard(page);
  await answer("CheckoutCart", { cartId }, quote(230));
  await answer("SetCheckoutPaymentMethod", CARD_SET(cartId), methodSet(230));
  await placeButton(page).click();
  await expect(step(page).locator('[data-slot="checkout-card-note"]')).toHaveText(
    en.checkout.totalChanged.replace("{total}", "$230.00"),
  );
  expect(await orders(cartId)).toBe(0);
  await placeButton(page).click();
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
  expect(await orders(cartId)).toBe(1);
});

test("a total that only setting the card's method changes is shown before the card is charged", async ({
  page,
  context,
}) => {
  const number = "000000814";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "PAID");
  await standInForStripe(context, () => undefined);
  await chooseCard(page);
  await answer("SetCheckoutPaymentMethod", CARD_SET(cartId), methodSet(225));
  await placeButton(page).click();
  await expect(step(page).locator('[data-slot="checkout-card-note"]')).toHaveText(
    en.checkout.totalChanged.replace("{total}", "$225.00"),
  );
  expect(await orders(cartId)).toBe(0);
});

test("a form that cannot load says so, can be tried again, and leaves the other methods", async ({
  page,
  context,
}) => {
  const cartId = await readyToPay(context, "000000808");
  await context.route(STRIPE_SCRIPT, (route) => route.abort());
  await page.goto("/checkout");
  await hydrated(placeButton(page));
  await cardRadio(page).check({ force: true });
  const failure = step(page).locator('[data-slot="card-form-failed"]');
  await expect(failure).toContainText(en.checkout.cardFormFailed);
  await expect(placeButton(page)).toBeDisabled();
  await context.unroute(STRIPE_SCRIPT);
  await standInForStripe(context, () => undefined);
  await failure.getByRole("button", { name: en.checkout.cardFormAgain }).click();
  await expect(step(page).getByText("Stand-in card fields")).toBeVisible();
  await expect(placeButton(page)).toBeEnabled();
  await step(page)
    .getByRole("radio", { name: /Bank transfer/ })
    .check({ force: true });
  await expect(step(page).getByText("Stand-in card fields")).toHaveCount(0);
  await expect(placeButton(page)).toBeEnabled();
  expect(await orders(cartId)).toBe(0);
});

test("two unfinished orders in one browser are both paid, the older one first (#709)", async ({
  page,
  context,
}) => {
  const orderNumbers = ["000000833", "000000834"] as const;
  let approve: (() => Promise<void>) | null = null;
  await standInForStripe(context, async (call) => {
    if (call.name === "retrievePaymentIntent") return { status: "requires_action" };
    if (call.name !== "handleNextAction") return undefined;
    if (!approve) return { error: "closed", status: "requires_payment_method" };
    await approve();
    return { status: "succeeded" };
  });
  const carts: string[] = [];
  for (const number of orderNumbers) {
    // The bank's check is left each time, and the shopper goes on to a new cart. The page before is
    // left first: it may still be asking, and would do so for the next cart.
    await page.goto("about:blank");
    const cartId = await readyToPay(context, number);
    carts.push(cartId);
    await paymentIs(cartId, number, "UNPAID");
    await chooseCard(page);
    await placeButton(page).click();
    await page.waitForURL((url) => url.search === `?payment=${number}`);
    await expect(note(page)).toHaveAttribute("data-state", "refused");
  }
  for (const [index, number] of orderNumbers.entries()) {
    approve = () => paymentIs(carts[index]!, number, "PAID");
    await page.goto(`/checkout?payment=${number}`);
    await expect(finishCard(page)).toContainText(number);
    await hydrated(finishButton(page));
    await finishButton(page).click();
    await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
  }
  // Paid, neither asks for money again: its address leads to its confirmation.
  for (const [index, number] of orderNumbers.entries()) {
    await page.goto(`/checkout?payment=${number}`);
    await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
    expect(await orders(carts[index]!)).toBe(1);
  }
});

test("Back to cart leads to an empty cart, and the way back to the payment still works", async ({
  page,
  context,
}) => {
  const number = "000000812";
  const cartId = await readyToPay(context, number);
  await paymentIs(cartId, number, "UNPAID");
  let approves = false;
  const calls = await standInForStripe(context, async (call) => {
    if (call.name === "retrievePaymentIntent") return { status: "requires_action" };
    if (call.name !== "handleNextAction") return undefined;
    if (!approves) return { error: "closed", status: "requires_payment_method" };
    await paymentIs(cartId, number, "PAID");
    return { status: "succeeded" };
  });
  await chooseCard(page);
  await placeButton(page).click();
  await page.waitForURL((url) => url.search === `?payment=${number}`);
  await expect(note(page)).toHaveAttribute("data-state", "refused");
  // Both ways out are full page loads: Stripe's script and hosts end with the checkout's document.
  const marked = () => page.evaluate(() => "__sameDocument" in window);
  await page.evaluate(() => Object.assign(window, { __sameDocument: true }));
  expect(await marked()).toBe(true);
  await page.getByRole("link", { name: en.checkout.backToCart }).click();
  await expect(page).toHaveURL(/\/cart$/);
  expect(await marked()).toBe(false);
  await expect(page.locator('[data-slot="cart-empty"]')).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL((url) => url.search === `?payment=${number}`);
  await expect(finishCard(page)).toContainText(number);
  await hydrated(finishButton(page));
  await expect(finishButton(page)).toBeEnabled();
  // Back opens nothing by itself: the shopper presses.
  const checks = () => calls.filter((call) => call.name === "handleNextAction").length;
  expect(checks()).toBe(1);
  approves = true;
  await page.reload();
  await hydrated(finishButton(page));
  await finishButton(page).click();
  await page.waitForURL(new RegExp(`/checkout/confirmation/${number}$`));
  expect(checks()).toBe(2);
  expect(await orders(cartId)).toBe(1);
});

test("only the orders this browser placed can be finished; any other number is one answer", async ({
  page,
  context,
}) => {
  await page.goto("/checkout?payment=000000809");
  await expect(page).toHaveURL(/\/cart$/);
  await standInForStripe(context, (call) =>
    call.name === "handleNextAction"
      ? { error: "closed", status: "requires_payment_method" }
      : { status: "requires_action" },
  );
  const [first, second] = ["000000810", "000000811"];
  for (const number of [first, second]) {
    // The page before is left first: it may still be asking, and would do so for the next cart.
    await page.goto("about:blank");
    const cartId = await readyToPay(context, number);
    await paymentIs(cartId, number, "UNPAID");
    await chooseCard(page);
    await placeButton(page).click();
    await page.waitForURL((url) => url.search === `?payment=${number}`);
    await expect(note(page)).toHaveAttribute("data-state", "refused");
  }
  // One that does not exist here, and none at all.
  for (const address of ["?payment=000000999", "?payment=", "?payment=../x"]) {
    await page.goto(`/checkout${address}`);
    await expect(page).toHaveURL(/\/cart$/);
  }
  // Both of its own are still there to be paid (D-234).
  for (const number of [first, second]) {
    await page.goto(`/checkout?payment=${number}`);
    await expect(finishCard(page)).toContainText(number);
  }
});

// The policy belongs to the document (#78, D-212): a client navigation into the checkout would keep the
// page before's, which refuses Stripe. So each way in is a document loaded at the checkout's address,
// whose policy lets Stripe's script run, and Back and Forward find one too.
async function expectCheckoutDocument(page: Page, address: string) {
  await expect(page).toHaveURL((url) => url.pathname + url.search === address);
  const loaded = await page.evaluate(
    () => performance.getEntriesByType("navigation")[0]?.name ?? "",
  );
  const { pathname, search } = new URL(loaded);
  expect(pathname + search, "the address the document was loaded at").toBe(address);
  const runs = await page.evaluate(
    (src) =>
      new Promise<boolean>((resolve) => {
        const script = document.createElement("script");
        script.addEventListener("load", () => resolve(true));
        script.addEventListener("error", () => resolve(false));
        script.src = src;
        document.head.append(script);
      }),
    STRIPE_SCRIPT,
  );
  expect(runs, "Stripe's script runs under the document's policy").toBe(true);
}

const toCheckout = (page: Page, within = "main") =>
  page.locator(`${within} a[href="/checkout"]:visible`);

test.describe("each way into the checkout is a document of its own", () => {
  // One per worker: repeats beside each other take back their own answers alone.
  const OWNER = `checkout-document-${crypto.randomUUID()}`;
  test.afterEach(() => removeOwnedInjections(OWNER));
  test.beforeEach(({ context }) => standInForStripe(context, () => undefined).then(() => {}));

  test("the cart's button, after a client navigation to the cart; Back and Forward", async ({
    page,
    context,
  }) => {
    const cartId = "e2e-board-drawer";
    await injectData("CheckoutCart", { cartId }, quote(TOTAL), 20, OWNER);
    await setCartCookie(context, cartId);
    await page.goto("/");
    await page.waitForLoadState("networkidle");
    // Next.js's own router, as a link's click drives it.
    await page.evaluate(() =>
      (window as unknown as { next: { router: { push(href: string): void } } }).next.router.push(
        "/cart",
      ),
    );
    await expect(page).toHaveURL(/\/cart$/);
    await hydrated(toCheckout(page));
    await toCheckout(page).click();
    await expectCheckoutDocument(page, "/checkout");
    await page.goBack();
    await expect(page).toHaveURL(/\/cart$/);
    await expect(toCheckout(page)).toBeVisible();
    await page.goForward();
    await expectCheckoutDocument(page, "/checkout");
  });

  test("the drawer's button", async ({ page, context }) => {
    const cartId = "e2e-board-drawer";
    await injectData("CheckoutCart", { cartId }, quote(TOTAL), 20, OWNER);
    await setCartCookie(context, cartId);
    await page.goto("/linen-wrap-dress?color=10&size=31");
    const add = page.locator('[data-slot="add-to-cart"]:visible');
    await hydrated(add);
    await expect(add).toBeEnabled();
    await add.click();
    const button = toCheckout(page, '[data-slot="cart-drawer"]');
    await expect(button).toBeVisible();
    await button.click();
    await expectCheckoutDocument(page, "/checkout");
  });

  test("signing in on the way to it", async ({ page, context }) => {
    const cartId = await readyToPay(context, "000000830");
    const [email, password] = [`e2e-${crypto.randomUUID()}@example.com`, "E2e-Pass-1234"];
    const claims = { uid: 1, exp: Math.floor(Date.now() / 1000) + 3600 };
    const token = `e2e.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.e2e`;
    const names = { firstname: "Anna", lastname: "Berg", email: "anna.berg@example.com" };
    for (const [operation, variables, data] of [
      ["GenerateCustomerToken", { email, password }, { generateCustomerToken: { token } }],
      ["CustomerCartId", {}, { customerCart: { id: cartId } }],
      ["Cart", { cartId }, { cart: addedCart("e2e-board-drawer") }],
      ["CustomerProfile", {}, { customer: names }],
      ["AccountCustomer", {}, { customer: { ...names, is_subscribed: false, addresses: [] } }],
    ] as const) {
      await injectData(operation, variables, data, 20, OWNER);
    }
    await page.goto("/sign-in?next=%2Fcheckout");
    const card = page.locator('[data-slot="sign-in"]');
    const submit = card.getByRole("button", { name: en.account.signIn });
    await hydrated(submit);
    await card.getByLabel(en.account.email, { exact: true }).fill(email);
    await card.getByLabel(en.account.password, { exact: true }).fill(password);
    await submit.click();
    await page.waitForURL(/\/checkout$/);
    await expectCheckoutDocument(page, "/checkout");
  });

  test("Finish your payment on the confirmation; Back and Forward", async ({ page, context }) => {
    const number = "000000831";
    const cartId = await readyToPay(context, number);
    await paymentIs(cartId, number, "UNPAID");
    await standInForStripe(context, (call) =>
      call.name === "handleNextAction"
        ? { error: "closed", status: "requires_payment_method" }
        : { status: "requires_action" },
    );
    await chooseCard(page);
    await placeButton(page).click();
    await page.waitForURL((url) => url.search === `?payment=${number}`);
    await expect(note(page)).toHaveAttribute("data-state", "refused");
    await page.goto(`/checkout/confirmation/${number}`);
    const finish = page.getByRole("link", { name: en.checkout.finishPayment });
    await expect(finish).toBeVisible();
    await finish.click();
    await expectCheckoutDocument(page, `/checkout?payment=${number}`);
    await page.goBack();
    await expect(finish).toBeVisible();
    await page.goForward();
    await expectCheckoutDocument(page, `/checkout?payment=${number}`);
  });
});
