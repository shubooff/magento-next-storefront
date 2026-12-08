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
