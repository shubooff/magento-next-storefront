import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { failOnCspViolations } from "../support/csp";
import { injectErrors, removeInjection } from "../support/fixture-origin";
import { answerTracking, refuseTracking, trackingHash, trackingPath } from "../support/tracking";

failOnCspViolations(test);

// The page Magento's shipment e-mail opens (P6-11, D-245) against the fixture origin. The same link
// from a real shipment's e-mail is tests/e2e/magento/emails.spec.ts.

const text = en.accountPages;
const tracking = (page: Page) =>
  page.locator('main[data-template="tracking"] [data-slot="tracking"]:not([aria-busy])');

test("a link shows its carrier and number, and one press selects the number", async ({ page }) => {
  const hash = trackingHash(8301);
  await answerTracking(hash, [[{ title: "Harbour Post", number: "HP 42 X" }]]);
  const response = await page.goto(trackingPath(hash));
  expect(response?.status()).toBe(200);
  const headers = response!.headers();
  expect(headers["referrer-policy"]).toBe("no-referrer");
  expect(headers["cache-control"]).toMatch(/no-store|private/);
  await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex/);

  const view = tracking(page);
  await expect(view.getByRole("heading", { level: 1 })).toHaveText(text.trackingTitle);
  await expect(view).toContainText(text.trackingHelp);
  await expect(view).toContainText("Harbour Post · HP 42 X");
  await expect(view.getByRole("heading", { level: 2 })).toHaveCount(0);
  await view.getByText("HP 42 X", { exact: true }).click();
  expect(await page.evaluate(() => getSelection()?.toString())).toBe("HP 42 X");
});

test("several shipments are numbered, one without a number says so", async ({ page }) => {
  const hash = trackingHash(8302);
  await answerTracking(hash, [
    [{ title: "Harbour Post", number: "HP-1" }],
    [{ title: "Harbour Post", number: "HP-2" }],
    [],
  ]);
  await page.goto(trackingPath(hash));
  const view = tracking(page);
  await expect(view).toContainText(text.trackingHelpMany);
  const boxes = view.locator('[data-slot="tracking-shipment"]');
  await expect(boxes).toHaveCount(3);
  await expect(boxes.nth(1)).toContainText("Shipment 2 of 3");
  await expect(boxes.nth(1)).toContainText("HP-2");
  await expect(boxes.nth(2)).toContainText(text.noTracking);

  // Nothing to enter at a carrier: no sentence that asks for it.
  const bare = trackingHash(8303);
  await answerTracking(bare, [[]]);
  await page.goto(trackingPath(bare));
  await expect(tracking(page)).toContainText(text.noTracking);
  await expect(tracking(page)).not.toContainText("carrier's website");
});

test("a wrong link says so, whichever way it is wrong, and leads to the order lookup", async ({
  page,
}) => {
  const refused = trackingHash(8304);
  await refuseTracking(refused);
  for (const path of [trackingPath(refused), "/shipping/tracking/popup", trackingPath("a b")]) {
    const response = await page.goto(path);
    expect(response?.status()).toBe(200);
    await expect(tracking(page).getByRole("alert")).toHaveText(text.trackingInvalid);
  }
  await tracking(page).getByRole("link", { name: en.account.findGuestOrder }).click();
  await expect(page).toHaveURL(/\/sales\/guest\/view$/);
});

test("Magento not answering is not called a wrong link", async ({ page }) => {
  const hash = trackingHash(8305);
  await removeInjection("ShipmentTracking", { hash });
  await injectErrors("ShipmentTracking", { hash }, [{ message: "Internal server error" }], 5);
  const response = await page.goto(trackingPath(hash));
  expect(response?.status()).toBe(200);
  const view = tracking(page);
  await expect(view.getByRole("alert")).toHaveText(text.trackingUnavailable);
  await expect(view.getByRole("link")).toHaveCount(0);
});
