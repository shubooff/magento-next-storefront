import { expect, test } from "@playwright/test";

import { requiredTestEnv, testEnv } from "../support/env";
import { graphqlGet, graphqlGetResponse } from "../support/magento";

// Spec 08 check 5 (#258) against local Magento: edge refuses `/graphql` without the origin secret,
// also for a query Varnish has already cached, and `/media/` stays public. Edge checks the header
// before it passes anything to Varnish (magento/docker/edge/default.conf), so a cached answer is
// never served to a caller without it. Also belongs in P7-6's contract suite against staging.

const QUERY = `query E2eOriginSecret($sku: String!) {
  products(filter: { sku: { eq: $sku } }) { items { sku name } }
}`;
const VARIABLES = { sku: "E2E-SIMPLE" };

function cachedUrl(): string {
  const url = new URL(requiredTestEnv("MAGENTO_GRAPHQL_URL"));
  url.searchParams.set("query", QUERY);
  url.searchParams.set("variables", JSON.stringify(VARIABLES));
  return url.toString();
}

function headers(secret?: string): Record<string, string> {
  const headers: Record<string, string> = {
    Store: "default",
    "Content-Currency": testEnv("STORE_CURRENCY", "USD"),
  };
  if (secret !== undefined) headers["X-Origin-Secret"] = secret;
  return headers;
}

test("a query Varnish has cached is refused without the origin secret", async () => {
  // Cached first: with the secret, a request answered as a Varnish hit.
  await expect(async () => {
    const response = await graphqlGetResponse(QUERY, VARIABLES);
    expect(response.status).toBe(200);
    expect(response.headers.get("x-magento-cache-debug")).toBe("HIT");
  }).toPass({ timeout: 20_000 });

  for (const secret of [undefined, "", "0".repeat(64), `${requiredTestEnv("ORIGIN_SECRET")}0`]) {
    const response = await fetch(cachedUrl(), { headers: headers(secret) });
    expect(response.status, `secret ${secret === undefined ? "absent" : "wrong"}`).toBe(403);
    expect(response.headers.get("x-magento-cache-debug")).toBeNull();
    expect(await response.text()).not.toContain("E2E-SIMPLE");
  }

  // The same URL with the secret is still answered from Varnish. Retried like the first, because
  // the cache bridge purges Varnish again a few seconds after any save of E2E-SIMPLE.
  await expect(async () => {
    const response = await graphqlGetResponse(QUERY, VARIABLES);
    expect(response.headers.get("x-magento-cache-debug")).toBe("HIT");
  }).toPass({ timeout: 20_000 });
});

test("a POST to /graphql is refused without the origin secret", async () => {
  const response = await fetch(requiredTestEnv("MAGENTO_GRAPHQL_URL"), {
    method: "POST",
    headers: { ...headers(), "Content-Type": "application/json" },
    body: JSON.stringify({ query: QUERY, variables: VARIABLES }),
  });
  expect(response.status).toBe(403);
});

test("/media/ stays public", async () => {
  // A demo catalogue image (the fixtures have only the placeholder, under /static/), as
  // product-page.spec.ts reads the same product.
  const { products } = await graphqlGet<{
    products: { items: { small_image: { url: string } | null }[] };
  }>(`query E2eMediaImage { products(filter: { url_key: { eq: "leather-tote" } }) {
    items { small_image { url } } } }`);
  const image = products.items[0]?.small_image?.url;
  expect(image && new URL(image).pathname, "leather-tote's image").toMatch(/^\/media\//);
  const response = await fetch(image!, { headers: headers() });
  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toMatch(/^image\//);
});
