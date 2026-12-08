import { expect, test } from "@playwright/test";

import { fixtures, graphqlGetResponse } from "../support/magento";

// #234 (D-107): Varnish never caches a GraphQL answer that carries errors[]. Shubo_E2eFixtures' test-only
// fault makes `products(search: "e2e-graphql-fault")` throw, so this query answers 200 with "Internal server
// error" and the category beside it, a partial answer as in the incident. Varnish's X-Magento-Cache-Debug
// header says whether an answer came from its cache.

type Answer = { cache: string | null; errors: number; products: unknown };

async function ask(query: string): Promise<Answer> {
  const response = await graphqlGetResponse(query);
  expect(response.status).toBe(200);
  const body = (await response.json()) as {
    data?: { products?: unknown };
    errors?: unknown[];
  };
  return {
    cache: response.headers.get("x-magento-cache-debug"),
    errors: body.errors?.length ?? 0,
    products: body.data?.products ?? null,
  };
}

test.describe.configure({ mode: "serial" });
test.afterAll(async () => {
  await fixtures.graphqlFault(false);
});

test("an answer with errors is not cached, and the same query is cached once it succeeds", async () => {
  // A comment keeps the URL, and so Varnish's object, this run's own.
  const query = `# ${Date.now()}-${Math.random().toString(36).slice(2)}
query E2eFault {
  categoryList(filters: { url_path: { eq: "e2e" } }) { uid }
  products(search: "e2e-graphql-fault") { total_count }
}`;

  expect(await fixtures.graphqlFault(true)).toBe(true);
  const first = await ask(query);
  expect(first.errors).toBeGreaterThan(0);
  expect(first.products).toBeNull();
  const second = await ask(query);
  expect(second.errors).toBeGreaterThan(0);
  expect(second.cache).not.toBe("HIT");

  expect(await fixtures.graphqlFault(false)).toBe(false);
  const healed = await ask(query);
  expect(healed).toMatchObject({ errors: 0, cache: "MISS" });
  expect(healed.products).toMatchObject({ total_count: expect.any(Number) });
  expect((await ask(query)).cache).toBe("HIT");
});
