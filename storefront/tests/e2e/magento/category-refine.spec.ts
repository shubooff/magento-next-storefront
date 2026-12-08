import { expect, test } from "@playwright/test";

// Refine-view cases that need live Magento: price ranges on their boundaries. A page beyond the
// last is in `../page-range.spec.ts`, in both projects (#209).

test("a product priced on a range's upper bound is in one price range only", async ({ page }) => {
  // E2E-PAGE-NN costs 10 + NN, so E2E-PAGE-10 costs exactly 20.00: Magento's bucket 20-30 counts it.
  const skus = async (url: string) => {
    await page.goto(url);
    return page
      .locator('[data-slot="product-grid"] [data-slot="product-card"]')
      .evaluateAll((cards) => cards.map((card) => card.getAttribute("data-sku")));
  };
  const low = await skus("/e2e/paging?price=10-20");
  const high = await skus("/e2e/paging?price=20-30");
  expect(low).not.toContain("E2E-PAGE-10");
  expect(high).toContain("E2E-PAGE-10");
  expect(low).toHaveLength(9);
  expect(high).toHaveLength(10);
});
