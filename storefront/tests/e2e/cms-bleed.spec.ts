import { expect, test } from "@playwright/test";

// A full-width page's blocks (the home page, D-108; #311's review), on the test page
// tests/e2e/pages/cms-bleed.test with the acceptance blocks: a band spans the window with its
// content in the page column; any other block sits in the page column with space around it; a
// block inside a Columns block keeps to its column, with no second gutter.

const PAGE = "/default/e2e/cms-bleed.test";

test.use({ viewport: { width: 1440, height: 900 } });

test("bands span the window, other blocks sit in the page column, columns keep their blocks", async ({
  page,
}) => {
  await page.goto(PAGE);
  const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;

  // A band: the window's width, its heading at the page column's 32 px gutter.
  const banner = await box('main > [data-block="banner"]');
  expect(banner.x).toBe(0);
  expect(banner.width).toBe(1440);
  expect((await box('main > [data-block="banner"] h2')).x).toBe(32);

  // Not a band: from the page column's start, 32 px in, within it, with 48 px above its content.
  for (const name of ["rich-text", "faq", "spec-table", "columns"]) {
    const block = await box(`main > [data-block="${name}"]`);
    expect(block.x, name).toBe(32);
    expect(block.x + block.width, name).toBeLessThanOrEqual(1408);
    const first = await box(`main > [data-block="${name}"] > *`);
    expect(first.y - block.y, name).toBe(48);
  }

  // Inside Columns: no band styles, so no second gutter.
  const column = await box('main > [data-block="columns"] [data-block="rich-text"]');
  expect(column.x).toBe(32);

  // A box keeps the look before #330: in the column, its own 12 px padding inside its border, no
  // section space (#403's review; no board shows these).
  for (const name of ["notice", "link-list"]) {
    const root = page.locator(`main > [data-block="${name}"]`);
    expect((await box(`main > [data-block="${name}"]`)).x, name).toBe(32);
    await expect(root, name).toHaveCSS("padding-top", "12px");
    await expect(root, name).toHaveCSS("padding-bottom", "12px");
  }
});

// A CMS page is full width too (#330, D-133), on the test page tests/e2e/pages/cms-placement.test:
// what is not a block keeps to the page column; a block the editor made full width spans the window
// with its content in the column, one made edge to edge spans it with its content too, a large space
// above is 64 px from md, and a block left at the page's default keeps to the column. At 1920 px the
// column's edge (272 px) and the window's differ.
test.describe("a CMS page's blocks by their width and space", () => {
  test.use({ viewport: { width: 1920, height: 1000 } });

  test("follow the choices, and the defaults keep the column", async ({ page }) => {
    await page.goto("/default/e2e/cms-placement.test");
    const box = async (selector: string) => (await page.locator(selector).first().boundingBox())!;
    const block = (name: string) => `main article > [data-block="${name}"]`;
    const COLUMN = (1920 - 1440) / 2 + 32;

    expect((await box('main nav[aria-label="Breadcrumb"]')).x).toBe(COLUMN);
    expect((await box("main article > header")).x).toBe(COLUMN);

    // Full width: the band across the window, its heading in the column.
    const banner = await box(block("banner"));
    expect([banner.x, banner.width]).toEqual([0, 1920]);
    expect((await box(`${block("banner")} h2`)).x).toBe(COLUMN);
    await expect(page.locator(block("banner"))).toHaveAttribute("data-width", "full");

    // Edge to edge: the Hero's words at the window's gutter, its image to the window's edge.
    const hero = await box(block("hero"));
    expect([hero.x, hero.width]).toEqual([0, 1920]);
    expect((await box(`${block("hero")} h2`)).x).toBe(32);
    const image = await box(`${block("hero")} [data-slot="hero-image"]`);
    expect(image.x + image.width).toBe(1920);
    // Its words keep 48 px from the image from md (#403's review).
    await expect(page.locator(`${block("hero")} h2`).locator("..")).toHaveCSS(
      "padding-right",
      "48px",
    );
    const video = await box(block("video"));
    expect([video.x, video.width]).toEqual([0, 1920]);

    // A full-width block that is not a band: its box across the window, its content in the column,
    // 64 px of space above its heading (Large, from md).
    const table = await box(block("spec-table"));
    expect([table.x, table.width]).toEqual([0, 1920]);
    const heading = await box(`${block("spec-table")} > h2`);
    expect(heading.x).toBe(COLUMN);
    expect(heading.y - table.y).toBe(64);

    // The page's default: every other block in the column, a band included, with no space of its own.
    for (const name of ["usp-bar", "rich-text", "faq", "media-text"]) {
      const kept = await box(block(name));
      expect(kept.x, name).toBe(COLUMN);
      expect(kept.x + kept.width, name).toBeLessThanOrEqual(1920 - COLUMN);
      await expect(page.locator(block(name)), name).toHaveAttribute("data-width", "contained");
    }
    // A full-width Columns: its grid in the column, its blocks not turned into bands.
    const nested = await box(`${block("columns")} [data-block="rich-text"]`);
    expect(nested.x).toBe(COLUMN);
    expect(nested.width).toBeLessThanOrEqual(760);

    // A Notice's space above is outside its border; the box keeps its 12 px padding.
    const notice = page.locator(block("notice"));
    await expect(notice).toHaveCSS("padding-top", "64px");
    await expect(notice.locator("> div")).toHaveCSS("padding-top", "12px");
    expect((await box(`${block("notice")} > div`)).x).toBe(COLUMN);

    // Blocks 32 px apart, as before: the FAQ under the full-width table.
    const faq = await box(block("faq"));
    expect(faq.y - (table.y + table.height)).toBe(32);
  });
});
