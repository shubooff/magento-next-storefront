import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";

import { readStaticShell } from "./support/static-shell";

// Error boundaries (spec 02, section 8; spec 00, rule 21). The test pages' components throw at
// request time: MagentoUnavailable directly and from inside a 'use cache: remote' function, and a
// plain Error; shell-holes.test's cached reads fail in the prerender too (#189).

const GOOGLEBOT = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";

test("a failing hole degrades only its own region", async ({ page }) => {
  await page.goto("/default/e2e/holes.test");
  await expect(page.getByRole("heading", { name: "Holes" })).toBeVisible();
  await expect(page.getByTestId("unavailable")).toContainText(en.unavailable.region);
  await expect(page.getByTestId("cached-unavailable")).toContainText(en.unavailable.region);
  await expect(page.getByTestId("broken")).toContainText(en.error.region);
  await expect(
    page.getByTestId("broken").getByRole("button", { name: en.error.retry }),
  ).toBeVisible();
  await expect(page.getByTestId("fine")).toBeVisible();
});

test("an error outside a hole shows the route group's error view", async ({ page }) => {
  await page.goto("/default/e2e/page-error.test");
  await expect(page.getByRole("heading", { name: en.error.title })).toBeVisible();
  await expect(page.getByRole("button", { name: en.error.retry })).toBeVisible();
});

test("Magento being unavailable outside a hole shows the unavailable view", async ({ page }) => {
  await page.goto("/default/e2e/page-unavailable.test");
  await expect(page.getByRole("heading", { name: en.unavailable.title })).toBeVisible();
  await expect(page.getByRole("button", { name: en.error.retry })).toBeVisible();
});

test("a NotFoundError from a cached function shows the not-found view", async ({ page }) => {
  await page.goto("/default/e2e/page-not-found.test");
  await expect(page.getByRole("heading", { name: en.notFound.title })).toBeVisible();
});

test("a shell hole whose cached read fails in the prerender leaves the page at 200 (#189)", async ({
  page,
  request,
}) => {
  const path = "/default/e2e/shell-holes.test";
  // Back to back, and as a crawler, which Next.js renders blocking: each was a 500 before.
  for (let i = 0; i < 4; i++) expect((await request.get(path)).status()).toBe(200);
  expect((await request.get(path, { headers: { "user-agent": GOOGLEBOT } })).status()).toBe(200);

  // The failing holes are left to request time, so the shell has their fallbacks; the healthy
  // hole stays in the shell.
  const shell = await readStaticShell(request, path);
  expect(shell.html).toContain("Shell holes");
  expect(shell.html).toContain('data-testid="shell-unavailable-fallback"');
  expect(shell.html).toContain('data-testid="shell-graphql-error-fallback"');
  expect(shell.html).toContain("Fine (shell)");
  // A read with a fallback, outside any hole (as the store chrome is): the fallback is in the shell.
  expect(shell.html).toContain("Fallback (shell)");
  expect(shell.html).not.toContain('data-testid="shell-healthy-fallback"');

  await page.goto(path);
  await expect(page.getByRole("heading", { name: "Shell holes" })).toBeVisible();
  await expect(page.getByTestId("shell-unavailable")).toContainText(en.unavailable.region);
  await expect(page.getByTestId("shell-graphql-error")).toContainText(en.error.region);
  await expect(page.getByTestId("shell-fine")).toBeVisible();
});

test("an entity a cached read reports missing in the prerender is a 404 page (D-077)", async ({
  page,
  request,
}) => {
  const path = "/default/e2e/shell-not-found.test";
  for (let i = 0; i < 3; i++) expect((await request.get(path)).status()).toBe(404);
  await page.goto(path);
  await expect(page.getByRole("heading", { name: en.notFound.title })).toBeVisible();
});
