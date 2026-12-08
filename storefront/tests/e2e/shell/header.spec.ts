import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { loadStaticShell } from "../support/static-shell";

// The shop header and footer are part of every page type's static shell (roadmap P2-1; spec 03,
// section 2). The menu is the demo catalogue's (Shubo_SampleCatalog): Women has menu children, Sale
// has none, and Collections and the browser-test fixtures' category are outside the menu. Checked
// to fail with the menu made request-time. On the category page React writes the footer's categories
// out of place (#170); the helper counts them as in the shell, as their script shows them (#168).

test.use({ javaScriptEnabled: false, viewport: { width: 1280, height: 800 } });

async function expectChrome(page: Page) {
  const header = page.locator('header[data-slot="header"]');
  const nav = header.getByRole("navigation", { name: en.header.navigation });
  await expect(nav.getByRole("button", { name: "Women", exact: true })).toBeVisible();
  await expect(nav.getByRole("link", { name: "Sale", exact: true })).toBeVisible();
  await expect(nav.getByText("Collections")).toHaveCount(0);
  await expect(nav.getByText("E2E fixtures")).toHaveCount(0);
  await expect(header.getByRole("link", { name: en.header.account })).toBeVisible();
  await expect(header.getByRole("link", { name: en.header.cart })).toBeVisible();
  const categories = page.getByRole("navigation", { name: en.footer.categories });
  await expect(categories.getByRole("link", { name: "Accessories" })).toBeVisible();
}

// The home page is fully static (D-112); the category and product pages have request-time parts.
for (const [type, path, warm, postponed] of [
  ["home", "/", false, false],
  ["category", "/e2e/types", true, true],
  ["product", "/e2e-simple", true, true],
] as const) {
  test(`the ${type} page's static shell holds the header and footer`, async ({ page, request }) => {
    await loadStaticShell(page, request, path, { warm, postponed });
    await expectChrome(page);
  });
}
