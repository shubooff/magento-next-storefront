import { expect, test } from "@playwright/test";

// #772: a page preloads only the font files English needs. Archivo's file for letters such as "ł"
// (latin-ext) is declared all the same, and loads where a page has one.

const LATIN_EXT = "U+100-2BA";

test("a page preloads the two latin font files, and loads latin-ext only for its letters", async ({
  page,
}) => {
  await page.goto("/terms-and-conditions");
  // As a header on a prerendered page or as links in the head: either way the browser has fetched them.
  await page.evaluate(() => document.fonts.ready);
  const files = () =>
    page.evaluate(() =>
      performance
        .getEntriesByType("resource")
        .map(({ name }) => name)
        .filter((name) => name.endsWith(".woff2")),
    );
  expect(await files()).toHaveLength(2);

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
