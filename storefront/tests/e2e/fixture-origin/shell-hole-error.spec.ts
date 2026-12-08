import { expect, test } from "@playwright/test";

import { injectError, removeInjection, requestCount } from "../support/fixture-origin";
import { readStaticShell } from "../support/static-shell";

// #189, against `next build && next start` with the fixture origin: a hole of the product page's
// static shell whose cached read answers errors[]. The first request is served the generic shell
// and its background prerender of the product's shell fails on that read; every later request (and
// a crawler's blocking render) prerendered the page again and answered 500. Each test uses its own
// fixture product, one that no other test opens or shows: a product card on screen prefetches its
// page, which caches the hole's read before this test can make it fail (as for 25 and 27 in CI).

const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

const CASES = [
  { hole: "rails", path: "/e2e-page-29", name: "E2E Paging 29", operation: "ProductRails" },
  { hole: "price", path: "/e2e-page-31", name: "E2E Paging 31", operation: "ProductPrices" },
] as const;

for (const { hole, path, name, operation } of CASES) {
  test(`the product page answers 200 while its ${hole} hole's read fails`, async ({
    page,
    request,
  }) => {
    const variables = { sku: name.replace("E2E Paging ", "E2E-PAGE-") };
    await injectError(operation, variables, 100);
    try {
      for (let i = 0; i < 4; i++) expect((await request.get(path)).status()).toBe(200);
      // The read really reached the origin, so the hole really failed.
      expect(await requestCount(operation, variables)).toBeGreaterThanOrEqual(1);
      const bot = await request.get(path, { headers: { "user-agent": GOOGLEBOT } });
      expect(bot.status()).toBe(200);

      // The shell has the product; the failing hole is left to request time.
      const shell = await readStaticShell(request, path);
      expect(shell.html).toContain(name);

      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1, name })).toBeVisible();
      await expect(page.locator('[data-region-error="error"]')).toBeVisible();
    } finally {
      await removeInjection(operation, variables);
    }
  });
}
