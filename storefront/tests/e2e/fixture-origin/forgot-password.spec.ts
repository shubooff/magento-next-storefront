import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { injectData } from "../support/fixture-origin";

// The reset link's form (P5-2; #348, D-121): one field, so `useFieldForm` and no form library. Its
// rule from the actions' limits, the same answer whether or not an account has the address, and an
// earlier notice cleared by the next send. The fixture origin answers the reset request.

const form = (page: Page) => page.locator('[data-slot="forgot-password"]');
const email = (page: Page) => form(page).getByLabel(en.account.email, { exact: true });
const send = (page: Page) => form(page).getByRole("button", { name: en.account.sendLink });

/** The Server Actions the page sends from now on (its own cart summary runs once it has loaded). */
async function actions(page: Page): Promise<string[]> {
  await page.waitForLoadState("networkidle");
  const sent: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"]) sent.push(request.url());
  });
  return sent;
}

test("an address the rule refuses says so under the field and sends nothing", async ({ page }) => {
  await page.goto("/forgot-password");
  const sent = await actions(page);
  await email(page).fill("anna.berg@");
  await send(page).click();
  await expect(form(page).getByRole("alert")).toHaveText(en.account.emailInvalid);
  await expect(email(page)).toHaveAttribute("aria-invalid", "true");
  await expect(email(page)).toBeFocused();
  await expect(email(page)).toHaveAccessibleDescription(en.account.emailInvalid);
  await email(page).fill("anna.berg@example.com");
  await expect(email(page)).not.toHaveAttribute("aria-invalid");
  expect(sent).toEqual([]);
});

test("a sent link answers the same for any address, the address trimmed", async ({ page }) => {
  await injectData(
    "RequestPasswordReset",
    { email: "anna.berg@example.com" },
    { requestPasswordResetEmail: true },
  );
  await page.goto("/forgot-password");
  await email(page).fill("  anna.berg@example.com ");
  await send(page).click();
  await expect(form(page).getByRole("status")).toHaveText(
    en.account.linkSent.replace("{email}", "anna.berg@example.com"),
  );
});

test("a send that fails says so, and the next send clears that notice (#369's review)", async ({
  page,
}) => {
  await page.goto("/forgot-password");
  await page.route("**/*", (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? route.abort("internetdisconnected")
      : route.fallback(),
  );
  await email(page).fill("anna.berg@example.com");
  await send(page).click();
  await expect(form(page).getByRole("alert")).toHaveText(en.account.unavailable);
  await expect(send(page)).toBeEnabled();
  // The next send stops at the field's own rule: only its message shows, not the old notice.
  await email(page).fill("");
  await send(page).click();
  await expect(form(page).getByRole("alert")).toHaveText(en.account.emailInvalid);
});
