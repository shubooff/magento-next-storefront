import { expect, test } from "@playwright/test";

import { setCartCookie } from "../support/cart";
import { focusFailures } from "../../design/interactions/controls";
import { SETUP } from "../../design/interactions/setup";

// The design checks' Tab order on a board that draws a refused form (#756). React Hook Form focuses
// the first refused field twice: in the submit, and again from a timer. On a busy machine the timer
// ran after the board's setup had put the keyboard back at the page's top, so Tab began after the
// refused field ("Phone", after the ZIP code). Here every short timer of the page is late, which gives
// that very order when the setup does not wait for the timer.

/** After the setup's blur (some 50 ms after the error shows), before the check's first Tab. */
const LATE_MS = 150;

// The board `Checkout.dc.html` and its region `address` (design/manifest.ts, `CHECKOUT_DESKTOP`),
// written out: a browser test that imports the manifest would be selected by every change of it.
const ADDRESS = '[data-slot="checkout-step"][data-step="contact"]';

test.use({ viewport: { width: 1440, height: 1250 } });

test("a refused form's late second focus does not move the Tab order's start", async ({
  page,
  context,
}) => {
  await setCartCookie(context, "e2e-board-cart");
  await page.addInitScript((late) => {
    const setTimeoutNow = window.setTimeout.bind(window);
    window.setTimeout = ((run: TimerHandler, delay = 0, ...rest: unknown[]) =>
      setTimeoutNow(run, Math.max(delay, late), ...rest)) as typeof window.setTimeout;
  }, LATE_MS);
  await page.goto("/checkout");
  await SETUP["fill-checkout-address"]!(page);
  expect(await focusFailures(page, ADDRESS)).toEqual([]);
});
