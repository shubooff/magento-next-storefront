import { expect, test } from "@playwright/test";

// HTML from Magento (spec 04, section 9): sanitised in the server build, rendered in Chromium.

test("Magento HTML renders with rewritten images and no script runs", async ({ page }) => {
  const dialogs: string[] = [];
  page.on("dialog", (dialog) => {
    dialogs.push(dialog.message());
    void dialog.dismiss();
  });
  await page.goto("/default/e2e/html.test");
  await expect(page.getByRole("heading", { name: "HTML from Magento" })).toBeVisible();

  const home = page.getByTestId("home");
  await expect(home.getByRole("heading", { level: 1 })).toHaveText(
    "Clothes for every day, made to last",
  );
  await expect(home.getByRole("link", { name: "See what's new" })).toHaveAttribute(
    "href",
    "/new-in",
  );
  const sources = await page
    .locator("main img")
    .evaluateAll((images) => images.map((image) => image.getAttribute("src") ?? ""));
  expect(sources).toHaveLength(7);
  for (const src of sources) expect(src).toMatch(/^http:\/\/api\.shop\.test:8180\/img\/1920\//);
  await expect(page.getByTestId("lookbook").locator("figure figcaption")).toHaveCount(4);

  const hostile = page.getByTestId("hostile");
  await expect(
    hostile.locator("script, svg, iframe, style, math, img, details, noscript"),
  ).toHaveCount(0);
  await expect(hostile.locator("#js-link, a[href]")).toHaveCount(0);
  await hostile.getByText("hover me").hover();
  await hostile.getByText("link", { exact: true }).click();

  expect(await page.evaluate(() => (window as { __xss?: string }).__xss)).toBeUndefined();
  expect(dialogs).toEqual([]);
});
