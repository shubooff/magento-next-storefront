import { expect, test, type APIRequestContext } from "@playwright/test";

import { en } from "@/messages/en";

import { fixtures } from "../support/magento";

// Spec 02 checks 2, 4, 5, 9 and 10 through the proxy against local Magento, the broken rewrites of
// Shubo_E2eFixtures (a loop, rewrites to a path without an entity) and #110's second URLs. Checks 1
// and 3 are in stub-templates.spec.ts and redirects.spec.ts; check 8 in magento-down.spec.ts.

async function head(request: APIRequestContext, path: string) {
  const response = await request.get(path, { maxRedirects: 0, timeout: 15_000 });
  const location = response.headers().location;
  return {
    status: response.status(),
    location: location ? new URL(location, response.url()) : null,
    response,
  };
}

async function expectRedirect(
  request: APIRequestContext,
  from: string,
  status: number,
  to: string,
) {
  const { status: actual, location } = await head(request, from);
  expect(actual, from).toBe(status);
  expect(location ? location.pathname + location.search : null, from).toBe(to);
}

test("check 2: an unknown path is a 404 with the not-found page on the first request", async ({
  page,
}) => {
  const response = await page.goto(`/no-such-page-${Date.now()}`);
  expect(response?.status()).toBe(404);
  await expect(page.getByRole("heading", { level: 1, name: en.notFound.title })).toBeVisible();
});

test("check 4: case and a trailing slash are 301s to the lower-case path", async ({ request }) => {
  await expectRedirect(request, "/Women/Clothing/Dresses/", 301, "/women/clothing/dresses");
  await expectRedirect(request, "/E2E-Simple?ref=x", 301, "/e2e-simple?ref=x");
});

test("check 5: internal prefixes and the store code are 404s", async ({ request }) => {
  for (const path of ["/x-product/anything", "/x-category/anything", "/default/e2e-simple"]) {
    expect((await head(request, path)).status, path).toBe(404);
  }
});

test("check 9: an e-mail link path is not redirected", async ({ request }) => {
  // The page reads the token in the browser (spec 05 section 3), so any token renders it.
  const { status, location } = await head(request, "/customer/account/createPassword?token=x");
  expect(location).toBeNull();
  expect(status).toBe(200);
});

test("check 10: account, checkout and editor need their cookies", async ({ request }) => {
  await expectRedirect(request, "/account/orders", 302, "/sign-in?next=%2Faccount%2Forders");
  await expectRedirect(request, "/checkout", 302, "/cart");
  expect((await head(request, "/editor/cms-page/1")).status).toBe(404);
});

test("a rewrite loop is a 404, not a hang or a 500", async ({ request }) => {
  const started = Date.now();
  expect((await head(request, "/e2e-loop-a")).status).toBe(404);
  expect((await head(request, "/e2e-loop-b")).status).toBe(404);
  expect(Date.now() - started).toBeLessThan(10_000);
});

test("rewrites to a path without an entity end in a 404", async ({ request }) => {
  await expectRedirect(request, "/e2e-to-nowhere", 301, "/e2e-nowhere");
  expect((await head(request, "/e2e-nowhere")).status).toBe(404);
  expect((await head(request, "/e2e-alias-nowhere")).status).toBe(404);
});

test("a page has one public URL (#110)", async ({ request }) => {
  const { id } = await fixtures.product("E2E-SIMPLE");
  await expectRedirect(request, `/catalog/product/view/id/${id}`, 301, "/e2e-simple");
  await expectRedirect(request, "/e2e-alias-simple?ref=x", 301, "/e2e-simple?ref=x");
  await expectRedirect(request, "/home", 301, "/");
  expect((await head(request, "/no-route")).status).toBe(404);
});
