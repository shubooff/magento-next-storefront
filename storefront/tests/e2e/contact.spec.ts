import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";

import { loadStaticShell } from "./support/static-shell";

// The contact page (P5-9, spec 05 section 7): a code-owned route, fully static, with the shop's
// details from the global slot `storefront-contact` (the demo's, Shubo_DemoContent). Both projects;
// sending the form is the fixture-origin spec's (Magento's answer injected) and the local-Magento
// spec's (the e-mail in Mailpit).

function form(page: Page) {
  return page.locator('[data-slot="contact-form"]');
}

test.describe("the contact page's static shell", () => {
  test.use({ javaScriptEnabled: false });

  test("holds the whole page: the heading, the form and the shop's details", async ({
    page,
    request,
  }) => {
    // Fully static: nothing here reads the request (spec 00 rule 20).
    await loadStaticShell(page, request, "/contact", { postponed: false });
    const main = page.locator('main[data-template="contact"]');
    await expect(main.getByRole("heading", { level: 1, name: en.contactPage.title })).toBeVisible();
    for (const label of [en.contact.name, en.contact.email, en.contact.telephone]) {
      await expect(form(page).getByRole("textbox", { name: label, exact: true })).toBeVisible();
    }
    await expect(form(page).getByRole("textbox", { name: en.contact.message })).toBeVisible();
    await expect(form(page).getByRole("button", { name: en.contact.send })).toBeVisible();
    const details = page.getByRole("complementary", { name: en.contactPage.detailsTitle });
    await expect(details.getByRole("heading", { level: 2 })).toHaveText(
      en.contactPage.detailsTitle,
    );
    await expect(details.getByRole("link", { name: "hello@example.com" })).toHaveAttribute(
      "href",
      "mailto:hello@example.com",
    );
    await expect(details).toContainText("12 Loom Street, Portland, OR 97201");
  });
});

test("is code-owned, with its own title and canonical URL", async ({ page }) => {
  const response = await page.goto("/contact");
  expect(response?.status()).toBe(200);
  await expect(page).toHaveTitle(new RegExp(`^${en.contactPage.title}`));
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/contact$/);
  // A path below it is not Magento's either: the code-owned page's own 404.
  expect((await page.goto("/contact/elsewhere"))?.status()).toBe(404);
});

test("checks the fields in the browser before anything is sent", async ({ page }) => {
  await page.goto("/contact");
  // The header's cart badge reads its summary through a Server Action once the page shows (D-112);
  // count only what the form sends.
  await page.waitForLoadState("networkidle");
  const actions: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"])
      actions.push(request.url());
  });
  await form(page).getByRole("button", { name: en.contact.send }).click();
  await expect(form(page).getByText(en.contact.nameRequired)).toBeVisible();
  await expect(form(page).getByText(en.account.emailInvalid)).toBeVisible();
  await expect(form(page).getByText(en.contact.messageRequired)).toBeVisible();
  // The phone is optional: no message for it.
  await expect(form(page).getByText(en.contact.telephoneInvalid)).toHaveCount(0);
  // The first refused field has the focus.
  await expect(form(page).getByRole("textbox", { name: en.contact.name })).toBeFocused();

  await form(page).getByRole("textbox", { name: en.contact.telephone }).fill("call me");
  await expect(form(page).getByText(en.contact.telephoneInvalid)).toBeVisible();
  expect(actions).toEqual([]);
});
