import { expect, test } from "@playwright/test";

import { controlRequest, fixtures, graphqlGet, graphqlGetResponse } from "../support/magento";

// Shubo_E2eFixtures' control routes (spec 10 section 1) against local Magento: the token guard, and a
// price change that reaches a GraphQL read through Varnish, which Magento purges on the save (spec 08
// check 2: a hit on the second request, a miss after the change).

const PRICE = `query E2ePrice($sku: String!) {
  products(filter: { sku: { eq: $sku } }) {
    items { sku price_range { minimum_price { final_price { value } } } }
  }
}`;

type PriceResult = {
  products: { items: { price_range: { minimum_price: { final_price: { value: number } } } }[] };
};

async function graphqlPrice(sku: string): Promise<number | undefined> {
  const data = await graphqlGet<PriceResult>(PRICE, { sku });
  return data.products.items[0]?.price_range.minimum_price.final_price.value;
}

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  await fixtures.reset();
});

test("a control route refuses a missing or wrong token", async () => {
  expect((await controlRequest("GET", "products/E2E-SIMPLE", undefined, null)).status).toBe(401);
  expect(
    (await controlRequest("GET", "products/E2E-SIMPLE", undefined, "x".repeat(64))).status,
  ).toBe(401);
});

test("a control route refuses a product that is not a fixture", async () => {
  expect((await controlRequest("GET", "products/W-DRS-01")).status).toBe(404);
});

/** Varnish's verdict on a request of the price query: HIT, MISS or UNCACHEABLE. */
async function priceCache(sku: string): Promise<string | null> {
  const response = await graphqlGetResponse(PRICE, { sku });
  expect(response.status).toBe(200);
  return response.headers.get("x-magento-cache-debug");
}

test("a price change is visible through Varnish, and reset puts it back", async () => {
  await fixtures.reset();
  expect(await graphqlPrice("E2E-SIMPLE")).toBe(25);
  // Spec 08 check 2: a hit on the second request. Retried, because the cache bridge purges Varnish
  // again for the reset's tags a few seconds later (spec 08 section 4.3), which may come between.
  await expect(async () => {
    await priceCache("E2E-SIMPLE");
    expect(await priceCache("E2E-SIMPLE")).toBe("HIT");
  }).toPass({ timeout: 30_000 });
  const changed = await fixtures.setPrice("E2E-SIMPLE", 21.5);
  expect(changed.price).toBe(21.5);
  // ... and a miss after the price changes: Magento purged the answer on the save.
  expect(await priceCache("E2E-SIMPLE")).toBe("MISS");
  expect(await graphqlPrice("E2E-SIMPLE")).toBe(21.5);
  expect(await fixtures.reset()).toEqual(["E2E-SIMPLE"]);
  expect(await graphqlPrice("E2E-SIMPLE")).toBe(25);
});

test("stock changes and the cache bridge's status are readable", async () => {
  const soldOut = await fixtures.setStock("E2E-PAGE-50", 0);
  expect(soldOut.is_in_stock).toBe(false);
  expect((await fixtures.product("E2E-PAGE-50")).qty).toBe(0);
  const bridge = await fixtures.cacheBridge();
  expect(bridge.enabled).toBe(true);
  expect(bridge.targets.map((t) => t.code)).toContain("primary");
});
