import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

// The account forms when an action does not succeed (P5-2, #358's review; #348): a request that
// never comes back shows a message and leaves the form usable, and a field the form's rules refuse
// shows its message and is highlighted until it is changed. None reaches Magento.

test("a sign-in whose request drops says so and can be sent again", async ({ page }) => {
  await page.goto("/sign-in");
  const card = page.locator('[data-slot="sign-in"]');
  await card.getByLabel(en.account.email, { exact: true }).fill("anna.berg@example.com");
  await card.getByLabel(en.account.password, { exact: true }).fill("E2e-Pass-1234");
  await page.route("**/*", (route) =>
    route.request().method() === "POST" && route.request().headers()["next-action"]
      ? route.abort("internetdisconnected")
      : route.fallback(),
  );
  const submit = card.getByRole("button", { name: en.account.signIn });
  await submit.click();
  await expect(card.getByRole("alert")).toHaveText(en.account.unavailable);
  await expect(submit).toBeEnabled();
  await expect(card.getByLabel(en.account.email, { exact: true })).toHaveValue(
    "anna.berg@example.com",
  );
});

test("a refused field shows its message under it until it is changed, with no request", async ({
  page,
}) => {
  await page.goto("/register");
  // Counted from here: the page's own cart summary action runs once it has loaded.
  await page.waitForLoadState("networkidle");
  const card = page.locator('[data-slot="register"]');
  const actions: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"])
      actions.push(request.url());
  });
  const firstName = card.getByLabel(en.account.firstName, { exact: true });
  // Spaces are no name: the form checks the action's own rules (it trims) before sending.
  await firstName.fill("   ");
  await card.getByLabel(en.account.lastName, { exact: true }).fill("Berg");
  await card.getByLabel(en.account.email, { exact: true }).fill("anna.berg@example.com");
  await card.getByLabel(en.account.password, { exact: true }).fill("E2e-Pass-1234");
  await card.getByRole("button", { name: en.account.createAccount }).click();
  await expect(card.getByRole("alert")).toHaveText(en.account.firstNameRequired);
  await expect(firstName).toHaveAttribute("aria-invalid", "true");
  await expect(firstName).toBeFocused();
  await expect(firstName).toHaveAccessibleDescription(en.account.firstNameRequired);
  await expect(card.getByLabel(en.account.lastName, { exact: true })).not.toHaveAttribute(
    "aria-invalid",
  );
  await firstName.fill("Anna");
  await expect(firstName).not.toHaveAttribute("aria-invalid");
  await expect(card.getByRole("alert")).toHaveCount(0);
  expect(actions).toEqual([]);
});

test("the newsletter box is a checkbox its label names and toggles", async ({ page }) => {
  await page.goto("/register");
  const card = page.locator('[data-slot="register"]');
  const box = card.getByRole("checkbox", { name: en.account.newsletter });
  await expect(box).not.toBeChecked();
  await card.getByText(en.account.newsletter).click();
  await expect(box).toBeChecked();
  await box.focus();
  await page.keyboard.press("Space");
  await expect(box).not.toBeChecked();
});

test("a reset link whose token the action refuses reads as expired and can be sent again", async ({
  page,
}) => {
  // The token is not one Magento makes (letters and digits only): the action's strict parse names
  // `token`, which is not a field of the form, so it must not block the next send (#369's review).
  await page.goto(
    "/customer/account/createPassword?token=not-a-token!&email=anna.berg%40example.com",
  );
  // Counted from here: the page's own cart summary action runs once it has loaded.
  await page.waitForLoadState("networkidle");
  const section = page.locator('[data-slot="new-password"]');
  const actions: string[] = [];
  page.on("request", (request) => {
    if (request.method() === "POST" && request.headers()["next-action"])
      actions.push(request.url());
  });
  await section.getByLabel(en.account.newPassword, { exact: true }).fill("E2e-Pass-1234");
  const submit = section.getByRole("button", { name: en.account.saveAndSignIn });
  await submit.click();
  await expect(section.getByRole("alert")).toContainText(en.account.linkExpired);
  await expect(submit).toBeEnabled();
  await submit.click();
  await expect.poll(() => actions.length).toBe(2);
  await expect(section.getByRole("alert")).toContainText(en.account.linkExpired);
});

test("a password over the limit says so, not that it is missing", async ({ page }) => {
  await page.goto("/sign-in");
  const card = page.locator('[data-slot="sign-in"]');
  await card.getByLabel(en.account.email, { exact: true }).fill("anna.berg@example.com");
  await card.getByLabel(en.account.password, { exact: true }).fill("x".repeat(257));
  await card.getByRole("button", { name: en.account.signIn }).click();
  await expect(card.getByRole("alert")).toHaveText(en.account.tooLong.replace("{max}", "256"));
});
