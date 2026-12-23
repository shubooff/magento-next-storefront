import { expect, test } from "@playwright/test";
import type { BrowserContext, Page } from "@playwright/test";

import { en } from "@/messages/en";

import { PASSWORD, register, uniqueEmail } from "../support/account";
import { readCartCookieOf } from "../support/cart";
import { fixtures, graphqlPost } from "../support/magento";
import { hydrated } from "../support/hydration";
import {
  checkoutWithAProduct,
  choose,
  confirmed,
  paymentStep,
  placeButton,
  toPayment,
} from "../support/placement";

// Step 3 and order placement against Magento (P6-7, #69; spec 06 sections 5.1–5.3 and 8): the
// demo's offline methods (bank transfer and cash on delivery, `Shubo_DemoContent`), its terms ticked,
// and one order in Magento however the shopper presses, reloads or loses the answer. Each test has
// its own cart; the lost answer is Magento's slow answer for that cart alone (`slow-placement`).

test.beforeAll(async () => {
  await fixtures.reset();
});

const note = (page: Page) => page.locator('[data-slot="checkout-placement-note"]');

type Found = {
  orderByCartId: {
    status: "PLACED" | "NOT_PLACED";
    order: { number: string; token: string | null } | null;
  };
};

/** Magento's order for the cart (`orderByCartId`), with the customer's token for theirs. */
function orderOf(cartId: string, token?: string) {
  return graphqlPost<Found>(
    `query Placed($cartId: String!) {
      orderByCartId(cart_id: $cartId) { status order { number token } }
    }`,
    { cartId },
    token ? { Authorization: `Bearer ${token}` } : {},
  );
}

/** A guest's order's payment methods, by its token (`guestOrderByToken`). */
async function paymentOf(orderToken: string): Promise<string[]> {
  const data = await graphqlPost<{ guestOrderByToken: { payment_methods: { type: string }[] } }>(
    `query Paid($token: String!) {
      guestOrderByToken(input: { token: $token }) { payment_methods { type } }
    }`,
    { token: orderToken },
  );
  return data.guestOrderByToken.payment_methods.map((method) => method.type);
}

async function customerToken(email: string): Promise<string> {
  const data = await graphqlPost<{ generateCustomerToken: { token: string } }>(
    `mutation Token($email: String!, $password: String!) {
      generateCustomerToken(email: $email, password: $password) { token }
    }`,
    { email, password: PASSWORD },
  );
  return data.generateCustomerToken.token;
}

async function orderCount(token: string): Promise<number> {
  const data = await graphqlPost<{ customer: { orders: { total_count: number } } }>(
    `{ customer { orders(pageSize: 20) { total_count } } }`,
    {},
    { Authorization: `Bearer ${token}` },
  );
  return data.customer.orders.total_count;
}

async function cartIdOf(context: BrowserContext): Promise<string> {
  const cookie = await readCartCookieOf(context);
  expect(cookie, "the cart cookie").not.toBeNull();
  return cookie!.cartId;
}

test("a guest places an order with bank transfer: one order in Magento, with that method", async ({
  page,
  context,
}) => {
  await toPayment(page, uniqueEmail("place-bank"));
  const step = paymentStep(page);
  await expect(step.getByRole("radio", { name: /Bank transfer/ })).toBeVisible();
  await expect(step).toContainText(en.checkout.paymentNoteBanktransfer);
  await expect(step.locator('[data-slot="checkout-you-pay"]')).toContainText("$");
  const cartId = await cartIdOf(context);

  // Without the terms ticked, the order is not sent.
  await step.getByRole("radio", { name: /Bank transfer/ }).check({ force: true });
  if ((await step.locator('[data-slot="checkout-agreements"]').count()) > 0) {
    await placeButton(page).click();
    await expect(step).toContainText(en.checkout.agreementRequired);
    expect((await orderOf(cartId)).orderByCartId.status).toBe("NOT_PLACED");
  }
  await choose(page, "Bank transfer");
  await placeButton(page).click();
  const number = await confirmed(page);
  const found = await orderOf(cartId);
  expect(found.orderByCartId.status).toBe("PLACED");
  expect(found.orderByCartId.order?.number).toBe(number);
  expect(await paymentOf(found.orderByCartId.order!.token!)).toEqual(["banktransfer"]);
  // The cart is closed: back to the checkout, the visitor goes to the cart.
  await page.goto("/checkout");
  await expect(page).toHaveURL(/\/cart$/);
});

// Spec 06 section 8, case 9.
test("a guest whose e-mail address has an account orders without signing in", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const email = uniqueEmail("place-known");
  const owner = await browser.newContext();
  await register(await owner.newPage(), email);
  await owner.close();
  const context = await browser.newContext();
  const page = await context.newPage();
  await toPayment(page, email);
  const cartId = await cartIdOf(context);
  await choose(page, "Bank transfer");
  await placeButton(page).click();
  const number = await confirmed(page);
  const { status, order } = (await orderOf(cartId)).orderByCartId;
  expect({ status, number: order?.number }).toEqual({ status: "PLACED", number });
  // Magento gives the order to the account with that address, and so refuses it to a visitor who is not
  // signed in: the confirmation shows its number and nothing else of it.
  expect(await orderCount(await customerToken(email))).toBe(1);
  await expect(paymentOf(order!.token!)).rejects.toThrow("Please login to view the order.");
  await expect(page.locator("main")).not.toContainText("Harbour Street");
  await context.close();
});

test("a signed-in customer double-clicks Place order with cash on delivery: one order", async ({
  browser,
}) => {
  test.setTimeout(120_000);
  const context = await browser.newContext();
  const page = await context.newPage();
  const email = uniqueEmail("place-cod");
  await register(page, email);
  await toPayment(page, null);
  await choose(page, "Cash on delivery");
  await placeButton(page).dblclick();
  const number = await confirmed(page);
  const token = await customerToken(email);
  expect(await orderCount(token)).toBe(1);
  const cartId = await cartIdOf(context).catch(() => null);
  expect(cartId, "the cart cookie is gone once the order is placed").toBeNull();
  expect(number).toBeTruthy();
  await context.close();
});

test("a reload during placement waits for the order and shows its confirmation, placed once", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await toPayment(page, uniqueEmail("place-reload"));
  await choose(page, "Bank transfer");
  const cartId = await cartIdOf(context);
  // Magento answers this cart's order 10 s late: the reload comes while it is being placed.
  await fixtures.slowPlacement(cartId, 10);
  await placeButton(page).click();
  await expect(note(page)).toHaveAttribute("data-state", "placing");
  await page.reload();
  await expect(note(page)).toBeVisible();
  await expect(placeButton(page)).toBeDisabled();
  const number = await confirmed(page, 60_000);
  const found = await orderOf(cartId);
  expect(found.orderByCartId.order?.number).toBe(number);
});

test("a lost answer is never placed again: the page confirms the order Magento has", async ({
  page,
  context,
}) => {
  // The placement's own limit is 40 s; Magento answers after 50.
  test.setTimeout(180_000);
  await toPayment(page, uniqueEmail("place-lost"));
  await choose(page, "Cash on delivery");
  const cartId = await cartIdOf(context);
  await fixtures.slowPlacement(cartId, 50);
  await placeButton(page).click();
  await expect(note(page)).toHaveAttribute("data-state", "unknown", { timeout: 60_000 });
  await expect(note(page)).toContainText(en.checkout.confirming);
  await expect(placeButton(page)).toBeDisabled();
  const number = await confirmed(page, 90_000);
  const found = await orderOf(cartId);
  expect(found.orderByCartId.order?.number).toBe(number);
});

test("two tabs that both press Place order make one order", async ({ browser }) => {
  test.setTimeout(150_000);
  const context = await browser.newContext();
  const first = await context.newPage();
  const email = uniqueEmail("place-tabs");
  await register(first, email);
  await toPayment(first, null);
  const second = await context.newPage();
  await second.goto("/checkout");
  await expect(paymentStep(second)).toHaveAttribute("data-state", "open");
  await hydrated(placeButton(second));
  await choose(first, "Bank transfer");
  await choose(second, "Bank transfer");
  await Promise.all([placeButton(first).click(), placeButton(second).click()]);
  // Both show the one order's confirmation (the owner, #71 point 6).
  const [one, other] = await Promise.all([confirmed(first, 60_000), confirmed(second, 60_000)]);
  expect(other).toBe(one);
  expect(await orderCount(await customerToken(email))).toBe(1);
  await context.close();
});

test("a guest's second tab, pressed after the order, shows its confirmation and leaves a new cart alone", async ({
  page,
  context,
}) => {
  test.setTimeout(120_000);
  await toPayment(page, uniqueEmail("place-late-tab"));
  const cartId = await cartIdOf(context);
  const second = await context.newPage();
  await second.goto("/checkout");
  await expect(paymentStep(second)).toHaveAttribute("data-state", "open");
  await hydrated(placeButton(second));
  await choose(second, "Bank transfer");
  await choose(page, "Bank transfer");
  await placeButton(page).click();
  const number = await confirmed(page);
  // The shopper starts another cart before turning to the second tab.
  await checkoutWithAProduct(page);
  const next = await cartIdOf(context);
  expect(next).not.toBe(cartId);
  await placeButton(second).click();
  expect(await confirmed(second)).toBe(number);
  await expect(
    second.locator('main[data-template="confirmation"] [data-slot="confirmation-line"]'),
  ).toHaveCount(1);
  expect(await cartIdOf(context)).toBe(next);
  expect((await orderOf(next)).orderByCartId.status).toBe("NOT_PLACED");
});

// THROWAWAY (#74), never merged: what a guest whose address has an account sees, and who gives them the order.
test("ZZ facts about a guest order with an account's address", async ({ browser }) => {
  test.setTimeout(240_000);
  const { execFileSync } = await import("node:child_process");
  const { waitForMail, links } = await import("../support/mailpit");
  const facts: string[] = [];
  const shell = (command: string) =>
    execFileSync("../magento/cli/docker/shell", ["-c", command], { encoding: "utf8" }).trim();
  const db = (sql: string) =>
    execFileSync("../magento/cli/docker/db", ["-N", "-e", sql], { encoding: "utf8" }).trim();
  const email = uniqueEmail("place-facts");
  const owner = await browser.newContext();
  await register(await owner.newPage(), email);
  const context = await browser.newContext();
  const page = await context.newPage();
  await toPayment(page, email);
  const cartId = await cartIdOf(context);
  await choose(page, "Bank transfer");
  await placeButton(page).click();
  const number = await confirmed(page);
  const seen = async () =>
    (await page.locator("main").innerText()).replace(/\s+/g, " ").slice(0, 420);
  facts.push(`PAGE: ${await seen()}`);
  await page.reload();
  await expect(page.locator("main")).toContainText(number);
  facts.push(`RELOADED: ${await seen()}`);
  facts.push(
    `ROW customer_id set, is_guest, group: ${db(`select customer_id is not null, customer_is_guest, customer_group_id from sales_order where increment_id='${number.replace(/\D/g, "")}'`)}`,
  );
  facts.push(
    `QUOTE customer_id set, is_guest: ${db(`select q.customer_id is not null, q.customer_is_guest from quote q join quote_id_mask m on m.quote_id=q.entity_id where m.masked_id='${cartId.replace(/\W/g, "")}'`)}`,
  );
  const mail = await waitForMail(`to:${email} subject:"order ${number}"`);
  const text = mail.HTML.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ");
  facts.push(
    `MAIL: links ${links(mail)
      .filter((href) => /order|guest/.test(href))
      .map((href) => new URL(href).pathname)
      .join(" ")}; bank details ${/IBAN|transfer/i.test(text)}`,
  );
  const answer = await graphqlPost(
    `query P($c: String!) { orderPaymentByCartId(cart_id: $c) { status order_number } }`,
    { c: cartId },
  ).then(JSON.stringify, (error: Error) => error.message.slice(0, 200));
  facts.push(`PAYMENT BY CART: ${answer}`);
  await page.goto(`/sales/guest/view?order=${number}`);
  facts.push(`GUEST ORDER PAGE: ${await seen()}`);
  facts.push(
    `CORE: ${shell(`cd vendor/magento && grep -rlE "setCustomerId\\(|setCustomerIsGuest\\(" module-sales module-sales-graph-ql module-quote module-quote-graph-ql module-checkout module-customer --include=*.php | grep -v /Test/ | tr '\\n' ' '`)}`,
  );
  facts.push(
    `CORE BY EMAIL: ${shell(`cd vendor/magento && grep -nE "customerRepository->get\\(|getCustomerEmail\\(\\)" module-sales/Observer/*.php module-sales-graph-ql/Model/Resolver/*.php module-quote-graph-ql/Model/Cart/PlaceOrder*.php module-quote/Model/QuoteManagement.php module-quote/Model/GuestCart/*.php module-sales/Model/Order/*Customer*.php 2>/dev/null | cut -c1-170 | head -14`)}`,
  );
  const report = new Error(facts.join("\n"));
  report.stack = report.message;
  throw report;
});
