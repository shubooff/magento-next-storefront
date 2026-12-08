import { expect, test } from "@playwright/test";

// Spec 02 check 3 with Shubo_E2eFixtures' custom rewrites (spec 10 section 2): the proxy answers
// Magento's redirect code with the product's URL, keeps the query, and the browser lands on the
// product.

const rewrites = [
  { from: "/e2e-old-simple", status: 301 },
  { from: "/e2e-moved-simple", status: 302 },
];

for (const { from, status } of rewrites) {
  test(`${from} redirects with ${status} to the product`, async ({ page, request }) => {
    const response = await request.get(`${from}?ref=e2e`, { maxRedirects: 0 });
    expect(response.status()).toBe(status);
    const location = new URL(response.headers().location ?? "", response.url());
    expect(location.pathname).toBe("/e2e-simple");
    expect(location.searchParams.get("ref")).toBe("e2e");

    await page.goto(`${from}?ref=e2e`);
    expect(new URL(page.url()).pathname).toBe("/e2e-simple");
    await expect(page.getByRole("heading", { level: 1, name: "E2E Simple" })).toBeVisible();
  });
}
