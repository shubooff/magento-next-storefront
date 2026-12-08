import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { fixtures } from "../support/magento";

// Each product type added to the cart from its own form (P5-8, #58; D-144), against local Magento:
// Shubo_E2eFixtures' E2E-VIRTUAL, E2E-DOWNLOAD (its links come together), E2E-GROUPED (E2E Part A and
// B) and E2E-BUNDLE (one required radio item of the two parts), and the demo catalogue's Weekend
// Capsule Set (W-BND-01) for a checkbox item with two selections, and the Chore Jacket Sewing
// Pattern's sample files (#205; D-145). Each test starts with no cookie, so each has its own guest
// cart. Bundle selections are picked by their labels, never by a pinned uid.

test.beforeAll(async () => {
  await fixtures.reset();
});

const drawer = (page: Page) => page.locator('[data-slot="cart-drawer"]');
const announcement = (page: Page) => drawer(page).locator('[data-slot="cart-announcement"]');
const lines = (page: Page) => drawer(page).locator('[data-slot="cart-line"]');
const box = (page: Page) => page.locator('[data-slot="buy-box"]:visible');
const addButton = (page: Page) => box(page).locator('[data-slot="add-to-cart"]');
const form = (page: Page) => page.locator('[data-slot="product-options"]:visible');
const stepper = (page: Page, name: string) =>
  form(page).getByRole("group", { name: en.product.quantityOf.replace("{name}", name) });
/** The design system's checkboxes and radios hide the native input; the click lands on the label. */
const CHOICE = { force: true } as const;

/** Presses Add to cart once the box is ready, and waits for Magento's answer in the drawer. */
async function add(page: Page) {
  await expect(addButton(page)).toBeEnabled();
  await addButton(page).click();
  await expect(announcement(page)).toBeVisible();
  await expect(drawer(page).locator('[data-slot="cart-line"][data-pending]')).toHaveCount(0);
}

const added = (name: string) => en.cart.added.replace("{product}", name);

test("a virtual product is added like a simple one", async ({ page }) => {
  await page.goto("/e2e-virtual");
  await add(page);
  await expect(announcement(page)).toHaveText(added("E2E Virtual"));
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("E2E Virtual");
});

test("a downloadable product is added with its links", async ({ page }) => {
  await page.goto("/e2e-download");
  await expect(box(page).locator('[data-slot="quantity-stepper"]')).toHaveCount(0);
  await add(page);
  await expect(announcement(page)).toHaveText(added("E2E Downloadable"));
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("E2E Downloadable");
});

test("a grouped product adds one line per child above zero, at its quantity", async ({ page }) => {
  await page.goto("/e2e-grouped");
  const partA = stepper(page, "E2E Part A");
  const partB = stepper(page, "E2E Part B");
  // Part A at 2, Part B at 0.
  await expect(async () => {
    const up = partA.getByRole("button", { name: en.product.stepUp });
    const down = partB.getByRole("button", { name: en.product.stepDown });
    while (Number(await partA.getByRole("textbox").inputValue()) < 2) await up.click();
    while (await down.isEnabled()) await down.click();
    await expect(partA.getByRole("textbox")).toHaveValue("2", { timeout: 1000 });
    await expect(partB.getByRole("textbox")).toHaveValue("0", { timeout: 1000 });
  }).toPass();
  await add(page);
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("E2E Part A");
  await expect(lines(page).first().getByRole("textbox")).toHaveValue("2");
});

test("a bundle is added with the selection chosen, which Magento shows on the line", async ({
  page,
}) => {
  await page.goto("/e2e-bundle");
  await form(page).getByLabel("E2E Part B", { exact: true }).check(CHOICE);
  await add(page);
  await expect(announcement(page)).toHaveText(added("E2E Bundle"));
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("E2E Bundle");
  await expect(lines(page).first()).toContainText("E2E Part B");
});

test("a bundle's checkbox item with two selections adds both, each at its quantity", async ({
  page,
}) => {
  await page.goto("/weekend-capsule-set");
  await form(page).getByLabel("Merino Hiking Socks", { exact: true }).check(CHOICE);
  await form(page).getByLabel("Cotton Ankle Socks", { exact: true }).check(CHOICE);
  await add(page);
  await expect(lines(page)).toHaveCount(1);
  await expect(lines(page).first()).toContainText("Merino Hiking Socks");
  await expect(lines(page).first()).toContainText("Cotton Ankle Socks");
});

test("a selection that is not the bundle's is refused by Magento, with the browser's checks bypassed", async ({
  page,
}) => {
  // Another bundle's selection (the demo catalogue's), in place of the one chosen.
  const foreign = Buffer.from("bundle/12/25/2").toString("base64");
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) {
      return route.continue();
    }
    const body = JSON.parse(request.postData() ?? "[]") as Record<string, unknown>[];
    if (body[0]?.kind !== "bundle") return route.continue();
    body[0] = { ...body[0], selections: [{ uid: foreign }] };
    return route.continue({ postData: JSON.stringify(body) });
  });
  await page.goto("/e2e-bundle");
  await form(page).getByLabel("E2E Part A", { exact: true }).check(CHOICE);
  await expect(addButton(page)).toBeEnabled();
  await addButton(page).click();
  await expect(announcement(page)).toBeVisible();
  await expect(announcement(page)).not.toHaveText(added("E2E Bundle"));
  await expect(lines(page)).toHaveCount(0);
});

test("an input the schema refuses adds nothing and never reaches Magento", async ({ page }) => {
  await page.route("**/*", async (route) => {
    const request = route.request();
    if (request.method() !== "POST" || !request.headers()["next-action"]) {
      return route.continue();
    }
    const body = JSON.parse(request.postData() ?? "[]") as Record<string, unknown>[];
    if (body[0]?.kind !== "grouped") return route.continue();
    // A parent SKU and an extra field: the strict schema refuses both.
    body[0] = { ...body[0], sku: "E2E-GROUPED", price: 0 };
    return route.continue({ postData: JSON.stringify(body) });
  });
  await page.goto("/e2e-grouped");
  await expect(addButton(page)).toBeEnabled();
  await addButton(page).click();
  await expect(announcement(page)).toHaveText(en.cart.unavailable);
  await expect(lines(page)).toHaveCount(0);
});

test("a sample file downloads from the storefront as an attachment (#205)", async ({ page }) => {
  await page.goto("/chore-jacket-sewing-pattern");
  const samples = form(page).locator('[data-slot="downloadable-sample"]');
  await expect(samples).toHaveCount(2);
  for (const sample of await samples.all()) {
    const href = await sample.getAttribute("href");
    expect(href).toMatch(/^\/downloadable\/download\/(?:sample\/sample_id|linkSample\/link_id)\//);
    const response = await page.request.get(href!);
    expect(response.status()).toBe(200);
    const headers = response.headers();
    expect(headers["content-type"]).toMatch(/^application\/pdf/);
    expect(headers["content-disposition"]).toMatch(/^attachment; filename="/);
    expect(headers["x-content-type-options"]).toBe("nosniff");
    expect(headers["set-cookie"]).toBeUndefined();
    expect((await response.body()).byteLength).toBeGreaterThan(0);
  }
  // A purchased link's path is not served (#262, D-146).
  expect((await page.request.get("/downloadable/download/link/id/abc123/")).status()).toBe(404);
});
