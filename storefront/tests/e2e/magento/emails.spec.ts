import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { gzipSync } from "node:zlib";

import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { PASSWORD, uniqueEmail } from "../support/account";
import {
  mailLostPayment,
  placeGuestOrder,
  setStoreSettings,
  shipAndRefund,
  steadyHtml,
} from "../support/emails";
import type { StoreSettings } from "../support/emails";
import { testEnv } from "../support/env";
import { hydrated } from "../support/hydration";
import {
  ACCOUNT_CONFIRMATION_TTL_MS,
  fixtures,
  graphqlPost,
  withAccountConfirmation,
} from "../support/magento";
import { links, waitForMail } from "../support/mailpit";
import type { Mail } from "../support/mailpit";

// P6-16 (#223, D-214): the seven customer e-mails of the theme Shubo/north-loom, sent by Magento, and
// Shubo_StripeCompanion's two about a payment without an order (D-225), read in Mailpit. Every link opens a working storefront page, and each e-mail's HTML equals its
// copy in tests/fixtures/emails/, which the design tests compare with the e-mail boards. The theme
// is selected and the shop's details are set for these tests; the store's own are put back after.

/** The board's cart. */
const LINES = [
  { sku: "W-DRS-01", options: ["Olive", "S"], quantity: 1 },
  { sku: "W-SKT-04", options: ["Charcoal", "M"], quantity: 1 },
  { sku: "ACC-SCK-01", quantity: 2 },
];
/** The payment's page in Stripe's dashboard, which no test opens. */
const DASHBOARD = "https://dashboard.stripe.com/payments/pi_e2e";

/** The theme, and the shop's details the e-mails show, for these tests only. */
const SETTINGS: StoreSettings = {
  "design/theme/theme_id": "Shubo/north-loom",
  "general/store_information/name": "North Loom",
  "general/store_information/street_line1": "1 Loom Street",
  "general/store_information/postcode": "97204",
  "general/store_information/city": "Portland",
  // Stock Magento's sales@example.com counts as no address (D-225).
  "trans_email/ident_sales/email": "sales@shop.test",
  "payment/banktransfer/instructions":
    "Account holder: North Loom, IBAN: DE00 0000 0000 0000 0000 00, reference: your order number",
};
const COPIES = path.join(process.cwd(), "tests/fixtures/emails");
const sent = new Map<string, string>();
let before: StoreSettings = {};

test.describe.configure({ mode: "serial" });

test.beforeAll(async () => {
  test.setTimeout(120_000);
  await fixtures.reset();
  before = await setStoreSettings(SETTINGS);
});

test.afterAll(async () => {
  test.setTimeout(120_000);
  await setStoreSettings(before);
});

/** The e-mail is ours, and its links are the storefront's and open a page. */
async function check(page: Page, name: string, mail: Mail, order?: string): Promise<void> {
  sent.set(name, steadyHtml(mail, order));
  expect(mail.HTML, `${name}: the theme's e-mail`).toContain('class="nl-page"');
  expect(mail.HTML, name).not.toMatch(/\{\{|Error (?:filtering|in) template/);
  if (page.url() === "about:blank") await page.goto("/");
  const here = new URL(page.url()).origin;
  const storefront = new URL(testEnv("STOREFRONT_ORIGIN", "http://shop.test:3000")).host;
  const pages = [...new Set(links(mail).filter((href) => /^https?:/.test(href)))].filter(
    (href) => href !== DASHBOARD,
  );
  expect(pages.length, `${name} has links`).toBeGreaterThan(3);
  for (const href of pages) {
    const url = new URL(href);
    expect(url.host, `${name}: ${href}`).toBe(storefront);
    const response = await page.goto(`${here}${url.pathname}${url.search}`);
    expect(response?.status(), `${name}: ${href}`).toBe(200);
    await expect(page.locator("main[data-template]"), `${name}: ${href}`).toBeVisible();
    await expect(page.locator('main[data-template="not-found"]'), href).toHaveCount(0);
  }
  for (const [, src] of mail.HTML.matchAll(/<img[^>]+src="([^"]+)"/g)) {
    const picture = await fetch(src!.replaceAll("&amp;", "&"));
    expect(picture.status, `${name}: ${src}`).toBe(200);
    expect(picture.headers.get("content-type"), src).toMatch(/^image\//);
  }
}

test("the order and shipment e-mails", async ({ page }) => {
  test.setTimeout(240_000);
  const email = uniqueEmail("mail-order");
  const number = await placeGuestOrder(email, LINES, "WELCOME10");
  const order = await waitForMail(`to:${email} subject:"order ${number}"`);
  expect(order.Subject).toMatch(new RegExp(`^Your .+ order ${number}$`));
  expect(order.HTML).toContain("Thanks for your order, Anna.");
  expect(order.HTML).toContain("Pay by bank transfer");
  await check(page, "order", order, number);

  await shipAndRefund(number, { ship: ["Linen Wrap Dress", "Wool Mini Skirt"] });
  const shipment = await waitForMail(`to:${email} subject:"on its way"`);
  expect(shipment.HTML).toContain("1Z999AA10123456784");
  expect(shipment.HTML).not.toContain("Merino Hiking Socks");
  await check(page, "shipment", shipment, number);

  // Spec 06 section 9, check 3: the number is on the page the e-mail opens, which shows nothing else
  // of the order, and on the guest's order page.
  const opened = links(shipment).filter((href) => href.includes("/shipping/tracking/popup"));
  expect(new Set(opened).size, "one tracking link").toBe(1);
  const link = new URL(opened[0]!);
  await page.goto(`${link.pathname}${link.search}`);
  const tracking = page.locator('[data-slot="tracking"]:not([aria-busy])');
  await expect(tracking).toContainText("E2E Carrier · 1Z999AA10123456784");
  await expect(page.locator("main")).not.toContainText(number);
  // One character of the key changed: the same page, and no number.
  const [kind, id, code] = Buffer.from(
    link.searchParams.get("hash")!.replaceAll("~", "="),
    "base64url",
  )
    .toString()
    .split(":");
  expect(kind).toBe("ship_id");
  const wrong = `${kind}:${id}:${code!.startsWith("0") ? "1" : "0"}${code!.slice(1)}`;
  const forged = Buffer.from(wrong).toString("base64url");
  await page.goto(`/shipping/tracking/popup?hash=${forged}`);
  await expect(tracking.getByRole("alert")).toHaveText(en.accountPages.trackingInvalid);

  await page.goto("/sales/guest/view");
  const lookup = page.locator('[data-slot="guest-order-lookup"]:visible');
  const find = lookup.getByRole("button", { name: en.account.lookupSubmit });
  await hydrated(find);
  await lookup.getByRole("textbox", { name: en.account.lookupNumber }).fill(number);
  await lookup.getByRole("textbox", { name: en.account.email }).fill(email);
  await lookup.getByRole("textbox", { name: en.account.lookupLastName }).fill("Berg");
  await find.click();
  await expect(
    page.locator('main[data-template="guest-order"] [data-slot="order-shipment"]'),
  ).toContainText("E2E Carrier · 1Z999AA10123456784");
});

test("the e-mails about a payment without an order (D-225)", async ({ page }) => {
  test.setTimeout(180_000);
  const email = uniqueEmail("mail-charged");
  await mailLostPayment(email, LINES, "WELCOME10");
  const shop = await waitForMail(`subject:"A payment without an order" "${email}"`);
  expect(shop.Subject).toBe("A payment without an order: $219.60");
  expect(shop.HTML).toContain(DASHBOARD);
  await check(page, "charged-shop", shop);
  const shopper = await waitForMail(`to:${email} subject:"no order was placed"`);
  expect(shopper.HTML).toContain("We took your payment, but no order was placed.");
  expect(shopper.HTML).not.toContain("stripe.com");
  await check(page, "charged", shopper);
});

test("the refund e-mail", async ({ page }) => {
  test.setTimeout(180_000);
  const email = uniqueEmail("mail-refund");
  const number = await placeGuestOrder(email, [
    { sku: "W-KNT-06", options: ["Rust", "M"], quantity: 1 },
  ]);
  await shipAndRefund(number, { refund: ["Fine-knit Polo"] });
  const refund = await waitForMail(`to:${email} subject:"Refund for order"`);
  expect(refund.HTML).toContain("Total refunded");
  await check(page, "refund", refund, number);
});

test("the account e-mails", async ({ page }) => {
  test.setTimeout(ACCOUNT_CONFIRMATION_TTL_MS + 240_000);
  const register = (email: string) =>
    graphqlPost(
      `mutation E2eCreateCustomer($input: CustomerCreateInput!) {
        createCustomerV2(input: $input) { customer { email } }
      }`,
      { input: { email, firstname: "Anna", lastname: "Berg", password: PASSWORD } },
    );
  const email = uniqueEmail("mail-account");
  await register(email);
  await check(page, "welcome", await waitForMail(`to:${email} subject:"Welcome"`));
  // Magento takes one reset request per 10 minutes from an IP: this test is a visitor of its own.
  await graphqlPost(
    `mutation E2eReset($email: String!) { requestPasswordResetEmail(email: $email) }`,
    { email },
    {
      "X-Forwarded-For": `10.${[1, 2, 3].map(() => 1 + Math.floor(Math.random() * 250)).join(".")}`,
    },
  );
  await check(page, "reset", await waitForMail(`to:${email} subject:"Reset your"`));

  const unconfirmed = uniqueEmail("mail-confirm");
  await withAccountConfirmation(async () => {
    await register(unconfirmed);
  });
  const confirm = await waitForMail(`to:${unconfirmed} subject:"Confirm your email"`);
  await check(page, "confirm", confirm);
});

test("the newsletter confirmation", async ({ page }) => {
  test.setTimeout(120_000);
  const email = uniqueEmail("newsletter");
  await fixtures.newsletterConfirmationRequest(email);
  const mail = await waitForMail(`to:${email} subject:"Confirm your newsletter subscription"`);
  await check(page, "newsletter", mail);
});

test("each e-mail equals the copy the board tests read", () => {
  expect([...sent.keys()].toSorted()).toEqual([
    "charged",
    "charged-shop",
    "confirm",
    "newsletter",
    "order",
    "refund",
    "reset",
    "shipment",
    "welcome",
  ]);
  const changed = [...sent].filter(([name, html]) => {
    const file = path.join(COPIES, `${name}.html`);
    return !existsSync(file) || readFileSync(file, "utf8") !== html;
  });
  // The new copies travel in the message, which a job's log keeps: a cloud session cannot read the
  // run's artifact. `node -e` with gunzipSync(Buffer.from(…, "base64")) gives {name: html} back.
  if (changed.length) {
    const copies = gzipSync(JSON.stringify(Object.fromEntries(changed))).toString("base64");
    const names = changed.map(([name]) => name).join(", ");
    const error = new Error(`tests/fixtures/emails/ differs for ${names}. New copies: ${copies}`);
    // Without its place in this file: the log keeps the last lines only, and the code around it, which
    // Playwright prints after the message, would push the copies out.
    error.stack = error.message;
    throw error;
  }
});
