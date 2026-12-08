import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

// Bundle, grouped, downloadable and virtual products' option components (P2-12; spec 03, section
// 4.1), in both projects. The demo catalogue holds the cases (spec 08, section 7.2): the Weekend
// Capsule Set (W-BND-01: a select, a radio, a checkbox item with a quantity the shopper sets, a
// multi-select whose Arc Earrings are sold out; dynamic price), the Gentleman's Gift Box (M-BND-01,
// fixed price, one selection at +$2.00), the Sock Trio (grouped), the Chore Jacket Sewing Pattern
// (links bought separately, two samples) and the Wrap Dress Sewing Pattern (one link). Locators take
// only visible elements: while the response streams, React keeps a boundary's content hidden beside
// its fallback until it swaps them.

const QUANTITY_BUNDLE = en.product.quantityInvalidBundle.replace("{max}", "10,000");
const QUANTITY_GROUPED = en.product.quantityInvalidGrouped.replace("{max}", "10,000");

const box = (page: Page) => page.locator('[data-slot="buy-box"]:visible');
const button = (page: Page) => box(page).locator('[data-slot="add-to-cart"]');
const status = (page: Page) => box(page).locator('[data-slot="stock-status"]');
const form = (page: Page) => page.locator('[data-slot="product-options"]:visible');
const item = (page: Page, title: string) =>
  form(page)
    .locator('[data-slot="bundle-item"]')
    .filter({
      has: page.locator("legend", { hasText: title }),
    });

/**
 * The options' checkboxes are the design system's `nl-check` (D-121): the native input visually
 * hidden, its box drawn beside it. Playwright does not act on a 1 px clipped input, so it checks
 * them with `force`: the click lands on the label, as a shopper's does, and `check()` still
 * confirms the checked state.
 */
const CHOICE = { force: true } as const;

/** Retries an action until the page has hydrated and it takes effect. */
async function once(action: () => Promise<void>, check: () => Promise<void>) {
  await expect(async () => {
    await action();
    await check();
  }).toPass();
}

test("a bundle offers each item as Magento defines it, starting from its defaults", async ({
  page,
}) => {
  await page.goto("/weekend-capsule-set");
  await expect(page.locator('[data-slot="product"]')).toHaveAttribute("data-type", "bundle");
  // The range Magento returns, from–to.
  await expect(page.locator('[data-slot="product-price"]:visible')).toContainText(
    /\$84\.40 – \$422\.00/,
  );
  for (const [title, input] of [
    ["Bag", "select"],
    ["Tee", "radio"],
    ["Socks", "checkbox"],
    ["Jewellery", "multi"],
  ] as const) {
    await expect(item(page, title)).toHaveAttribute("data-input", input);
  }
  // Every required item has a default in the demo catalogue, so the box is ready at once (the
  // missing-choice state is covered by unit tests, tests/unit/product-types.test.tsx).
  const bag = item(page, "Bag").locator("select");
  await expect(bag.locator("option:checked")).toHaveText("Leather Tote");
  await expect(item(page, "Tee").getByLabel("Capsule Tee, white")).toBeChecked();
  await expect(status(page)).toHaveText(en.product.inStock);
  await expect(button(page)).toBeEnabled();

  await once(
    () => bag.selectOption({ label: "Canvas Weekender" }).then(() => undefined),
    () => expect(bag.locator("option:checked")).toHaveText("Canvas Weekender", { timeout: 1000 }),
  );
  await expect(button(page)).toBeEnabled();

  // A quantity the shopper sets appears once the selection is chosen, starting at Magento's.
  const socks = item(page, "Socks");
  await socks.getByLabel("Merino Hiking Socks").check(CHOICE);
  const quantity = socks.getByLabel(en.product.quantityOf.replace("{name}", "Merino Hiking Socks"));
  await expect(quantity).toHaveValue("2");
  await quantity.fill("0");
  await expect(status(page)).toHaveText(QUANTITY_BUNDLE);
  await expect(button(page)).toBeDisabled();
  await quantity.fill("3");
  await expect(button(page)).toBeEnabled();

  // A sold-out selection says so and can be chosen, and then the bundle is sold out.
  const earrings = item(page, "Jewellery").locator('[data-slot="option-value"]', {
    hasText: "Arc Earrings",
  });
  await expect(earrings).toHaveAttribute("data-state", "sold-out");
  await expect(earrings).toContainText(en.product.soldOut);
  await earrings.getByRole("checkbox").check(CHOICE);
  await expect(box(page)).toHaveAttribute("data-stock", "sold-out");
  await expect(button(page)).toBeDisabled();
  await earrings.getByRole("checkbox").uncheck(CHOICE);
  await item(page, "Jewellery").getByLabel("Signet Ring").check(CHOICE);
  await expect(button(page)).toBeEnabled();
});

test("a fixed-price bundle lists each selection's price as Magento gives it", async ({ page }) => {
  await page.goto("/gentleman-s-gift-box");
  const socks = item(page, "Socks").locator("select");
  await expect(socks.locator("option", { hasText: "Striped Crew Socks, +$2.00" })).toHaveCount(1);
  await once(
    () => socks.selectOption({ label: "Striped Crew Socks, +$2.00" }).then(() => undefined),
    () => expect(button(page)).toBeEnabled({ timeout: 1000 }),
  );
  // The bundle's own price stays Magento's range: nothing is added up.
  await expect(page.locator('[data-slot="product-price"]:visible')).toContainText(
    /\$59\.00 – \$61\.00/,
  );
});

test("a grouped product lists its children with their own prices and quantities", async ({
  page,
}) => {
  await page.goto("/sock-trio");
  await expect(page.locator('[data-slot="product"]')).toHaveAttribute("data-type", "grouped");
  const children = form(page).locator('[data-slot="grouped-child"]');
  await expect(children).toHaveCount(3);
  await expect(children.first()).toContainText("Merino Hiking Socks");
  await expect(children.first().locator('[data-slot="option-price"]')).toContainText("$18.00");
  await expect(page.locator('[data-slot="product-price"]:visible')).toContainText(
    en.product.priceFrom,
  );
  // Magento's default quantities (1 each) make the box ready.
  await expect(status(page)).toHaveText(en.product.inStock);
  await expect(button(page)).toBeEnabled();

  const fields = children.locator('[data-slot="quantity"]');
  await once(
    async () => {
      for (const field of await fields.all()) await field.fill("0");
    },
    () => expect(status(page)).toHaveText(en.product.chooseQuantity, { timeout: 1000 }),
  );
  await expect(button(page)).toBeDisabled();
  await fields.nth(1).fill("2");
  await expect(button(page)).toBeEnabled();
  await fields.nth(2).fill("1.5");
  await expect(status(page)).toHaveText(QUANTITY_GROUPED);
  await expect(button(page)).toBeDisabled();
});

test("a downloadable product with links bought separately asks for one", async ({ page }) => {
  await page.goto("/chore-jacket-sewing-pattern");
  await expect(page.locator('[data-slot="product"]')).toHaveAttribute("data-type", "downloadable");
  const links = form(page).getByRole("checkbox");
  await expect(links).toHaveCount(3);
  await expect(form(page).locator("legend")).toHaveText("Sizes");
  await expect(form(page).locator('[data-slot="option-value"]').first()).toContainText(
    "Size S+$12.00",
  );
  await expect(form(page).locator('[data-slot="downloadable-samples"] li')).toHaveText([
    "Instructions preview",
    "Fabric guide",
  ]);
  await expect(status(page)).toHaveText(en.product.chooseLinks);
  await expect(button(page)).toBeDisabled();
  await once(
    () =>
      form(page)
        .getByLabel(/Size M/)
        .check(CHOICE),
    () => expect(button(page)).toBeEnabled({ timeout: 1000 }),
  );
  await form(page)
    .getByLabel(/Size M/)
    .uncheck(CHOICE);
  await expect(button(page)).toBeDisabled();
});

test("a downloadable product whose links come together lists them", async ({ page }) => {
  await page.goto("/wrap-dress-sewing-pattern");
  await expect(form(page).locator('[data-slot="downloadable-links"] li')).toHaveText([
    "Pattern, all sizes",
  ]);
  await expect(form(page).getByRole("checkbox")).toHaveCount(0);
  await expect(button(page)).toBeEnabled();
});

test("a virtual product has a buy box like a simple product", async ({ page }) => {
  await page.goto("/alterations-service");
  await expect(page.locator('[data-slot="product"]')).toHaveAttribute("data-type", "virtual");
  await expect(page.locator('[data-slot="not-available-online"]')).toHaveCount(0);
  await expect(status(page)).toHaveText(en.product.inStock);
  await expect(button(page)).toBeEnabled();
});
