import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { setCartCookie } from "../support/cart";
import { hydrated } from "../support/hydration";
import { fixtures, recording } from "../support/magento";

// Each product type added to the cart from its own form (P5-8, #58; D-144), against the fixture
// origin's recordings: each test starts on its own empty cart of Shubo_E2eFixtures (a fixed masked ID,
// so the add's recording answers the same cart from run to run). While recording, these carts are
// emptied first, and only these: the cart spec beside it reads the others. The bundle's selection
// is picked by its label, never by a pinned uid.

test.beforeAll(async () => {
  if (recording()) {
    await fixtures.resetCarts([
      "e2e-cart-virtual",
      "e2e-cart-download",
      "e2e-cart-grouped",
      "e2e-cart-bundle",
    ]);
  }
});

const drawer = (page: Page) => page.locator('[data-slot="cart-drawer"]');
const announcement = (page: Page) => drawer(page).locator('[data-slot="cart-announcement"]');
const lines = (page: Page) => drawer(page).locator('[data-slot="cart-line"]');
const addButton = (page: Page) =>
  page.locator('[data-slot="buy-box"]:visible [data-slot="add-to-cart"]');
const form = (page: Page) => page.locator('[data-slot="product-options"]:visible');
const added = (name: string) => en.cart.added.replace("{product}", name);

/**
 * Chooses a bundle selection by its label. The design system's checkboxes and radios hide the native
 * input, whose own change the control does not see, so the click lands on the label's text.
 */
async function choose(page: Page, label: string) {
  await hydrated(form(page).getByLabel(label, { exact: true }));
  await form(page).getByText(label, { exact: true }).click();
  await expect(form(page).getByLabel(label, { exact: true })).toBeChecked();
}

async function add(page: Page) {
  await expect(addButton(page)).toBeEnabled();
  await addButton(page).click();
  await expect(announcement(page)).toBeVisible();
  await expect(drawer(page).locator('[data-slot="cart-line"][data-pending]')).toHaveCount(0);
}

test("a virtual product is added like a simple one", async ({ page, context }) => {
  await setCartCookie(context, "e2e-cart-virtual");
  await page.goto("/e2e-virtual");
  await add(page);
  await expect(announcement(page)).toHaveText(added("E2E Virtual"));
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("E2E Virtual");
  await expect(page.locator('[data-slot="cart-count"]')).toHaveText("1");
});

test("a downloadable product is added with its links", async ({ page, context }) => {
  await setCartCookie(context, "e2e-cart-download");
  await page.goto("/e2e-download");
  await add(page);
  await expect(announcement(page)).toHaveText(added("E2E Downloadable"));
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("E2E Downloadable");
});

test("a grouped product adds a line for each child above zero", async ({ page, context }) => {
  await setCartCookie(context, "e2e-cart-grouped");
  await page.goto("/e2e-grouped");
  const partB = form(page).getByRole("group", {
    name: en.product.quantityOf.replace("{name}", "E2E Part B"),
  });
  // Part A stays at its default of 1, Part B goes to 0.
  await expect(async () => {
    const down = partB.getByRole("button", { name: en.product.stepDown });
    while (await down.isEnabled()) await down.click();
    await expect(partB.getByRole("textbox")).toHaveValue("0", { timeout: 1000 });
  }).toPass();
  await add(page);
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("E2E Part A");
});

test("a bundle is added with the selection chosen, which Magento shows on the line", async ({
  page,
  context,
}) => {
  await setCartCookie(context, "e2e-cart-bundle");
  await page.goto("/e2e-bundle");
  await choose(page, "E2E Part B");
  await add(page);
  await expect(announcement(page)).toHaveText(added("E2E Bundle, E2E Part B"));
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("E2E Bundle");
  await expect(lines(page).first()).toContainText("E2E Part B");
});
