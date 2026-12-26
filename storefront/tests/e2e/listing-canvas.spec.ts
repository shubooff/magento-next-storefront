import { expect, test } from "@playwright/test";
import type { Page } from "@playwright/test";

import { en } from "@/messages/en";
import { hydrated } from "./support/hydration";

// The listing as the canvas's Category boards draw it (#225): the card's attributes (the demo lists
// material and fit, D-091), the facets as disclosures with colour swatches, and the drawer's footer. The demo catalogue's `/women` (Shubo_SampleCatalog)
// for the cards and the long colour facet; `/e2e/paging` of Shubo_E2eFixtures (50 products, 25 Black,
// 25 White) for the drawer's counts.

const CATEGORY = "/e2e/paging";
const grid = (page: Page) =>
  page
    .locator('main[data-template="category"] [data-slot="product-grid"]')
    .filter({ visible: true });
const card = (page: Page, sku: string) =>
  grid(page).locator(`[data-slot="product-card"][data-sku="${sku}"]`);
const count = (template: string, n: number) => template.replace("{count}", String(n));
const chips = (page: Page) => page.locator('[data-slot="filter-chip"]').filter({ visible: true });

/** Waits until no request has started or ended for a second, so the recordings hold every prefetch. */
function trackRequests(page: Page) {
  let last = Date.now();
  const touch = () => {
    last = Date.now();
  };
  page.on("request", touch);
  page.on("requestfinished", touch);
  page.on("requestfailed", touch);
  return async () => {
    await expect.poll(() => Date.now() - last >= 1000, { timeout: 15_000 }).toBe(true);
  };
}

test("a card shows the attributes Magento lists for it, and no stock", async ({ page }) => {
  const settled = trackRequests(page);
  await page.goto("/women");
  const details = (sku: string) => card(page, sku).locator('[data-slot="product-card-details"]');
  await expect(details("W-TRS-04")).toHaveText("Linen · Relaxed");
  // Shoes have a material and no fit; the bundle has neither, so it shows no line.
  await expect(details("W-SHO-01")).toHaveText("Leather");
  await expect(details("W-BND-01")).toHaveCount(0);
  // Listings are cached and public; stock is read at request time, so no card names it.
  await expect(grid(page)).not.toContainText(/in stock|out of stock|sold out|only \d+ left/i);
  // Colour swatches as dots: an image swatch (tartan) too, never sizes as text.
  const tartan = card(page, "W-TRS-07").getByRole("list", { name: "Colour" });
  await expect(tartan.getByRole("listitem")).toHaveCount(1);
  await expect(tartan.getByRole("img")).toHaveCount(0);
  await expect(tartan.locator("img")).toHaveCount(1);
  await settled();
});

test("the first five facets start open and a long one folds after eight options", async ({
  page,
}) => {
  const settled = trackRequests(page);
  await page.goto("/women");
  const facets = page.locator('aside [data-slot="filter-panel"] > details[data-facet]');
  await expect(page.locator('aside [data-facet="color"]')).toBeVisible();
  const open = await facets.evaluateAll((all) =>
    all.map((facet) => (facet as HTMLDetailsElement).open),
  );
  expect(open.slice(0, 5)).toEqual([true, true, true, true, true]);
  expect(open.slice(5).every((value) => !value)).toBe(true);
  const colour = page.locator('aside [data-facet="color"]');
  const options = colour.locator('[data-slot="filter-option"]').filter({ visible: true });
  await expect(options).toHaveCount(8);
  const total = await colour.locator('[data-slot="filter-option"]').count();
  const more = colour.locator('[data-slot="facet-more"] > summary');
  await expect(more).toHaveText(count(en.listing.facetMore, total - 8), { useInnerText: true });
  await more.click();
  await expect(options).toHaveCount(total);
  await expect(more).toHaveText(en.listing.facetLess, { useInnerText: true });
  await settled();
});

test("colour options show their swatch beside the name, and other facets none", async ({
  page,
}) => {
  const settled = trackRequests(page);
  await page.goto("/women");
  const colour = page.locator('aside [data-facet="color"]');
  await expect(colour).toBeVisible();
  const black = colour.getByRole("link", { name: /^Black\b/ });
  await expect(black.locator('[data-slot="facet-swatch"]')).toHaveCSS(
    "background-color",
    "rgb(28, 28, 28)",
  );
  // Tartan is an image swatch: its thumbnail through the image loader.
  // It is past the eighth colour, in the folded list.
  const tartan = colour.getByRole("link", { name: /^Tartan\b/, includeHidden: true });
  await expect(tartan.locator("img")).toHaveCount(1);
  // Sizes are text swatches and the price ranges have none: no dot.
  await expect(page.locator('aside [data-facet="size"] [data-slot="facet-swatch"]')).toHaveCount(0);
  await expect(page.locator('aside [data-facet="price"] [data-slot="facet-swatch"]')).toHaveCount(
    0,
  );
  await settled();
});

test("a facet the shopper opened stays open while a filter in it is chosen and removed", async ({
  page,
}) => {
  const settled = trackRequests(page);
  await page.goto("/women");
  const panel = page.locator('aside [data-slot="filter-panel"]');
  await expect(panel.locator('[data-facet="color"]')).toBeVisible();
  const isOpen = (locator: ReturnType<Page["locator"]>) =>
    locator.evaluate((details) => (details as HTMLDetailsElement).open);

  // The sixth facet starts closed: open it, choose its first option, then remove it again.
  // By its code: a refined listing leaves out the facets its products lack, so positions change.
  const code = await panel.locator("> details[data-facet]").nth(5).getAttribute("data-facet");
  const sixth = panel.locator(`> details[data-facet="${code}"]`);
  expect(await isOpen(sixth)).toBe(false);
  await sixth.locator("> summary").click();
  // A facet with an active filter keeps the default listing's options, so the first stays first.
  const option = sixth.locator('[data-slot="filter-option"]').first();
  const href = await option.getAttribute("href");
  // A click before hydration follows the plain link: a full page load, which closes the facet.
  await hydrated(option);
  await option.click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === href);
  await expect(option).toHaveAttribute("aria-current", "true");
  await option.click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === "/women");
  await expect(option).not.toHaveAttribute("aria-current", "true");
  expect(await isOpen(sixth)).toBe(true);

  // The same inside a facet's "Show N more" list.
  const colour = panel.locator('[data-facet="color"]');
  const more = colour.locator('[data-slot="facet-more"]');
  await more.locator("> summary").click();
  const ninth = more.locator('[data-slot="filter-option"]').first();
  const ninthHref = await ninth.getAttribute("href");
  await ninth.click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === ninthHref);
  await expect(ninth).toHaveAttribute("aria-current", "true");
  await ninth.click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === "/women");
  expect(await isOpen(more)).toBe(true);
  expect(await isOpen(colour)).toBe(true);
  await settled();
});

// #748: what the shopper opens or closes the moment the panel is there, before the app's scripts have
// run, is still so once the page is live. The page itself clicks, as soon as the panel's HTML has
// been read: a test's own click comes too late for it.
for (const [name, url] of [
  ["a category", "/women"],
  ["a refined category", "/women/clothing?color=4"],
  ["search", "/search?q=linen"],
] as const) {
  test(`a facet opened or closed at once stays so: ${name}`, async ({ page }) => {
    // Only the page itself is measured: the products its cards prefetch need no recording.
    await page.route("**/*", (route) =>
      route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
    );
    await page.addInitScript(() => {
      const click = () => {
        // The panel is whole once something follows its column.
        const aside = document.querySelector("main aside:has(details[data-facet])");
        if (!aside?.nextElementSibling) return;
        observer.disconnect();
        const facets = [...aside.querySelectorAll<HTMLDetailsElement>("details[data-facet]")];
        const clicked = [facets.find((facet) => !facet.open), facets[0]].filter(
          (facet) => facet !== undefined,
        );
        for (const facet of clicked) facet.querySelector("summary")!.click();
        (window as unknown as { __clicked: string[] }).__clicked = clicked.map(
          (facet) => facet.dataset.facet!,
        );
      };
      const observer = new MutationObserver(click);
      observer.observe(document, { childList: true, subtree: true });
    });
    await page.goto(url);
    const panel = page.locator('aside [data-slot="filter-panel"]');
    // The real panel, with its prices, live.
    await expect(panel).not.toHaveAttribute("aria-busy");
    await hydrated(panel.locator('[data-slot="filter-option"]').first());
    const clicked = await page.evaluate(
      () => (window as unknown as { __clicked: string[] }).__clicked,
    );
    expect(clicked, "the listing needs a sixth facet, which starts closed").toHaveLength(2);
    const [opened, closed] = clicked;
    await expect(panel.locator(`[data-facet="${opened}"]`)).toHaveJSProperty("open", true);
    await expect(panel.locator(`[data-facet="${closed}"]`)).toHaveJSProperty("open", false);
  });
}

test.describe("below lg", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test("the drawer's footer clears the filters and shows Magento's count", async ({ page }) => {
    const settled = trackRequests(page);
    await page.goto(CATEGORY);
    const trigger = page.locator('[data-slot="filter-drawer-trigger"]');
    await trigger.click();
    const drawer = page.getByRole("dialog", { name: en.listing.filters });
    const show = drawer.locator('[data-slot="filter-drawer-show"]');
    const clear = drawer.locator('[data-slot="filter-drawer-clear"]');
    await expect(show).toHaveText(count(en.listing.showResultsOther, 50));
    await expect(clear).toBeDisabled();

    // A tap applies at once; the drawer stays open and its count follows Magento's total.
    await drawer.getByRole("link", { name: /^Black\b/ }).click();
    await expect(page).toHaveURL((url) => url.pathname + url.search === `${CATEGORY}?color=4`);
    await expect(show).toHaveText(count(en.listing.showResultsOther, 25));
    await expect(page.locator('[data-slot="listing-count"]').filter({ visible: true })).toHaveText(
      count(en.listing.countOther, 25),
    );
    await expect(grid(page).locator('[data-slot="product-card"]')).toHaveCount(24);
    await expect(drawer).toBeVisible();

    // "Clear all" goes back to the whole listing and stays in the drawer.
    await clear.click();
    await expect(page).toHaveURL((url) => url.pathname + url.search === CATEGORY);
    await expect(show).toHaveText(count(en.listing.showResultsOther, 50));
    await expect(clear).toBeDisabled();

    // "Show N products" closes the drawer.
    await show.click();
    await expect(drawer).toBeHidden();
    await expect(trigger).toBeFocused();
    await settled();
  });
});

// The Category boards' states (DS-7, #249): Women › Clothing refined by Colour: Black, and by
// Trousers & jeans with Lilac, which Magento counts 0. The design tests (`pnpm test:design --page
// category`) compare them with their boards; these check what the boards cannot.
test.describe("the Category boards' states", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  const CLOTHING = "/women/clothing";
  const shownCount = (page: Page) =>
    page.locator('main [data-slot="listing-count"]').filter({ visible: true });

  test("the refine view's count in the server HTML is its listing's, with the app's scripts blocked (#241)", async ({
    page,
  }) => {
    await page.route("**/_next/static/**", (route) =>
      route.request().resourceType() === "script" ? route.abort() : route.continue(),
    );
    await page.goto(`${CLOTHING}?color=4`);
    const cards = grid(page).locator('[data-slot="product-card"]');
    await expect(cards).toHaveCount(16);
    await expect(shownCount(page)).toHaveText("16 products");
    // The default view's count, from its static shell.
    await page.goto(CLOTHING);
    await expect(shownCount(page)).toHaveText("46 products");
    await expect(page.locator('[data-slot="listing-range"]').filter({ visible: true })).toHaveText(
      "1–24 of 46",
    );
  });

  test("a chip is removed by keyboard, and the empty state clears every filter", async ({
    page,
  }) => {
    const settled = trackRequests(page);
    await page.goto(`${CLOTHING}?category_uid=OQ%3D%3D&color=22`);
    await expect(shownCount(page)).toHaveText("0 products");
    await expect(page.locator('[data-slot="listing-empty"]')).toHaveText(en.listing.noResults);
    await expect(page.locator('[data-slot="filter-drawer-trigger"]')).toHaveText(
      en.listing.showFiltersCount.replace("{count}", "2"),
    );
    const lilac = page.getByRole("link", {
      name: en.listing.removeFilter.replace("{filter}", "Colour: Lilac"),
    });
    await lilac.focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(
      (url) => url.pathname + url.search === `${CLOTHING}?category_uid=OQ%3D%3D`,
    );
    await expect(shownCount(page)).toHaveText("8 products");
    await expect(chips(page)).toHaveText(["Category: Trousers & jeans"]);
    await settled();
  });
});

test.describe("at 320 px", () => {
  test.use({ viewport: { width: 320, height: 640 } });

  test("a deep breadcrumb stays on one line inside the page, its crumbs cut, not the page widened", async ({
    page,
  }) => {
    const settled = trackRequests(page);
    await page.goto("/women/clothing/trousers-jeans");
    const trail = page.locator('main nav[aria-label="Breadcrumb"]');
    await expect(trail).toBeVisible();
    // One line (18 px), within the 288 px column. Read the box until it holds: the trail can be
    // rendered again between the visibility check and the read, and then has no box (CI, #435).
    await expect(async () => {
      const box = await trail.boundingBox();
      expect(box).not.toBeNull();
      expect(box!.height).toBeLessThanOrEqual(18);
      expect(box!.x + box!.width).toBeLessThanOrEqual(320 - 16);
    }).toPass({ timeout: 5_000 });
    for (const link of await trail.getByRole("link").all()) {
      const right = await link.evaluate((element) => element.getBoundingClientRect().right);
      expect(right).toBeLessThanOrEqual(320 - 16);
    }
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBeLessThanOrEqual(
      320,
    );
    await settled();
  });
});

/** Refuses the links' prefetches: at these windows they ask for pages that are not recorded. */
const refusePrefetches = (page: Page) =>
  page
    .context()
    .route("**/*", (route) =>
      route.request().headers()["next-router-prefetch"] ? route.abort() : route.fallback(),
    );

// #791, D-254: only the page's own name is ever cut, and the first parts leave whole.
for (const [width, path, parts, cut] of [
  [390, "/linen-chore-jacket", ["Home", "Women", "Clothing", "Outerwear"], true],
  [320, "/linen-chore-jacket", ["Home", "…", "Outerwear"], false],
  [1280, "/linen-chore-jacket", ["Home", "Women", "Clothing", "Outerwear"], false],
  [390, "/women/clothing/trousers-jeans", ["Home", "Women", "Clothing"], false],
] as const) {
  test(`the breadcrumb of ${path} at ${width} px cuts no part but the last`, async ({ page }) => {
    await refusePrefetches(page);
    await page.setViewportSize({ width, height: 844 });
    await page.goto(path);
    const trail = page.locator('main nav[aria-label="Breadcrumb"]').filter({ visible: true });
    await expect(trail).toHaveCount(1);
    const items = trail.locator("li").filter({ visible: true });
    await expect(items).toHaveCount(parts.length + 1);
    const read = await items.evaluateAll((nodes) =>
      nodes.map((node) => {
        const text = (node.querySelector("a, span") ?? node) as HTMLElement;
        return { text: node.textContent, cut: text.scrollWidth > text.clientWidth };
      }),
    );
    expect(read.slice(0, -1)).toEqual(parts.map((text) => ({ text, cut: false })));
    expect(read.at(-1)!.cut).toBe(cut);
  });
}

// The review of #805: an estimate that is too narrow (another script, a fallback font) costs the
// ancestors their letters, never the page's whole name.
test("the page keeps about eight letters of its name when the parts are wider than estimated", async ({
  page,
}) => {
  await refusePrefetches(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/linen-chore-jacket");
  const trail = page.locator('main nav[aria-label="Breadcrumb"]').filter({ visible: true });
  await expect(trail).toHaveCount(1);
  await hydrated(trail.getByRole("link").first());
  const name = trail.locator('[data-slot="breadcrumb-page"]');
  const width = await trail.evaluate((nav) => {
    nav.querySelector<HTMLElement>("li:nth-last-child(2) a")!.style.letterSpacing = "20px";
    return nav.querySelector('[data-slot="breadcrumb-page"]')!.getBoundingClientRect().width;
  });
  expect(width).toBeGreaterThanOrEqual(55);
  const [box, line] = [await name.boundingBox(), await trail.boundingBox()];
  expect(box!.x + box!.width).toBeLessThanOrEqual(line!.x + line!.width + 1);
});

// #782, D-254: "From" beside a price does not make its line higher.
test("the lines above the prices of one row are at one height, with and without From", async ({
  page,
}) => {
  await refusePrefetches(page);
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.goto("/women/clothing/dresses");
  const feet = page.locator('[data-slot="product-grid"] [data-slot="product-card-foot"]');
  await expect(feet.first()).toBeVisible();
  const row = await feet.evaluateAll((nodes) =>
    nodes.slice(0, 4).map((node) => ({
      top: node.getBoundingClientRect().top,
      from: node.textContent!.includes("From"),
    })),
  );
  expect(new Set(row.map(({ from }) => from)).size).toBe(2);
  expect(new Set(row.map(({ top }) => top)).size).toBe(1);
});

// #788, D-254: the first products are in view under a category's banner.
for (const [width, height, banner] of [
  [1440, 900, 320],
  [768, 1024, 352],
] as const) {
  test(`the Sale page's banner is ${banner} px high at ${width} px`, async ({ page }) => {
    await refusePrefetches(page);
    await page.setViewportSize({ width, height });
    await page.goto("/sale");
    const image = page.locator('[data-slot="category-block"] [data-block="image"] img');
    await expect(image).toBeVisible();
    expect((await image.boundingBox())!.height).toBe(banner);
    const first = page.locator('[data-slot="product-card"]').filter({ visible: true }).first();
    await expect(first).toBeVisible();
    expect((await first.boundingBox())!.y).toBeLessThan(height - 100);
  });
}

test("the toolbar's one live region announces the count after a filter, and only then", async ({
  page,
}) => {
  const settled = trackRequests(page);
  await page.goto(CATEGORY);
  const announcer = page.locator('[data-slot="listing-announcer"]').filter({ visible: true });
  await expect(announcer).toHaveCount(1);
  await expect(announcer).toHaveAttribute("aria-live", "polite");
  await expect(announcer).toHaveText("");
  // The same element after the navigation: a region that mounts anew is not announced.
  await announcer.evaluate((element) => {
    (element as HTMLElement & { __kept?: boolean }).__kept = true;
  });
  const panel = page.locator('aside [data-slot="filter-panel"]');
  const black = panel.getByRole("link", { name: /^Black\b/ });
  // A click before hydration follows the plain link: a full page load, whose new region is silent.
  await hydrated(black);
  await black.click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === `${CATEGORY}?color=4`);
  await expect(announcer).toHaveText(count(en.listing.countOther, 25));
  expect(
    await announcer.evaluate((element) => (element as HTMLElement & { __kept?: boolean }).__kept),
  ).toBe(true);
  await settled();
});

// #782, D-254: the same on the product page, whose figures stand on a 24 px line.
test('a product\'s price with "From" is no higher than its figure', async ({ page }) => {
  await refusePrefetches(page);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/sock-trio");
  const price = page.locator('[data-slot="product-price"] p').filter({ visible: true });
  await expect(price).toContainText("From");
  expect((await price.boundingBox())!.height).toBe(24);
});
