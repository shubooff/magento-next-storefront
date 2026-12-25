import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

// The shop header's cart badge (roadmap P2-1; spec 03, section 2). Its static shell is tested in
// shell/header.spec.ts and its keyboard use in magento/header-keyboard.spec.ts.

test("the cart badge shows 0 for a visitor without a cart, as the Shell boards draw it", async ({
  page,
}) => {
  await page.goto("/");
  // The home page's links prefetch once they are in view; wait for them so the requests are the
  // same when recording and when replaying against the fixture origin.
  await page.waitForLoadState("networkidle");
  await expect(
    page
      .locator('header[data-slot="header"]')
      .getByRole("link", { name: en.header.cartCountOther.replace("{count}", "0") }),
  ).toBeVisible();
  await expect(page.locator('[data-slot="cart-count"]')).toHaveText("0");
  await expect(page.locator('[data-slot="cart-count"]')).toBeVisible();
});

// A screen-reader user who moves by landmark reaches both (#711); axe's `region` rule on every
// template is in fixture-origin/templates.spec.ts.
test("the announcement bar and the open menu's panel are landmarks of their own", async ({
  page,
}) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/");
  await page.waitForLoadState("networkidle");
  await expect(
    page
      .getByRole("region", { name: en.header.announcement })
      .locator('[data-slot="announcement"]'),
  ).toBeVisible();
  const menu = page.locator('[data-slot="mega-menu"]');
  for (const name of ["Women", "Men"]) {
    await menu.getByRole("button", { name, exact: true }).hover();
    const panel = page.getByRole("navigation", { name, exact: true });
    await expect(
      panel.getByRole("link", { name: en.header.allIn.replace("{category}", name) }),
    ).toBeVisible();
  }
});
