import { expect, test } from "@playwright/test";

import { requestCount } from "../support/fixture-origin";

// Spec 03 check 7, the part a local server can show: a suggest query under three characters never
// reaches Magento. (The repeated query served from the CDN is checked on staging.) Other tests
// search at the same time, so requests are counted by their exact variables.

const variables = (search: string) => ({
  search,
  skus: [...new Set([search, search.toUpperCase()])],
  productCount: 6,
  categoryCount: 4,
});

test("a suggest query under three characters sends nothing to Magento", async ({ request }) => {
  for (const q of ["a", "ab", "%20ab%20"]) {
    const response = await request.get(`/api/search/suggest?q=${q}`);
    expect(response.status()).toBe(200);
    expect(response.headers()["cache-control"]).toBe("public, s-maxage=60");
  }
  for (const search of ["a", "ab"])
    expect(await requestCount("SearchSuggestions", variables(search))).toBe(0);

  const before = await requestCount("SearchSuggestions", variables("bundle"));
  await request.get("/api/search/suggest?q=Bundle");
  expect(await requestCount("SearchSuggestions", variables("bundle"))).toBe(before + 1);
});
