import { expect, test } from "@playwright/test";

// #772: a page preloads only the font files English needs. Archivo's file for letters such as "ł"
// (latin-ext) is declared all the same, and loads where a page has one.

const LATIN_EXT = "U+100-2BA";

test("a page preloads the two latin font files, and loads latin-ext only for its letters", async ({
  page,
}) => {
  const response = await page.goto("/terms-and-conditions");
  // Next.js names them in a header on a prerendered page, in the head otherwise.
  const header = (response!.headers().link ?? "")
    .split(/,\s*(?=<)/)
    .filter((link) => /rel=preload/.test(link) && /as="?font/.test(link))
    .map((link) => link.slice(1, link.indexOf(">")));
  const head = await page
    .locator('link[rel="preload"][as="font"]')
    .evaluateAll((links) => links.map((link) => link.getAttribute("href")!));
  expect([...new Set([...header, ...head])]).toHaveLength(2);

  const files = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map(({ name }) => name)
        .filter((name) => name.endsWith(".woff2")),
    );
  await expect.poll(files).toHaveLength(2);

  const extended = () =>
    page.evaluate(
      (range) =>
        [...document.fonts]
          .filter(
            (face) =>
              face.family.replaceAll('"', "") === "Archivo" &&
              face.unicodeRange.toUpperCase().startsWith(range),
          )
          .map((face) => face.status),
      LATIN_EXT,
    );
  expect(await extended()).toEqual(["unloaded"]);
  await page.evaluate(() => {
    document.querySelector("h1")!.textContent = "Łódź";
  });
  await expect.poll(extended).toEqual(["loaded"]);
  expect(await files()).toHaveLength(3);
});
