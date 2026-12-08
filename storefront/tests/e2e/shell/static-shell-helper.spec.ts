import { expect, test } from "@playwright/test";

import { loadStaticShell } from "../support/static-shell";

// The static-shell helper on its fixture page (tests/e2e/pages/shell.test; D-061): content React
// prerendered but wrote out of place is in the shell (#170, #168), request-time content is not.

const PATH = "/default/e2e/shell.test";

test.use({ javaScriptEnabled: false });

test("prerendered content written out of place is in the static shell", async ({
  page,
  request,
}) => {
  // The fixture's precondition: React wrote the list out of place, hidden.
  const document = await (await request.get(PATH)).text();
  expect(document).toMatch(/<div hidden id="S:\d+"><ul data-testid="prerendered">/);
  await loadStaticShell(page, request, PATH);
  await expect(page.getByTestId("prerendered").getByText("Prerendered item 30")).toBeVisible();
  await expect(page.getByTestId("prerendered-fallback")).toHaveCount(0);
});

test("request-time content is not in the static shell", async ({ page, request }) => {
  await loadStaticShell(page, request, PATH);
  await expect(page.getByTestId("request-time-fallback")).toBeAttached();
  await expect(page.getByTestId("request-time")).toHaveCount(0);
});

// React's behaviour, not ours (#170; vercel/next.js#91806): without JavaScript, a boundary written
// out of place keeps its fallback, even in the full document. When this fails, React or Next.js has
// changed how it writes such boundaries: revisit D-061 and spec 03's check 2.
test("without JavaScript, content written out of place stays hidden", async ({ page }) => {
  await page.goto(PATH);
  await expect(page.getByTestId("prerendered")).toBeHidden();
  await expect(page.getByTestId("prerendered-fallback")).toBeAttached();
});
