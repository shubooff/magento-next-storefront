import { expect, test } from "@playwright/test";
import type { Frame, Locator, Page } from "@playwright/test";

import { en } from "@/messages/en";

import { uniqueEmail } from "../support/account";
import { choose, confirmed, placeButton, toPayment } from "../support/placement";

// THROWAWAY (#716, #740), never merged: the shop's own checkout with Stripe's real script and test cards, under
// the enforced policy. It prints order numbers and the hosts the policy refused; never a secret or an address with one.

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

const onConfirmation = (page: Page) => async () => /\/checkout\/confirmation\//.test(page.url());

async function ready(page: Page, name: string, card: string) {
  await toPayment(page, uniqueEmail(name));
  await choose(page, "straight to Stripe");
  // #740: where "Place order" stands from the bars until Stripe's fields have settled.
  const top = async () =>
    Math.round(
      ((await placeButton(page).boundingBox())?.y ?? Number.NaN) +
        (await page.evaluate(() => window.scrollY)),
    );
  const tops = [await top()];
  expect(await inFrames(page, 'input[name="number"]'), "Stripe's fields").not.toBeNull();
  for (let i = 0; i < 15; i += 1) {
    tops.push(await top());
    await page.waitForTimeout(200);
  }
  console.log(
    `  the button: ${tops[0]} px at first, ${Math.min(...tops)} to ${Math.max(...tops)} px while the fields came`,
  );
  expect(Math.max(...tops) - tops[0]!, "the button is not pushed down").toBeLessThanOrEqual(1);
  await fillCard(page, card);
  await expect(placeButton(page)).toBeEnabled();
}

const place = (page: Page) => placeButton(page).dblclick();
const say = (name: string, number: string) => console.log(`REAL ${name}: order ${number}`);

// The shop's own documents alone: Stripe's test bank refuses pictures under a policy of its own.
let violations: string[] = [];
let checkouts: string[] = [];
test.beforeEach(async ({ context, page }) => {
  violations = [];
  checkouts = [];
  // Every checkout document's policy: enforced, with Stripe's script; `/checkout?payment=` too.
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (response.request().resourceType() !== "document" || url.pathname !== "/checkout") return;
    const headers = response.headers();
    const enforced = headers["content-security-policy"]?.includes("https://js.stripe.com") ?? false;
    const reported = "content-security-policy-report-only" in headers;
    checkouts.push(
      `${url.search.startsWith("?payment=") ? "finish page" : "checkout"} ${enforced && !reported ? "enforced" : "NOT ENFORCED"}`,
    );
  });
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
  console.log(`  our policy refused: ${refused.length ? refused.join(" | ") : "nothing"}`);
  console.log(`  the checkout's documents: ${checkouts.join(", ")}`);
  expect(refused).toEqual([]);
  expect(checkouts.length).toBeGreaterThan(0);
  expect(checkouts.filter((line) => line.includes("NOT"))).toEqual([]);
});

test("an ordinary card is paid at once", async ({ page }) => {
  await ready(page, "real-paid", "4242424242424242");
  const methods = await page.frames().reduce(
    async (sum, frame) =>
      (await sum) +
      (await frame
        .locator('[role="tab"]')
        .count()
        .catch(() => 0)),
    Promise.resolve(0),
  );
  console.log(`  tabs of other methods in Stripe's form: ${methods}`);
  expect(methods).toBeLessThanOrEqual(1);
  await place(page);
  say("paid", await confirmed(page, 60_000));
  await expect(page.locator("main")).not.toContainText(en.checkout.confirmationPaymentReceived);
});

test("the bank's check opens on the placed order and passes", async ({ page }) => {
  await ready(page, "real-check", "4000002760003184");
  await place(page);
  await page.waitForURL(/\/checkout\?payment=/, { timeout: 60_000 });
  await expect(note(page)).toHaveAttribute("data-state", "bank");
  await bank(page, "authorize", onConfirmation(page));
  say("check passed", await confirmed(page, 60_000));
  await expect(page.locator("main")).toContainText(en.checkout.confirmationPaymentReceived);
});

test("after a failed check the same order takes another card", async ({ page }) => {
  await ready(page, "real-failed", "4000002760003184");
  await place(page);
  await page.waitForURL(/\/checkout\?payment=/, { timeout: 60_000 });
  const number = new URL(page.url()).searchParams.get("payment")!;
  const refused = async () => (await note(page).getAttribute("data-state")) === "refused";
  await bank(page, "fail", refused);
  await expect(note(page)).toHaveAttribute("data-state", "refused", { timeout: 45_000 });
  await expect(finish(page)).toBeEnabled({ timeout: 45_000 });
  await fillCard(page, "4242424242424242");
  await finish(page).click();
  expect(await confirmed(page, 60_000)).toBe(number);
  say("failed, then another card", number);
});
