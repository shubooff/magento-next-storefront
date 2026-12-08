import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

// The shop header's keyboard use (roadmap P2-1; spec 03, section 2), against the demo catalogue
// (Shubo_SampleCatalog, spec 08 section 7): Women, Men, Accessories and Studio have menu children;
// New In and Sale do not. Live Magento only: the category pages it opens prefetch their product
// links as they scroll into view, a set that differs from run to run.

const DESKTOP = { width: 1280, height: 800 };
const MOBILE = { width: 375, height: 812 };

async function tabUntilFocused(page: Page, name: string | RegExp, limit = 30) {
  const target = page
    .getByRole("link", { name, exact: true })
    .or(page.getByRole("button", { name, exact: true }));
  for (let step = 0; step < limit; step++) {
    // Any match: the home page's category cards repeat the menu's names (P2-14).
    if (
      await target.evaluateAll((elements) =>
        elements.some((element) => element === document.activeElement),
      )
    )
      return;
    await page.keyboard.press("Tab");
  }
  throw new Error(`Tab never reached ${String(name)}`);
}

test("the desktop menu works with the keyboard alone", async ({ page }) => {
  await page.setViewportSize(DESKTOP);
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  const allWomen = page.getByRole("link", {
    name: en.header.allIn.replace("{category}", "Women"),
  });
  // The panel (portalled out of the header); the home page's cards repeat its link names.
  const panel = page.locator('[data-slot="navigation-menu-panel"]');

  await tabUntilFocused(page, "Women");
  const trigger = page.getByRole("button", { name: "Women", exact: true });
  await expect(trigger).toHaveAttribute("aria-expanded", "false");
  await page.keyboard.press("Enter");
  await expect(trigger).toHaveAttribute("aria-expanded", "true");
  await expect(allWomen).toBeVisible();
  await expect(panel.getByRole("link", { name: "Dresses" })).toBeVisible();

  // Into the panel and through it, then out again with Escape.
  await page.keyboard.press("Tab");
  await expect(allWomen).toBeFocused();
  // Then the extra links of `storefront-nav-extra` (P3-9) under "All Women", then the children.
  for (const name of ["New In", "Sale", "Clothing"]) {
    await page.keyboard.press("Tab");
    await expect(panel.getByRole("link", { name, exact: true })).toBeFocused();
  }
  await page.keyboard.press("Escape");
  await expect(allWomen).toBeHidden();
  await expect(trigger).toBeFocused();

  // A panel link navigates: past "All Women", "New In" and "Sale" to Clothing.
  await page.keyboard.press("Enter");
  for (let step = 0; step < 4; step += 1) await page.keyboard.press("Tab");
  await expect(panel.getByRole("link", { name: "Clothing", exact: true })).toBeFocused();
  await page.keyboard.press("Enter");
  await page.waitForURL("**/women/clothing");
  await expect(allWomen).toBeHidden();

  // A top category without children is a plain link.
  await tabUntilFocused(page, "Sale");
  await page.keyboard.press("Enter");
  await page.waitForURL("**/sale");
});

test("the mobile menu works with the keyboard alone", async ({ page }) => {
  await page.setViewportSize(MOBILE);
  await page.goto("/");
  await page.waitForLoadState("networkidle");

  const menuButton = page.getByRole("button", { name: en.header.menu, exact: true });
  await tabUntilFocused(page, en.header.menu);
  await page.keyboard.press("Enter");
  const dialog = page.getByRole("dialog", { name: en.header.menu });
  await expect(dialog).toBeVisible();

  // Escape closes the drawer and returns focus to its button.
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await expect(menuButton).toBeFocused();

  await page.keyboard.press("Enter");
  await expect(dialog).toBeVisible();
  await tabUntilFocused(page, "Men");
  await page.keyboard.press("Enter");
  await expect(dialog.getByRole("button", { name: "Men", exact: true })).toHaveAttribute(
    "aria-expanded",
    "true",
  );
  await tabUntilFocused(page, "Shirts");
  await page.keyboard.press("Enter");
  await page.waitForURL("**/men/clothing/shirts");
  await expect(dialog).toBeHidden();
});
