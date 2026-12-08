import { expect, test } from "@playwright/test";

import { injectError, requestCount } from "../support/fixture-origin";

// Spec 01 check 2, against `next build && next start` with the fixture origin: a cached document is
// requested once for two page loads, and a response with errors[] is not cached. Each test uses its
// own fixture product, so its cache entries are cold and the counts are its own: one that no
// listing test with the bundle puts on screen, because a product card on screen prefetches its
// page (and so caches its Product document). The paging category's tests show the even products,
// 1-28 and 50 (tests/e2e/category-refine.spec.ts).

test("requesting the same page twice asks the origin once for its cached document", async ({
  page,
}) => {
  const variables = { urlKey: "e2e-page-47" };
  await page.goto("/e2e-page-47");
  await expect(page.getByRole("heading", { level: 1, name: "E2E Paging 47" })).toBeVisible();
  await page.goto("/e2e-page-47");
  await expect(page.getByRole("heading", { level: 1, name: "E2E Paging 47" })).toBeVisible();
  expect(await requestCount("Product", variables)).toBe(1);
  // The proxy's route cache: one `route` request for the two loads (spec 02 section 6; #129).
  expect(await requestCount("Route", { url: "e2e-page-47" })).toBe(1);
});

test("a response with errors[] is requested again on the next page load", async ({ page }) => {
  const variables = { urlKey: "e2e-page-49" };
  await injectError("Product", variables);
  await page.goto("/e2e-page-49");
  await expect(page.getByRole("heading", { level: 1, name: "E2E Paging 49" })).toHaveCount(0);
  const afterError = await requestCount("Product", variables);
  expect(afterError).toBeGreaterThanOrEqual(1);

  await page.goto("/e2e-page-49");
  await expect(page.getByRole("heading", { level: 1, name: "E2E Paging 49" })).toBeVisible();
  expect(await requestCount("Product", variables)).toBe(afterError + 1);
});
