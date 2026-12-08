import { instant } from "@next/playwright";
import { expect, test } from "@playwright/test";
import type { Locator, Page, Request } from "@playwright/test";

// The Link wrapper's prefetching (spec 02, section 7; roadmap P1-9). Inside instant(), a client
// navigation shows only what was prefetched: the destination's App Shell (heading and skeleton)
// after a shell prefetch, and also its URL-dependent detail after a full one. Clicks are
// dispatched, not performed with the mouse, so the click itself does not hover the link.
//
// Before asserting a full prefetch, a test waits for that link's own request for the page segment:
// the per-link prefetch. (Waiting for network idle is not enough: the upgraded prefetch is queued
// by the router and can start after the network has been quiet for a while.) The header is
// Next.js 16.4's segment-prefetch protocol; the shell is shared by every link to the route.
//
// Every destination is requested once first. A URL that was never rendered answers its first
// per-link prefetch with the shell only (x-nextjs-cache: MISS) while Next.js renders it, so on a
// cold URL a full prefetch would look like a shell prefetch and the shell-only test would prove
// nothing. Instant navigation assumes warm caches (Next.js's instant-navigation guide).

const SOURCE = "/default/e2e/links.test";

function itemLink(page: Page, item: number): Locator {
  return page.getByRole("link", { name: `Item ${item}`, exact: true });
}

function isFullPrefetch(request: Request, item: number): boolean {
  const segment = request.headers()["next-router-segment-prefetch"] ?? "";
  const { pathname } = new URL(request.url());
  return pathname === `/default/e2e/item/${item}.test` && segment.endsWith("/__PAGE__");
}

function fullPrefetchOf(page: Page, item: number) {
  return page.waitForResponse((response) => isFullPrefetch(response.request(), item));
}

const ITEMS = Array.from({ length: 15 }, (_, index) => index + 1);

test.beforeEach(async ({ request }) => {
  for (const item of ITEMS) {
    const response = await request.get(`/default/e2e/item/${item}.test`);
    expect(response.ok()).toBe(true);
  }
});

async function openSource(page: Page) {
  await page.goto(SOURCE);
  await page.waitForLoadState("networkidle");
}

async function expectPrefetch(page: Page, item: number, expected: "shell" | "full") {
  await instant(page, async () => {
    await itemLink(page, item).dispatchEvent("click");
    await page.waitForURL((url) => url.pathname === `/default/e2e/item/${item}.test`);
    await expect(page.getByRole("heading", { name: "Item page" })).toBeVisible();
    if (expected === "full") {
      await expect(page.getByTestId("detail")).toHaveText(`Detail ${item}.test`);
    } else {
      await expect(page.getByTestId("detail-skeleton")).toBeAttached();
      await expect(page.getByTestId("detail")).toHaveCount(0);
    }
  });
  await expect(page.getByTestId("detail")).toHaveText(`Detail ${item}.test`);
}

test("a link in the first row is prefetched fully", async ({ page }) => {
  const prefetched = fullPrefetchOf(page, 2);
  await openSource(page);
  await prefetched;
  await expectPrefetch(page, 2, "full");
});

test("a link outside the first row gets only the shell prefetch", async ({ page }) => {
  const fullPrefetches: string[] = [];
  page.on("request", (request) => {
    if (isFullPrefetch(request, 6)) fullPrefetches.push(request.url());
  });
  await openSource(page);
  await expect(itemLink(page, 6)).toBeInViewport();
  expect(fullPrefetches).toEqual([]);
  await expectPrefetch(page, 6, "shell");
});

test("hovering a link upgrades it to a full prefetch", async ({ page }) => {
  await openSource(page);
  const prefetched = fullPrefetchOf(page, 6);
  await itemLink(page, 6).hover();
  await prefetched;
  await expectPrefetch(page, 6, "full");
});

test("focusing a link upgrades it to a full prefetch", async ({ page }) => {
  await openSource(page);
  const prefetched = fullPrefetchOf(page, 7);
  await itemLink(page, 7).focus();
  await prefetched;
  await expectPrefetch(page, 7, "full");
});

test.describe("on a touch screen", () => {
  test.use({ hasTouch: true });

  test("touching a link upgrades it to a full prefetch", async ({ page }) => {
    await openSource(page);
    const prefetched = fullPrefetchOf(page, 8);
    await itemLink(page, 8).dispatchEvent("touchstart");
    await prefetched;
    await expectPrefetch(page, 8, "full");
  });
});

test("a link in the viewport when scrolling stops is prefetched fully", async ({ page }) => {
  await openSource(page);
  await expect(itemLink(page, 10)).not.toBeInViewport();
  const prefetched = fullPrefetchOf(page, 10);
  await itemLink(page, 10).scrollIntoViewIfNeeded();
  await prefetched;
  await expectPrefetch(page, 10, "full");
});

test("a hidden link in the viewport is not upgraded when scrolling stops", async ({ page }) => {
  const hiddenFullPrefetches: string[] = [];
  page.on("request", (request) => {
    if (isFullPrefetch(request, 13)) hiddenFullPrefetches.push(request.url());
  });
  await openSource(page);
  // The same scroll settles for the visible links of the row; once theirs are done, a full
  // prefetch of the hidden link would have been queued too.
  const visibleSiblings = Promise.all([9, 10, 11, 12].map((item) => fullPrefetchOf(page, item)));
  await itemLink(page, 12).scrollIntoViewIfNeeded();
  await visibleSiblings;
  await page.waitForTimeout(1000);
  expect(hiddenFullPrefetches).toEqual([]);
});

test("a hover link sends no prefetch in view, and a full one once hovered", async ({ page }) => {
  const requests: string[] = [];
  page.on("request", (request) => {
    if (new URL(request.url()).pathname === "/default/e2e/item/14.test") {
      requests.push(request.headers()["next-router-segment-prefetch"] ?? "navigation");
    }
  });
  await openSource(page);
  await expect(itemLink(page, 14)).toBeInViewport();
  // The other rows' prefetches have settled with the network; none of them was for item 14.
  await page.waitForTimeout(1000);
  expect(requests).toEqual([]);
  const prefetched = fullPrefetchOf(page, 14);
  await itemLink(page, 14).hover();
  await prefetched;
  await expectPrefetch(page, 14, "full");
});
