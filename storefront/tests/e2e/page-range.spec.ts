import { expect, test } from "@playwright/test";
import type { Page, TestInfo } from "@playwright/test";

import { en } from "@/messages/en";

import { injectErrors, removeInjection } from "./support/fixture-origin";

// A page beyond a listing's last (#209; spec 03, sections 3.2 and 5), in both projects: the empty
// state with `noindex`, the listing's real count, and page links back to the first and the last
// page. "/e2e/paging" and the query "paging" hold the 50 products E2E-PAGE-01..50, three pages.
// - "magento": Magento answers page 9 with its input error.
// - "fixture-origin": the origin never records an answer with errors, so it is given Magento's own
//   answer (as local Magento 2.4.9 sends it) for exactly the page-9 request; the re-read of page 1
//   is a recording.

/** The `e2e/paging` category's uid in the recordings (Shubo_E2eFixtures). */
const PAGING_UID = "Mzg=";

const PAGE_9 = {
  CategoryProducts: {
    filter: { category_uid: { eq: PAGING_UID } },
    sort: { position: "ASC" },
    pageSize: 24,
    currentPage: 9,
  },
  SearchResults: { search: "paging", pageSize: 24, currentPage: 9 },
} as const;

const OUT_OF_RANGE = [
  {
    message: "currentPage value 9 specified is greater than the 3 page(s) available.",
    extensions: { category: "graphql-input" },
  },
];

async function beyondTheLast(testInfo: TestInfo, operation: keyof typeof PAGE_9) {
  if (testInfo.project.name !== "fixture-origin") return async () => {};
  // Every request until the test takes it back: the page and its metadata may each ask once.
  await injectErrors(operation, PAGE_9[operation], OUT_OF_RANGE, 1000);
  return () => removeInjection(operation, PAGE_9[operation]);
}

async function expectWayBack(page: Page, scope: string, path: string, query = "") {
  const main = page.locator(scope);
  await expect(main.locator('[data-slot="listing-empty"]')).toHaveText(en.listing.pageEmpty);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute("content", /noindex/);
  // Once the page has hydrated, the count is the one the page published, not the server HTML's.
  await page.waitForLoadState("networkidle");
  await expect(main.locator('[data-slot="listing-count"]')).toHaveText("50 products");

  const pagination = main.getByRole("navigation", { name: en.listing.pages });
  const href = (suffix: string) => `${path}${query ? `?${query}` : ""}${suffix}`;
  const pageLink = (n: number) =>
    pagination.getByRole("link", { name: en.listing.pageLabel.replace("{page}", String(n)) });
  await expect(pageLink(1)).toHaveAttribute("href", href(""));
  await expect(pageLink(3)).toHaveAttribute("href", href(query ? "&p=3" : "?p=3"));
  await expect(pagination.getByRole("link", { name: en.listing.previousLabel })).toHaveAttribute(
    "href",
    href(query ? "&p=3" : "?p=3"),
  );
  await expect(pagination.locator('[aria-current="page"]')).toHaveCount(0);
  // Beyond the last page "Next" leads nowhere: the design system's disabled link, without an href.
  const next = pagination.getByRole("link", { name: en.listing.nextLabel });
  await expect(next).toHaveAttribute("aria-disabled", "true");
  await expect(next).not.toHaveAttribute("href");

  await pageLink(1).click();
  await expect(page).toHaveURL((url) => url.pathname + url.search === href(""));
  await expect(
    main.locator('[data-slot="product-grid"] [data-slot="product-card"]').filter({ visible: true }),
  ).toHaveCount(24);
}

test("a category page beyond the last shows the real count and links back (#209)", async ({
  page,
}, testInfo) => {
  const restore = await beyondTheLast(testInfo, "CategoryProducts");
  try {
    const response = await page.goto("/e2e/paging?p=9");
    expect(response?.status()).toBe(200);
    // The panel keeps the category's facets.
    await expect(page.locator('aside [data-facet="color"]')).toBeVisible();
    await expectWayBack(page, 'main[data-template="category"]', "/e2e/paging");
  } finally {
    await restore();
  }
});

test("a search page beyond the last shows the real count and links back (#209)", async ({
  page,
}, testInfo) => {
  const restore = await beyondTheLast(testInfo, "SearchResults");
  try {
    const response = await page.goto("/search?q=paging&p=9");
    expect(response?.status()).toBe(200);
    await expectWayBack(page, 'main[data-template="search"]', "/search", "q=paging");
  } finally {
    await restore();
  }
});
