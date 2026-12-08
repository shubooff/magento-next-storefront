import { expect, test } from "@playwright/test";

// The product page (P2-4; spec 03, section 4) with Shubo_E2eFixtures' products, in both projects.

test("a bundle shows its options above the buy box", async ({ page }) => {
  await page.goto("/e2e-bundle");
  const product = page.locator('main[data-template="product"] [data-slot="product"]');
  await expect(product).toHaveAttribute("data-type", "bundle");
  await expect(page.getByRole("heading", { level: 1, name: "E2E Bundle" })).toBeVisible();
  await expect(product.locator('[data-slot="not-available-online"]')).toHaveCount(0);
  const part = product.locator('[data-slot="bundle-item"]:visible');
  await expect(part).toHaveAttribute("data-input", "radio");
  await expect(part.getByRole("radio")).toHaveCount(2);
  await expect(product.locator('[data-slot="product-price"]')).toContainText(/\$[\d,]+\.\d{2}/);
});

test("a product without related or upsell products shows no rails", async ({ page }) => {
  await page.goto("/e2e-simple");
  await expect(page.getByRole("heading", { level: 1, name: "E2E Simple" })).toBeVisible();
  await expect(page.locator('[data-slot="product-rail"]')).toHaveCount(0);
});
