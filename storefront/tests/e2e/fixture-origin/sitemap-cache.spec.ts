import { expect, test } from "@playwright/test";

import { requestCount } from "../support/fixture-origin";

// Spec 02, section 9: a sitemap shard is a cached read of storefrontUrls, so a second request for it
// does not reach the origin. sitemap.spec.ts may have requested the shard already, in parallel.

test("a second request for the category sitemap is served from the cache", async ({ request }) => {
  const variables = { type: "CATEGORY", after: 0, size: 1000 };
  expect((await request.get("/sitemap/categories.xml")).status()).toBe(200);
  const first = await requestCount("StorefrontUrls", variables);
  expect(first).toBeGreaterThanOrEqual(1);
  expect((await request.get("/sitemap/categories.xml")).status()).toBe(200);
  expect(await requestCount("StorefrontUrls", variables)).toBe(first);
});
