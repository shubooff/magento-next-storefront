import { expect, test } from "@playwright/test";

// A BrandStrip link (#227; spec 04, section 4.4; D-106) leads to the search for the brand's name,
// filtered to the brand, against local Magento's demo catalogue (its `brand` is searchable and
// filterable in search). Magento only: the fixture origin holds no recording of that search.

test("a brand's link shows its search, filtered to the brand", async ({ page }) => {
  await page.goto("/default/e2e/cms-acceptance.test");
  const strip = page.locator('[data-block="brand-strip"]');
  const link = strip.getByRole("list").getByRole("link", { name: "Atelier Vale" });
  const href = await link.getAttribute("href");
  expect(href).toMatch(/^\/search\?q=Atelier%20Vale&brand=\d+$/);
  await page.goto(href!);
  await expect(page.locator('[data-slot="filter-chip"]')).toHaveCount(1);
  await expect(page.locator('[data-slot="filter-chip"]')).toContainText("Atelier Vale");
  await expect(page.locator('[data-slot="product-card"]').first()).toBeVisible();
});
