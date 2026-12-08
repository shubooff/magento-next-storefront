import { beforeEach, describe, expect, it, vi } from "vitest";

import { fetchCategoryProducts } from "@/lib/catalog/operations";
import { readListingPage } from "@/lib/catalog/page-range";
import type { ProductListing } from "@/lib/catalog/types";
import { MagentoGraphQLError, MagentoServerError } from "@/lib/magento/magento";
import { fetchSearchResults } from "@/lib/search/operations";
import { storeFromCode } from "@/lib/store/request";

// A page beyond a listing's last (#209): the category and search fetchers keep Magento's count,
// page count, facets and sorts, from a re-read of page 1, and return no products.

const magento = vi.hoisted(() => vi.fn());
vi.mock("@/lib/magento/magento", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/magento/magento")>()),
  magento,
}));

const store = () => storeFromCode("default");

/** Magento 2.4.9's answer to `currentPage: 9` on a three-page listing. */
const outOfRange = (operation: string, page = 9) =>
  new MagentoGraphQLError("input error", { operation }, [
    {
      message: `currentPage value ${page} specified is greater than the 3 page(s) available.`,
      category: "graphql-input",
    },
  ]);

const colour = {
  attribute_code: "color",
  label: "Colour",
  options: [{ label: "Black", value: "4", count: 25 }],
};

/** Page 1 of a 50-product listing, as Magento answers it. */
const firstPage = {
  products: {
    total_count: 50,
    page_info: { current_page: 1, page_size: 24, total_pages: 3 },
    sort_fields: { default: "position", options: [{ label: "Product Name", value: "name" }] },
    aggregations: [colour],
    items: [
      {
        uid: "MQ==",
        sku: "E2E-PAGE-01",
        name: "E2E Page 01",
        url_key: "e2e-page-01",
        small_image: null,
        price_range: {
          minimum_price: { regular_price: { value: 11 }, final_price: { value: 11 } },
          maximum_price: { final_price: { value: 11 } },
        },
      },
    ],
  },
};

beforeEach(() => {
  magento.mockReset();
});

function expectBeyond(listing: ProductListing, page: number) {
  expect(listing.products).toEqual([]);
  expect(listing.currentPage).toBe(page);
  expect(listing.totalCount).toBe(50);
  expect(listing.totalPages).toBe(3);
  expect(listing.facets.map((facet) => facet.code)).toEqual(["color"]);
  expect(listing.sorts.map((sort) => sort.value)).toEqual(["name"]);
}

describe("fetchCategoryProducts beyond the last page", () => {
  it("re-reads page 1 of the same filters and sort for the count, without its products", async () => {
    magento.mockRejectedValueOnce(outOfRange("CategoryProducts"));
    magento.mockResolvedValueOnce({ data: firstPage, errors: [] });
    const listing = await fetchCategoryProducts(store(), "Mzg=", {
      page: 9,
      sort: { field: "name", direction: "DESC" },
      filters: { color: ["4"] },
    });
    expectBeyond(listing, 9);
    expect(magento).toHaveBeenCalledTimes(2);
    const asked = {
      filter: { category_uid: { eq: "Mzg=" }, color: { eq: "4" } },
      sort: { name: "DESC" },
      pageSize: 24,
    };
    expect(magento.mock.calls[0]?.[1]).toEqual({ ...asked, currentPage: 9 });
    expect(magento.mock.calls[1]?.[1]).toEqual({ ...asked, currentPage: 1 });
    expect(magento.mock.calls[1]?.[2]).toMatchObject({ method: "GET" });
  });

  it("answers a page in range with one request", async () => {
    magento.mockResolvedValueOnce({ data: firstPage, errors: [] });
    const listing = await fetchCategoryProducts(store(), "Mzg=", {
      page: 1,
      sort: null,
      filters: {},
    });
    expect(magento).toHaveBeenCalledTimes(1);
    expect(listing.products).toHaveLength(1);
    expect(magento.mock.calls[0]?.[1]).toMatchObject({ sort: { position: "ASC" }, currentPage: 1 });
  });
});

describe("fetchSearchResults beyond the last page", () => {
  it("re-reads page 1 of the same search for the count, without its products", async () => {
    magento.mockRejectedValueOnce(outOfRange("SearchResults"));
    magento.mockResolvedValueOnce({ data: firstPage, errors: [] });
    const results = await fetchSearchResults(store(), "paging", {
      page: 9,
      sort: null,
      filters: {},
    });
    expect(results.query).toBe("paging");
    expectBeyond(results.listing, 9);
    // The re-read is the plain search's own request, which Varnish already holds.
    expect(magento.mock.calls[1]?.[1]).toEqual({ search: "paging", pageSize: 24, currentPage: 1 });
  });
});

describe("readListingPage", () => {
  const read = vi.fn<(page: number) => Promise<ProductListing>>();
  const listing = { totalCount: 50, currentPage: 1, products: [] } as unknown as ProductListing;

  beforeEach(() => {
    read.mockReset();
  });

  it("passes on any other error without a re-read", async () => {
    const failure = new MagentoServerError("down", { operation: "SearchResults", status: 503 }, []);
    read.mockRejectedValueOnce(failure);
    await expect(readListingPage(9, read)).rejects.toBe(failure);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("passes on an input error about something else", async () => {
    const failure = new MagentoGraphQLError("input error", { operation: "SearchResults" }, [
      { message: "Invalid sort field", category: "graphql-input" },
    ]);
    read.mockRejectedValueOnce(failure);
    await expect(readListingPage(9, read)).rejects.toBe(failure);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("never re-reads page 1 itself", async () => {
    const failure = outOfRange("SearchResults", 1);
    read.mockRejectedValueOnce(failure);
    await expect(readListingPage(1, read)).rejects.toBe(failure);
    expect(read).toHaveBeenCalledTimes(1);
  });

  it("lets a failing re-read fail, so the listing's hole degrades", async () => {
    const failure = new MagentoServerError("down", { operation: "SearchResults", status: 503 }, []);
    read.mockRejectedValueOnce(outOfRange("SearchResults")).mockRejectedValueOnce(failure);
    await expect(readListingPage(9, read)).rejects.toBe(failure);
  });

  it("does not depend on the wording of Magento's message beyond `currentPage`", async () => {
    read
      .mockRejectedValueOnce(
        new MagentoGraphQLError("input error", { operation: "SearchResults" }, [
          { message: "currentPage is out of range", category: "graphql-input" },
        ]),
      )
      .mockResolvedValueOnce(listing);
    expect(await readListingPage(4, read)).toMatchObject({ totalCount: 50, currentPage: 4 });
    expect(read.mock.calls.map(([page]) => page)).toEqual([4, 1]);
  });
});
