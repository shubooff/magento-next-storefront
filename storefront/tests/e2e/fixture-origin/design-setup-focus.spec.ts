import { expect, test } from "@playwright/test";

import { boardByFile } from "@/design/manifest";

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

const board = boardByFile("Checkout.dc.html")!;
const region = board.regions!.find(({ name }) => name === "address")!;

test.use({ viewport: { width: board.width, height: board.height } });

test("a refused form's late second focus does not move the Tab order's start", async ({
  page,
  context,
}) => {
  await setCartCookie(context, board.cart!);
  await page.addInitScript((late) => {
    const setTimeoutNow = window.setTimeout.bind(window);
    window.setTimeout = ((run: TimerHandler, delay = 0, ...rest: unknown[]) =>
      setTimeoutNow(run, Math.max(delay, late), ...rest)) as typeof window.setTimeout;
  }, LATE_MS);
  await page.goto(board.route!);
  await SETUP["fill-checkout-address"]!(page);
  expect(await focusFailures(page, region.page)).toEqual([]);
});
