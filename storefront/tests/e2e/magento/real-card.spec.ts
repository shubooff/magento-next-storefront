import { execFileSync } from "node:child_process";

import { expect, test } from "@playwright/test";
import type { Frame, Locator, Page } from "@playwright/test";

import { en } from "@/messages/en";

import { uniqueEmail } from "../support/account";
import { readCartCookieOf } from "../support/cart";
import { fixtures } from "../support/magento";
import { choose, confirmed, paymentStep, placeButton, toPayment } from "../support/placement";

// THROWAWAY (#74), never merged: the shop's own checkout with Stripe's real script and test cards.
// It prints order numbers and the hosts the policy would refuse; never a secret or an address with one.

test.setTimeout(150_000);

const note = (page: Page) => page.locator('[data-slot="checkout-placement-note"]');
const finish = (page: Page) => page.locator('[data-slot="finish-payment"]');

async function inFrames(page: Page, selector: string, ms = 30_000): Promise<Locator | null> {
  const end = Date.now() + ms;
  while (Date.now() < end) {
    for (const frame of page.frames() as Frame[]) {
      const found = frame.locator(selector).first();
      if (await found.isVisible().catch(() => false)) return found;
    }
    await page.waitForTimeout(250);
  }
  return null;
}

async function fillCard(page: Page, card: string) {
  const type = async (name: string, value: string) => {
    const field = await inFrames(page, `input[name="${name}"]`);
    expect(field, `Stripe's field ${name}`).not.toBeNull();
    await field!.fill("");
    await field!.pressSequentially(value);
  };
  await type("number", card);
  await type("expiry", "1234");
  await type("cvc", "123");
  const country = await inFrames(page, 'select[name="country"]', 2_000);
  const zip = await inFrames(page, 'input[name="postalCode"]', 1_500);
  console.log(
    `  fields besides the card: country ${country ? await country.inputValue() : "no"}, ZIP ${zip ? `yes, ${(await zip.inputValue()) ? "filled from the address" : "empty"}` : "no"}`,
  );
  if (zip && !(await zip.inputValue())) await zip.fill("97204");
}

/** Presses the bank's test page until the shop's page has moved on. */
async function bank(page: Page, how: "authorize" | "fail", done: () => Promise<boolean>) {
  const selector = `#test-source-${how}-3ds`;
  expect(await inFrames(page, selector, 45_000), "the bank's check").not.toBeNull();
  for (let i = 0; i < 15 && !(await done()); i += 1) {
    const button = await inFrames(page, selector, 1_000);
    await button?.click({ timeout: 3_000 }).catch(() => {});
    await page.waitForTimeout(2_000);
  }
}

async function ready(page: Page, name: string, card: string) {
  await toPayment(page, uniqueEmail(name));
  await choose(page, "straight to Stripe");
  await fillCard(page, card);
  await expect(placeButton(page)).toBeEnabled();
}

const place = (page: Page) => placeButton(page).dblclick();
const say = (name: string, number: string) => console.log(`REAL ${name}: order ${number}`);

// The shop's own documents alone: Stripe's test bank refuses pictures under a policy of its own.
let violations: string[] = [];
test.beforeEach(async ({ context }) => {
  violations = [];
  await context.exposeBinding("__refused", ({ frame }, text: string) => {
    if (new URL(frame.url()).hostname === "localhost") violations.push(text);
  });
  await context.addInitScript(() => {
    document.addEventListener("securitypolicyviolation", (event) => {
      const host = /^https?:/.test(event.blockedURI)
        ? new URL(event.blockedURI).host
        : event.blockedURI;
      (window as unknown as { __refused: (text: string) => void }).__refused(
        `${event.effectiveDirective} ${host}`,
      );
    });
  });
});
// Why Stripe.js refused a call, which the shop does not show: its words, with anything like an ID out.
test.beforeEach(async ({ context }) => {
  await context.addInitScript(() => {
    let real: ((...args: unknown[]) => Record<string, unknown>) | undefined;
    Object.defineProperty(window, "Stripe", {
      configurable: true,
      get: () => real,
      set: (constructor) => {
        real = Object.assign((...args: unknown[]) => {
          const client = constructor(...args);
          const call = client.confirmCardPayment.bind(client);
          const tell = (words: unknown) =>
            console.warn(
              `STRIPE ${String(words)
                .replace(/[a-z]+_[A-Za-z0-9_]{8,}/g, "[id]")
                .slice(0, 300)}`,
            );
          return new Proxy(client, {
            get: (target, name) =>
              name === "confirmCardPayment"
                ? (...input: unknown[]) =>
                    call(...input).then(
                      (answer: { error?: { type?: string; message?: string } }) => {
                        tell(
                          answer.error
                            ? `${answer.error.type}: ${answer.error.message}`
                            : "confirmed",
                        );
                        return answer;
                      },
                      (error: Error) => {
                        tell(`threw ${error.message}`);
                        throw error;
                      },
                    )
                : typeof target[name] === "function"
                  ? target[name].bind(target)
                  : target[name],
          });
        }, constructor);
      },
    });
  });
  context.on("console", (message) => {
    if (message.text().startsWith("STRIPE ")) console.log(`  ${message.text()}`);
  });
});
test.afterEach(() => {
  const refused = [...new Set(violations)];
  console.log(`  our policy would refuse: ${refused.length ? refused.join(" | ") : "nothing"}`);
  expect(refused).toEqual([]);
});

const cartOf = async (page: Page) => (await readCartCookieOf(page.context()))!.cartId;
const cardNote = (page: Page) => paymentStep(page).locator('[data-slot="checkout-card-note"]');
/** The attempt has an answer: no "Placing your order" any more. */
const placementEnded = (page: Page) =>
  expect
    .poll(
      async () =>
        (await note(page).count()) ? await note(page).first().getAttribute("data-state") : "none",
      { timeout: 60_000 },
    )
    .not.toBe("placing");
/** What the shopper reads in the checkout after a press, in one line. */
async function tell(page: Page, when: string) {
  const parts = [];
  if (await note(page).count())
    parts.push(
      `note ${await note(page).first().getAttribute("data-state")}: ${await note(page).first().innerText()}`,
    );
  if (await cardNote(page).count()) parts.push(`card note: ${await cardNote(page).innerText()}`);
  parts.push(
    `Place order ${(await placeButton(page).count()) ? ((await placeButton(page).isEnabled()) ? "enabled" : "disabled") : "gone"}`,
  );
  console.log(
    `  SHOPPER ${when}: ${new URL(page.url()).pathname} | ${parts.join(" | ").replace(/\s+/g, " ")}`,
  );
}

for (const kind of ["refused", "crashed", "killed"] as const) {
  test(`charged, then ${kind} with no order: the page says so and offers no way to pay again`, async ({
    page,
  }) => {
    test.setTimeout(300_000);
    await ready(page, `real-${kind}`, "4242424242424242");
    await fixtures.failedPlacement(await cartOf(page), kind);
    await place(page);
    await expect(note(page).or(cardNote(page)).first()).toBeVisible({ timeout: 60_000 });
    await placementEnded(page);
    await tell(page, "after the answer");
    await expect(note(page)).toContainText(en.checkout.charged, { timeout: 170_000 });
    await tell(page, "once known");
    await expect(placeButton(page)).toHaveCount(0);
    await page.reload();
    await expect(note(page)).toContainText(en.checkout.charged, { timeout: 60_000 });
    await tell(page, "after a reload");
    await expect(page.locator('[data-slot="checkout-place-order"]')).toHaveCount(0);
  });
}
