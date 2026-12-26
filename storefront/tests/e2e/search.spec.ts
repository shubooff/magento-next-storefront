import { expect, test } from "@playwright/test";

import { en } from "@/messages/en";
import { timeLeft } from "@/tests/e2e/support/time-left";

// Search (spec 03, section 5), in both projects: results in the listing parts categories use, the
// empty states, the search box and the command palette. Products are Shubo_E2eFixtures'; the
// query "downloadable" matches E2E Downloadable alone.

const fill = (message: string, values: Record<string, string | number>) =>
  message.replace(/\{(\w+)\}/g, (_, name: string) => String(values[name]));

let started = 0;
test.beforeEach(() => {
  started = Date.now();
});

test("a search renders its results with the listing components", async ({ page }) => {
  await page.goto("/search?q=downloadable");
  const main = page.locator('main[data-template="search"]');
  await expect(
    main.getByRole("heading", {
      level: 2,
      name: fill(en.search.resultsFor, { query: "downloadable" }),
    }),
  ).toBeVisible();
  await expect(main.getByText(fill(en.listing.countOne, { count: 1 }))).toBeVisible();
  const grid = main.getByRole("list", { name: en.listing.products });
  await expect(grid.locator('[data-slot="product-card"]')).toHaveCount(1);
  await expect(grid.getByRole("link", { name: "E2E Downloadable" })).toHaveAttribute(
    "href",
    "/e2e-download",
  );
  await expect(grid).toContainText(/\$[\d,]+\.\d{2}/);
  await expect(main.getByRole("searchbox", { name: en.search.label })).toHaveValue("downloadable");
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", "noindex, follow");
});

// The cards' names are h3; without it they follow "Filters", as if they were its (#711).
test("the results' cards come under a heading of their own", async ({ page }) => {
  await page.goto("/search?q=downloadable");
  await expect(page.locator('main [data-slot="product-card"]')).toHaveCount(1);
  const over = await page.locator("main").evaluate((main) => {
    const headings = [...main.querySelectorAll("h1, h2, h3")];
    const card = headings.findIndex((one) => one.closest('[data-slot="product-card"]'));
    return headings.slice(0, card).findLast((one) => one.tagName === "H2")?.textContent;
  });
  expect(over).toBe(en.listing.products);
});

test("a search without results and a short query suggest categories", async ({ page }) => {
  await page.goto("/search?q=qqzzxx");
  const main = page.locator('main[data-template="search"]');
  await expect(
    main.getByRole("heading", { name: fill(en.search.noResults, { query: "qqzzxx" }) }),
  ).toBeVisible();
  await expect(main.getByText(en.search.noResultsHelp)).toBeVisible();
  const browse = main.getByRole("navigation", { name: en.search.browse });
  await expect(browse.getByRole("link", { name: "Women", exact: true })).toHaveAttribute(
    "href",
    "/women",
  );

  await page.goto("/search?q=ab");
  await expect(main.getByText(fill(en.search.prompt, { min: 3 }))).toBeVisible();
  await expect(main.locator('[data-slot="product-card"]')).toHaveCount(0);
});

test("text typed into the search box before the page has finished loading is kept", async ({
  page,
}) => {
  // The box is in the static shell: type into it as soon as the response starts, before the query
  // arrives and before hydration (#192).
  await page.goto("/search", { waitUntil: "commit" });
  const box = page.locator("main").getByRole("searchbox", { name: en.search.label });
  await box.fill("downloadable");
  await page.waitForLoadState("load");
  await expect(box).toHaveValue("downloadable");
  await expect(box).toBeFocused();
  await box.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=downloadable$/);
  await expect(page.locator("main").getByRole("link", { name: "E2E Downloadable" })).toBeVisible();
  await expect(box).toHaveValue("downloadable");
});

test("text typed into the box while a results page loads is kept after focus leaves it", async ({
  page,
}) => {
  await page.goto("/search?q=qqzzxx", { waitUntil: "commit" });
  const box = page.locator("main").getByRole("searchbox", { name: en.search.label });
  await box.fill("downloadable");
  await box.press("Tab");
  await page.waitForLoadState("load");
  await expect(
    page
      .locator("main")
      .getByText(/qqzzxx/)
      .first(),
  ).toBeVisible();
  await expect(box).toHaveValue("downloadable");
});

test("a search opened from the palette on the search page shows its query in the box", async ({
  page,
}) => {
  await page.goto("/search?q=downloadable");
  const box = page.locator("main").getByRole("searchbox", { name: en.search.label });
  await expect(box).toHaveValue("downloadable");
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 500 });
  }).toPass();
  const input = page.getByRole("dialog").getByRole("combobox", { name: en.search.label });
  await input.fill("qqzzxx");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=qqzzxx$/);
  await expect(box).toHaveValue("qqzzxx");
});

test("the command palette suggests products and opens one with the keyboard", async ({ page }) => {
  await page.goto("/");
  // The palette opens only once the header has hydrated.
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 500 });
  }).toPass();
  const input = page.getByRole("dialog").getByRole("combobox", { name: en.search.label });
  await input.fill("downloadable");
  const option = page.getByRole("option", { name: "E2E Downloadable" });
  await expect(option).toBeVisible();
  // Each product suggestion shows its SKU in the data face.
  await expect(option.locator(".figure")).toHaveText(/^E2E-/);
  await expect(
    page.getByRole("option", { name: fill(en.search.seeAll, { query: "downloadable" }) }),
  ).toHaveAttribute("href", "/search?q=downloadable");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/e2e-download$/);
  await expect(page.getByRole("dialog")).toHaveCount(0);
});

test("the palette tells a screen reader how many suggestions there are, or that there are none (#771)", async ({
  page,
}) => {
  const product = (index: number) => ({
    uid: `p${index}`,
    sku: `S-${index}`,
    name: `Shirt ${index}`,
    // A recorded product: the palette prefetches what it lists.
    path: "/e2e-download",
    image: null,
  });
  const found: Record<string, number> = { shirts: 3, shirtsleeve: 1, blouses: 3, qqzzxx: 0 };
  await page.route("**/api/search/suggest?*", (route) => {
    const query = new URL(route.request().url()).searchParams.get("q") ?? "";
    const products = Array.from({ length: found[query] ?? 0 }, (_, index) => product(index));
    return route.fulfill({ json: { query, skuMatch: null, products, categories: [] } });
  });
  await page.goto("/");
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 500 });
  }).toPass();
  const dialog = page.getByRole("dialog");
  const input = dialog.getByRole("combobox", { name: en.search.label });
  // The region is there before anything is in it: one that arrives with its text may go unread.
  const status = dialog.locator('[data-slot="search-palette-status"]');
  await expect(status).toHaveRole("status");
  await expect(status).toBeEmpty();
  // Every text it has held, so that the same number after another query is seen to be said again.
  await status.evaluate((region) => {
    const said: string[] = [];
    (window as unknown as { said: string[] }).said = said;
    new MutationObserver(() => said.push(region.textContent ?? "")).observe(region, {
      childList: true,
      characterData: true,
      subtree: true,
    });
  });

  const many = fill(en.search.suggestionCountOther, { count: "3" });
  await input.fill("shirts");
  await expect(status).toHaveText(many);
  await input.fill("blouses");
  await expect(dialog.getByRole("option", { name: /blouses/ })).toBeVisible();
  await expect(status).toHaveText(many);
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { said: string[] }).said))
    .toEqual([many, "", many]);
  await input.fill("shirtsleeve");
  await expect(status).toHaveText(fill(en.search.suggestionCountOne, { count: "1" }));

  const none = fill(en.search.noSuggestions, { query: "qqzzxx" });
  await input.fill("qqzzxx");
  await expect(status).toHaveText(none);
  // Drawn as before, and read once.
  await expect(dialog.locator("p:visible", { hasText: none }).first()).toHaveAttribute(
    "aria-hidden",
    "true",
  );
  await input.fill("");
  await expect(status).toBeEmpty();
});

test("the palette shows each product's thumbnail, a category's parent and the keyboard hints", async ({
  page,
}) => {
  // The query and the results the canvas's Search boards draw (DS-9).
  // The product pages prefetched in full, by path: a request for the product route's page segment
  // (Next.js 16.4's segment-prefetch protocol), received in full. A link's shell prefetch asks only
  // for the route tree (`/_tree`), so it is never counted.
  const prefetched = new Set<string>();
  page.on("requestfinished", (request) => {
    const segment = request.headers()["next-router-segment-prefetch"] ?? "";
    if (segment.endsWith("/x-product/$d$urlKey/__PAGE__")) {
      prefetched.add(new URL(request.url()).pathname);
    }
  });
  await page.goto("/");
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 500 });
  }).toPass();
  const dialog = page.getByRole("dialog", { name: en.search.title });
  await dialog.getByRole("combobox", { name: en.search.label }).fill("linen");
  const products = dialog.getByRole("group", { name: en.search.products }).getByRole("option");
  await expect(products).toHaveCount(6);
  for (const option of await products.all()) {
    // A 32 × 40 thumbnail from the resizer, decorative beside the product's name.
    const image = option.locator("img");
    await expect(image).toHaveAttribute("alt", "");
    await expect(image).toHaveAttribute("src", /\/img\/\d+\//);
    expect(await image.boundingBox()).toMatchObject({ width: 32, height: 40 });
  }
  await expect(dialog.getByRole("option", { name: "The Linen Edit Collections" })).toHaveAttribute(
    "href",
    "/collections/the-linen-edit",
  );
  await expect(dialog.locator('[data-slot="search-palette-hints"]')).toContainText(
    en.search.skuFirst,
  );
  // The field has no browser-drawn clear button (Chromium does not compute styles of that
  // pseudo-element for a script, so the stylesheet's rule is read).
  expect(
    await page.evaluate(() => {
      const rules = (list: CSSRuleList): CSSStyleRule[] =>
        [...list].flatMap((rule) =>
          rule instanceof CSSStyleRule
            ? [rule]
            : "cssRules" in rule
              ? rules((rule as CSSGroupingRule).cssRules)
              : [],
        );
      return [...document.styleSheets].some((sheet) =>
        rules(sheet.cssRules).some(
          (rule) =>
            rule.selectorText.includes('[type="search"]::-webkit-search-cancel-button') &&
            rule.style.appearance === "none",
        ),
      );
    }),
  ).toBe(true);

  await dialog.getByRole("option", { name: fill(en.search.seeAll, { query: "linen" }) }).click();
  await expect(page).toHaveURL(/\/search\?q=linen$/);
  const main = page.locator('main[data-template="search"]');
  const cards = main.locator('[data-slot="product-grid"] [data-slot="product-card"]');
  await expect(cards).toHaveCount(6);
  // Every card in view once, so the product pages its links prefetch in full are recorded too (the
  // design tests' lab run loads this page with prefetching on). The first row's links prefetch in
  // full at once, the last row's once scrolling stops with them in view (spec 02, section 7). The
  // test waits for those six prefetches, not for the network to fall quiet, which in-view
  // prefetches on a loaded machine can put off past the test's timeout (#355). A page the palette
  // already prefetched in full (its selected option) is in the router's cache, so the grid does not
  // ask for it again: every full prefetch since the test began counts. The page's other prefetches
  // are its filter links' shells (the header's and footer's went out on the home page); the test no
  // longer waits for them, so a recording run records only the product pages from here.
  await main.locator('[data-slot="product-grid"] > li').last().scrollIntoViewIfNeeded();
  const paths = await cards
    .locator("h3 a")
    .evaluateAll((links) =>
      links.map((link) => new URL((link as HTMLAnchorElement).href).pathname),
    );
  expect(paths).toHaveLength(6);
  await expect
    .poll(() => paths.filter((path) => !prefetched.has(path)), {
      message: "the product pages not yet prefetched in full",
      timeout: timeLeft(started),
    })
    .toEqual([]);
});

test("the command palette finds a product by its exact SKU", async ({ page }) => {
  await page.goto("/");
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 500 });
  }).toPass();
  await page.getByRole("combobox", { name: en.search.label }).fill("E2E-GROUPED");
  const first = page.getByRole("option").first();
  await expect(first).toContainText("E2E Grouped");
  await expect(first).toContainText(fill(en.search.skuMatch, { sku: "E2E-GROUPED" }));
  await expect(first).toHaveAttribute("aria-selected", "true");
});

test("Enter while a newer query loads searches for it, not for the last answer", async ({
  page,
}) => {
  await page.goto("/");
  await expect(async () => {
    await page.keyboard.press("ControlOrMeta+k");
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 500 });
  }).toPass();
  const input = page.getByRole("combobox", { name: en.search.label });
  await input.fill("E2E-GROUPED");
  await expect(page.getByRole("option", { name: /E2E Grouped/ })).toHaveAttribute(
    "aria-selected",
    "true",
  );
  // Within the debounce, the E2E Grouped answer is still shown, but it is not this query's.
  await input.fill("downloadable");
  await input.press("Enter");
  await expect(page).toHaveURL(/\/search\?q=downloadable$/);
});

test("the header's search button opens the palette, and is a link to the search page", async ({
  page,
}) => {
  await page.goto("/");
  const button = page.getByRole("banner").getByRole("link", { name: en.search.open });
  await expect(button).toHaveAttribute("href", "/search");
  // From lg the box shows the shortcut of the visitor's platform once the header has hydrated.
  const apple = await page.evaluate(() =>
    /Mac|iPhone|iPad|iPod/.test(navigator.platform || navigator.userAgent),
  );
  await expect(button.locator("kbd")).toHaveText(
    apple ? en.search.shortcutKey : en.search.shortcutKeyOther,
  );
  await expect(async () => {
    await button.click();
    await expect(page.getByRole("dialog")).toBeVisible({ timeout: 500 });
  }).toPass();
  await expect(page).toHaveURL(/\/$/);
});

test("the suggest endpoint answers short queries from the CDN's cache rules", async ({
  request,
}) => {
  const short = await request.get("/api/search/suggest?q=ab");
  expect(short.headers()["cache-control"]).toBe("public, s-maxage=60");
  expect(await short.json()).toEqual({ query: "ab", skuMatch: null, products: [], categories: [] });

  const answered = await request.get("/api/search/suggest?q=Downloadable");
  expect(answered.headers()["cache-control"]).toBe("public, s-maxage=60");
  expect(await answered.json()).toMatchObject({
    query: "downloadable",
    products: [{ sku: "E2E-DOWNLOAD", name: "E2E Downloadable", path: "/e2e-download" }],
  });
});
