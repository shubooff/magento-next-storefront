import { expect, test } from "@playwright/test";
import type { Locator, Page } from "@playwright/test";

import { ACCEPTANCE, ACCEPTANCE_TREE } from "@/tests/fixtures/cms/acceptance-tree";

// #331's options as the browser draws them (D-137). The defaults keep the look before them, pinned
// here as computed styles for what no board measures (tests/e2e/pages/cms-bleed.test, the home
// page's layout of the acceptance blocks); the choices on a CMS page whose blocks set them
// (tests/e2e/pages/cms-options.test).

/** A token's colour as the browser resolves it, in the page's scheme or a forced one. */
async function token(page: Page, name: string, theme?: "light" | "dark"): Promise<string> {
  return page.evaluate(
    ([name, theme]) => {
      const probe = document.createElement("div");
      if (theme) probe.dataset.theme = theme;
      probe.style.color = `var(--${name})`;
      document.body.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    },
    [name, theme] as const,
  );
}

async function ratio(locator: Locator): Promise<number> {
  const box = (await locator.boundingBox())!;
  return box.width / box.height;
}

test.describe("the options' defaults (the look before #331)", () => {
  test.use({ viewport: { width: 1440, height: 900 } });

  test("headings at the start, no background, the buttons as before", async ({ page }) => {
    await page.goto("/default/e2e/cms-bleed.test");
    const block = (name: string) => page.locator(`main > [data-block="${name}"]`).first();
    // The home page's leading Hero is its h1 (D-108): its words at the start too.
    await expect(block("hero").locator("h1")).toHaveCSS("text-align", "start");
    for (const name of [
      "media-text",
      "banner",
      "product-carousel",
      "product-grid",
      "category-tiles",
      "spec-table",
      "faq",
    ]) {
      const heading = block(name).locator("h2").first();
      await expect(heading, name).toHaveCSS("text-align", "start");
    }
    for (const name of [
      "rich-text",
      "media-text",
      "faq",
      "spec-table",
      "product-carousel",
      "product-grid",
      "category-tiles",
    ]) {
      await expect(block(name), name).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
      await expect(block(name), name).not.toHaveAttribute("data-surface");
    }
    const primary = await token(page, "primary");
    const background = await token(page, "background");
    const hero = block("hero");
    const main = hero.getByRole("link", { name: ACCEPTANCE.heroPrimary });
    const second = hero.getByRole("link", { name: ACCEPTANCE.heroSecondary });
    await expect(main).toHaveCSS("background-color", primary);
    await expect(main).toHaveCSS("min-height", "44px");
    await expect(second).toHaveCSS("background-color", background);
    await expect(second).toHaveCSS("border-top-color", await token(page, "input"));
    const studio = block("media-text").getByRole("link", { name: ACCEPTANCE.mediaTextAction });
    await expect(studio).toHaveCSS("background-color", background);
    await expect(studio).toHaveCSS("min-height", "36px");
    // The acceptance Banner is the signal band: its button is the outline one.
    const sale = block("banner").getByRole("link", { name: ACCEPTANCE.bannerAction });
    await expect(sale).toHaveCSS("background-color", background);
    await expect(sale).toHaveCSS("min-height", "44px");
    await expect(hero.locator('[data-slot="hero-image"] img')).toHaveCSS(
      "object-position",
      "50% 50%",
    );
  });

  test("a carousel right under the BrandStrip keeps its section space above (D-199)", async ({
    page,
  }) => {
    for (const path of ["/default/e2e/cms-bleed.test", "/default/e2e/cms-bleed-surface.test"]) {
      await page.goto(path);
      const carousel = page.locator(
        'main > [data-block="brand-strip"] + [data-block="product-carousel"]',
      );
      await expect(carousel).toHaveCSS("padding-top", "48px");
    }
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 844 } });
    test("the Hero's image in 4:3, MediaText's in 3:2", async ({ page }) => {
      await page.goto("/default/e2e/cms-bleed.test");
      const hero = page.locator('main > [data-block="hero"] [data-slot="hero-image"]');
      expect(await ratio(hero)).toBeCloseTo(4 / 3, 1);
      const media = page.locator('main > [data-block="media-text"] [data-slot="media-text-image"]');
      expect(await ratio(media)).toBeCloseTo(3 / 2, 1);
    });
  });
});

test.describe("a CMS page's blocks with their options", () => {
  const PAGE = "/default/e2e/cms-options.test";
  const block = (page: Page, name: string) =>
    page.locator(`main article > [data-block="${name}"]`).first();
  test.use({ viewport: { width: 1440, height: 900 } });

  test("draw the chosen heading level and alignment", async ({ page }) => {
    await page.goto(PAGE);
    const hero = block(page, "hero");
    await expect(hero.getByRole("heading", { level: 3, name: ACCEPTANCE.heroTitle })).toHaveCSS(
      "text-align",
      "center",
    );
    await expect(hero.locator("h2")).toHaveCount(0);
    const table = block(page, "spec-table");
    await expect(
      table.getByRole("heading", { level: 3, name: ACCEPTANCE.specTableHeading }),
    ).toHaveCSS("text-align", "center");
    await expect(
      block(page, "category-tiles").getByRole("heading", { name: ACCEPTANCE.tilesHeading }),
    ).toHaveCSS("text-align", "center");
    // The centred Banner stacks its words and button in the middle.
    const banner = block(page, "banner");
    const heading = (await banner
      .getByRole("heading", { name: ACCEPTANCE.bannerHeading })
      .boundingBox())!;
    const button = (await banner
      .getByRole("link", { name: ACCEPTANCE.bannerAction })
      .boundingBox())!;
    const frame = (await banner.boundingBox())!;
    const middle = frame.x + frame.width / 2;
    expect(Math.abs(heading.x + heading.width / 2 - middle)).toBeLessThan(2);
    expect(Math.abs(button.x + button.width / 2 - middle)).toBeLessThan(2);
    expect(button.y).toBeGreaterThan(heading.y + heading.height);
  });

  test("colour a section from the design system, its words off its edge, in both schemes", async ({
    page,
  }) => {
    await page.goto(PAGE);
    // Contained and muted: the box in the column, padded 40 px from md.
    const media = block(page, "media-text");
    await expect(media).toHaveAttribute("data-surface", "muted");
    await expect(media).toHaveCSS("background-color", await token(page, "muted"));
    for (const side of ["top", "right", "bottom", "left"]) {
      await expect(media, side).toHaveCSS(`padding-${side}`, "40px");
    }
    expect((await media.boundingBox())!.x).toBe(32);
    // Inverse: the other scheme's tokens, so its text keeps its tested pair; L above wins over the
    // surface's own 40 px.
    const text = block(page, "rich-text");
    await expect(text).toHaveCSS("background-color", await token(page, "background", "dark"));
    await expect(text).toHaveCSS("color", await token(page, "foreground", "dark"));
    await expect(text).toHaveCSS("padding-top", "64px");
    await expect(text).toHaveCSS("padding-bottom", "40px");
    // Full width: the colour across the window, the words in the column (a band draws its own
    // column, any other block is padded into it).
    const carousel = block(page, "product-carousel");
    expect(await carousel.boundingBox()).toMatchObject({ x: 0, width: 1440 });
    await expect(carousel).toHaveCSS("padding-left", "0px");
    expect(
      (await carousel.getByRole("heading", { name: ACCEPTANCE.carouselHeading }).boundingBox())!.x,
    ).toBe(32);
    const muted = await token(page, "muted-foreground", "dark");
    await expect(carousel.locator("[data-slot=carousel-list] li").first()).toBeVisible();
    const faq = block(page, "faq");
    expect(await faq.boundingBox()).toMatchObject({ x: 0, width: 1440 });
    await expect(faq).toHaveCSS("padding-left", "32px");
    expect((await faq.getByRole("heading", { name: ACCEPTANCE.faqHeading }).boundingBox())!.x).toBe(
      32,
    );
    // Inside the inverse band, the muted text is the other scheme's muted text.
    const inverseMuted = await carousel.evaluate((element) => {
      const probe = document.createElement("span");
      probe.className = "text-muted-foreground";
      element.append(probe);
      const colour = getComputedStyle(probe).color;
      probe.remove();
      return colour;
    });
    expect(inverseMuted).toBe(muted);

    await page.emulateMedia({ colorScheme: "dark" });
    await expect(text).toHaveCSS("background-color", await token(page, "background", "light"));
    await expect(text).toHaveCSS("color", await token(page, "foreground", "light"));
  });

  test("crop an image to the chosen frame around its focal point; the preload asks for the same file", async ({
    page,
  }) => {
    await page.goto(PAGE);
    const hero = block(page, "hero");
    const img = hero.locator('[data-slot="hero-image"] img');
    await expect(img).toHaveCSS("object-position", "20% 75%");
    const media = block(page, "media-text").locator('[data-slot="media-text-image"]');
    await expect(media.locator("img")).toHaveCSS("object-position", "0% 0%");
    expect(await ratio(media)).toBeCloseTo(1, 1);
    // The page's one high-priority preload is the Hero's image, with the img's own srcset and sizes.
    const preloads = page.locator('link[rel="preload"][as="image"][fetchpriority="high"]');
    await expect(preloads).toHaveCount(1);
    expect(await preloads.getAttribute("imagesizes")).toBe(await img.getAttribute("sizes"));
    expect(await preloads.getAttribute("imagesrcset")).toBe(await img.getAttribute("srcset"));
  });

  test("draw each button style; the signal band has no signal button", async ({ page }) => {
    await page.goto(PAGE);
    const background = await token(page, "background");
    const link = block(page, "hero").getByRole("link", { name: ACCEPTANCE.heroPrimary });
    await expect(link).toHaveCSS("text-decoration-line", "underline");
    await expect(link).toHaveCSS("background-color", "rgba(0, 0, 0, 0)");
    const studio = block(page, "media-text").getByRole("link", {
      name: ACCEPTANCE.mediaTextAction,
    });
    await expect(studio).toHaveCSS("background-color", await token(page, "primary"));
    const sale = block(page, "banner").getByRole("link", { name: ACCEPTANCE.bannerAction });
    await expect(sale).toHaveCSS("background-color", background);
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 844 } });
    test("the Hero's image in its 21:9 frame", async ({ page }) => {
      await page.goto(PAGE);
      const frame = block(page, "hero").locator('[data-slot="hero-image"]');
      expect(await ratio(frame)).toBeCloseTo(21 / 9, 1);
    });
  });
});

// The Hero's image box beside words taller than its frame (#414, D-155): it stretches to their
// height, and keeps to its column's width; before, it took its width from that height and its
// frame's ratio, wider than its column and the window (the home page scrolled sideways at 768 px).
test.describe("the Hero's image beside taller words, at md", () => {
  test.use({ viewport: { width: 768, height: 1024 } });

  for (const [page, frame] of [
    ["/default/e2e/cms-bleed.test", 4 / 3],
    ["/default/e2e/cms-options.test", 21 / 9],
  ] as const) {
    test(`keeps to its column on ${page}`, async ({ page: tab }) => {
      await tab.goto(page);
      const image = tab.locator('main [data-block="hero"] [data-slot="hero-image"]').first();
      const { box, column, words } = await image.evaluate((element) => {
        const rect = (node: Element) => node.getBoundingClientRect().toJSON() as DOMRect;
        return {
          box: rect(element),
          // Inside the column's hairline on its left, measured as the box is (not rounded).
          column:
            element.parentElement!.getBoundingClientRect().width -
            Number.parseFloat(getComputedStyle(element.parentElement!).borderLeftWidth),
          words: rect(element.parentElement!.previousElementSibling!),
        };
      });
      // The case under test: its words are taller than the frame at the column's width.
      expect(words.height).toBeGreaterThan(column / frame + 1);
      expect(box.width).toBeCloseTo(column, 0);
      expect(box.height).toBeCloseTo(words.height, 0);
      expect(await tab.evaluate(() => document.documentElement.scrollWidth)).toBe(768);
    });
  }
});

// The Hero's words at either side (#332, D-241): only the side changes, never the sizes, and never
// anything on a phone.
test.describe("the side of the Hero's words", () => {
  const SIDES = "/default/e2e/cms-hero-sides.test";
  const boxes = (page: Page) =>
    page.locator('main [data-block="hero"]').evaluateAll((heroes) =>
      heroes.map((hero) => {
        const rect = (node: Element) => {
          const { x, y, width, height } = node.getBoundingClientRect();
          const top = hero.getBoundingClientRect().y;
          return { x, y: y - top, width, height, end: x + width };
        };
        const panel = hero.querySelector('[data-slot="hero-panel"]');
        const image = hero.querySelector('[data-slot="hero-image"]')!;
        const words = panel ?? image.parentElement!.previousElementSibling!;
        const style = getComputedStyle(words);
        return {
          hero: rect(hero),
          image: rect(image),
          words: rect(words),
          padding: [style.paddingLeft, style.paddingRight],
        };
      }),
    );

  test("changes sides from md", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto(SIDES);
    await expect(page.locator('main [data-block="hero"]')).toHaveCount(5);
    const [start, end, bleed, over, overEnd] = await boxes(page);
    // Beside the image: the same two columns, mirrored, 48 px between the words and the image.
    expect(start!.words.x).toBe(start!.hero.x);
    expect(start!.image.end).toBe(start!.hero.end);
    expect(end!.image.x).toBe(end!.hero.x);
    expect(end!.words.end).toBe(end!.hero.end);
    expect(end!.words.width).toBe(start!.words.width);
    expect(end!.image.width).toBe(start!.image.width);
    expect(end!.hero.height).toBe(start!.hero.height);
    expect([start!.padding, end!.padding]).toEqual([
      ["0px", "48px"],
      ["48px", "0px"],
    ]);
    // Edge to edge, the words keep the window's 32 px gutter.
    expect(bleed!.words.end).toBe(1440);
    expect(bleed!.padding).toEqual(["48px", "32px"]);
    // Across: the same panel at the image's other lower corner.
    expect(over!.words.x).toBe(over!.hero.x);
    expect(overEnd!.words.end).toBe(overEnd!.hero.end);
    expect(overEnd!.words).toMatchObject({
      y: over!.words.y,
      width: 600,
      height: over!.words.height,
    });
    expect(overEnd!.image.width).toBe(over!.image.width);
  });

  test("changes nothing on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto(SIDES);
    await expect(page.locator('main [data-block="hero"]')).toHaveCount(5);
    const [start, end, , over, overEnd] = await boxes(page);
    expect(end).toEqual(start);
    expect(overEnd).toEqual(over);
  });
});

// A block's anchor (#332, D-242): on the root of every kind of block, once each, and a link lands on it.
test("every block carries its anchor, and a link on the page goes to it", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/default/e2e/cms-anchors.test");
  const main = page.locator("main");
  await expect(main.getByText("refused", { exact: true })).toBeVisible();
  const columns = ACCEPTANCE_TREE.content.find((block) => block.type === "Columns")!;
  const first = (columns.props as unknown as { first: { props: { id: string } }[] }).first;
  const ids = [...ACCEPTANCE_TREE.content, ...first].map(({ props }) => `at-${props.id}`);
  expect(first.length).toBeGreaterThan(0);
  for (const id of ids) {
    await expect(main.locator(`[id="${id}"]`), id).toHaveCount(1);
    await expect(main.locator(`[id="${id}"]`), id).toHaveAttribute("data-block");
  }
  // No id twice on the page; the two blocks whose anchor cannot stand are shown without one.
  const all = await page.locator("[id]").evaluateAll((elements) => elements.map(({ id }) => id));
  expect(all.filter((id, index) => all.indexOf(id) !== index)).toEqual([]);
  for (const name of ["taken", "refused"]) {
    const block = main.locator('[data-block="rich-text"]').filter({ hasText: name });
    await expect(block).toBeVisible();
    expect(await block.getAttribute("id")).toBeNull();
  }
  for (const [name, id] of [
    ["The video", "at-acc-video"],
    ["The notice", "at-acc-notice"],
  ] as const) {
    await main.getByRole("link", { name }).click();
    await expect(page).toHaveURL(new RegExp(`#${id}$`));
    await expect(main.locator(`[id="${id}"]`)).toBeInViewport();
    await page.evaluate(() => scrollTo(0, 0));
  }
});

// Columns' space and alignment, and the products per row (#332, D-241). The first of each kind has
// none of the options, as a tree saved before them.
test.describe("columns and products per row", () => {
  const ROWS = "/default/e2e/cms-rows.test";
  type Box = { x: number; y: number; width: number; height: number };

  // A card in view prefetches its product's page, which the fixture origin may have no recording of
  // (as in fixture-origin/templates.spec.ts); these tests only measure the page itself.
  test.beforeEach(async ({ page }) => {
    await page.route("**/*", (route) =>
      route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
    );
  });

  async function open(page: Page, width: number) {
    await page.setViewportSize({ width, height: 900 });
    await page.goto(ROWS);
    await expect(page.locator('main [data-block="columns"]')).toHaveCount(3);
    await expect(page.locator('main [data-block^="product-"]')).toHaveCount(6);
  }
  const columns = (page: Page) =>
    page.locator('main [data-block="columns"]').evaluateAll((all) =>
      all.map((block) =>
        [...block.children].map((child) => {
          const { x, y, width, height } = child.getBoundingClientRect();
          return { x, y, width, height } as Box;
        }),
      ),
    );
  /** The first card's width in each grid and each carousel. */
  const cards = (page: Page) =>
    page
      .locator('main [data-block^="product-"] li:first-child [data-slot="product-card"]')
      .evaluateAll((all) => all.map((card) => Math.round(card.getBoundingClientRect().width)));

  test("on a wide screen", async ({ page }) => {
    await open(page, 1440);
    const [plain, small, large] = await columns(page);
    const space = ([first, second]: Box[]) => second!.x - (first!.x + first!.width);
    expect([plain!, small!, large!].map(space)).toEqual([32, 16, 48]);
    expect(plain![0]!.y).toBe(plain![1]!.y);
    const middle = (box: Box) => box.y + box.height / 2;
    expect(large![0]!.height).toBeLessThan(large![1]!.height);
    expect(middle(large![0]!)).toBeCloseTo(middle(large![1]!), 0);
    // 1376 px of column: 4, 3 and 5 to the row, in the grid and in the carousel.
    const widths = await cards(page);
    for (const [index, width] of [344, 458, 275, 344, 458, 275].entries()) {
      expect(Math.abs(widths[index]! - width), `block ${index}`).toBeLessThanOrEqual(1);
    }
  });

  test("on a tablet and a phone", async ({ page }) => {
    await open(page, 1024);
    // 960 px of column: the grid's three; the carousel's four, or the three it was given.
    expect(await cards(page)).toEqual([320, 320, 320, 240, 320, 240]);
    await open(page, 390);
    const stacked = await columns(page);
    for (const [first, second] of stacked) {
      expect(second!.y - (first!.y + first!.height)).toBe(32);
    }
    expect(new Set(await cards(page)).size).toBe(1);
  });

  test("a card's picture asks for a file at least as wide as the card", async ({ page }) => {
    for (const width of [390, 1024, 1440]) {
      await open(page, width);
      const images = page.locator('main [data-block^="product-"] li:first-child picture img');
      await expect(images).toHaveCount(6);
      for (const image of await images.all()) {
        await image.scrollIntoViewIfNeeded();
        await expect
          .poll(() => image.evaluate((img: HTMLImageElement) => img.currentSrc))
          .toMatch(/\/img\/\d+\//);
        const [file, box] = await image.evaluate((img: HTMLImageElement) => [
          Number(/\/img\/(\d+)\//.exec(img.currentSrc)![1]),
          img.getBoundingClientRect().width,
        ]);
        expect(file, `${width} px`).toBeGreaterThanOrEqual(box!);
      }
    }
  });
});
