import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { fixtures } from "../support/magento";

// Spec 01 check 3 (Phase 1's exit, #258) against local Magento: a save in Magento changes the cached
// product page within seconds, through the real cache bridge (Shubo_NextCache's cron worker, signed,
// to this server's /api/revalidate), and a second save during the refresh gives no error page.
//
// The bridge's primary target is `http://shop.test:3000/api/revalidate`; this server listens on a
// free port, so the spec points the target at that port for its duration (the control route
// `cache-bridge/port`, which changes only the port and lapses after ten minutes) and puts it back.
// One Magento has one bridge: a run in another worktree that holds it makes this one wait (the
// route is compare-and-set). The project runs one worker (playwright.config.ts), so no other spec
// of this run changes the fixtures meanwhile.
// The worker runs about 50 s of every minute (cron) with a 2 s batching window, so a save usually
// arrives in 2–14 s; the timeout leaves room for a cron start that comes late.

const SKU = "E2E-SIMPLE";
const PATH = "/e2e-simple";
const ARRIVES_WITHIN_MS = 45_000;

test.describe.configure({ mode: "serial" });

function price(page: Page) {
  return page.locator('[data-slot="product-price"]').first();
}

/** Loads the product page and asserts it is the product, not an error or unavailable view. */
async function load(page: Page): Promise<string> {
  const response = await page.goto(PATH);
  expect(response?.status()).toBe(200);
  await expect(page.getByRole("heading", { level: 1, name: "E2E Simple" })).toBeVisible();
  for (const text of [
    en.error.title,
    en.error.region,
    en.unavailable.title,
    en.unavailable.region,
  ]) {
    await expect(page.getByText(text, { exact: true })).toHaveCount(0);
  }
  return (await price(page).textContent()) ?? "";
}

/** Reloads until the page shows `text`, every load a product page; returns how long that took. */
async function until(page: Page, text: string, since: number): Promise<number> {
  await expect(async () => {
    expect(await load(page)).toContain(text);
  }).toPass({ timeout: ARRIVES_WITHIN_MS, intervals: [500] });
  return Date.now() - since;
}

/**
 * Waits until the bridge has nothing pending fan-out (the batching window's rows included) and
 * nothing queued for any target; returns the primary target's last success then.
 */
async function bridgeIdle(): Promise<string | undefined> {
  let lastSuccess: string | undefined;
  await expect(async () => {
    const status = await fixtures.cacheBridge();
    expect(status.pending).toBe(0);
    for (const target of status.targets) expect(target.queued).toBe(0);
    lastSuccess = status.targets.find((t) => t.code === "primary")?.last_success;
  }).toPass({ timeout: ARRIVES_WITHIN_MS, intervals: [250] });
  return lastSuccess;
}

let port = 0;

test.beforeAll(async ({ baseURL }) => {
  // Another worktree's run of this spec holds the bridge for at most about two minutes.
  test.setTimeout(240_000);
  port = Number(new URL(baseURL!).port);
  await expect(async () => {
    expect(await fixtures.cacheBridgePort(port, 0)).toBe(port);
  }).toPass({ timeout: 200_000, intervals: [5_000] });
  const bridge = await fixtures.cacheBridge();
  expect(bridge.enabled).toBe(true);
  expect(bridge.targets.map((t) => t.code)).toContain("primary");
});

test.afterAll(async () => {
  if (port === 0) return;
  // The reset's tags still reach this server, so later specs see the fixture's own price.
  try {
    if ((await fixtures.reset()).length > 0) await bridgeIdle();
  } finally {
    await fixtures.cacheBridgePort(0, port);
  }
});

test("a save in Magento reaches the cached product page within seconds", async ({ page }) => {
  test.setTimeout(120_000);
  await fixtures.reset();
  await bridgeIdle();
  // Cached (and warm) at the fixture's price first.
  await until(page, "$25.00", Date.now());

  const saved = Date.now();
  expect((await fixtures.setPrice(SKU, 21.5)).price).toBe(21.5);
  const took = await until(page, "$21.50", saved);
  test.info().annotations.push({ type: "save to page", description: `${took} ms` });
});

test("a second save during the refresh gives no error page", async ({ page }) => {
  test.setTimeout(120_000);
  // Nothing in flight first, so the next delivery is this save's (its tags are in the outbox when
  // the save returns; the batching window holds them at least 2 s, so the delivery's second differs).
  const before = await bridgeIdle();
  const saved = Date.now();
  await fixtures.setPrice(SKU, 22.75);
  // Delivered: the primary target's last success moved on and nothing is pending or queued. The
  // page's entries are being refreshed now; save again at once and load the page meanwhile.
  await expect(async () => {
    const status = await fixtures.cacheBridge();
    const primary = status.targets.find((t) => t.code === "primary");
    expect(primary?.last_success).not.toBe(before);
    expect(status.pending).toBe(0);
    expect(primary?.queued).toBe(0);
  }).toPass({ timeout: ARRIVES_WITHIN_MS, intervals: [250] });
  await fixtures.setPrice(SKU, 23.4);
  await load(page);
  const took = await until(page, "$23.40", saved);
  test.info().annotations.push({ type: "two saves to page", description: `${took} ms` });
});
