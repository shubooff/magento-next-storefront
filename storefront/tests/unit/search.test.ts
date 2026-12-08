import { NextRequest } from "next/server";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { GET } from "@/app/api/search/suggest/route";
import { MagentoGraphQLError, MagentoServerError, MagentoUnavailable } from "@/lib/magento/magento";
import { fetchSearchResults, fetchSuggestions } from "@/lib/search/operations";
import { searchRefinement, searchSorts } from "@/lib/search/refine";
import {
  isSearchable,
  queryFromSegment,
  querySegment,
  MAX_QUERY_LENGTH,
  normaliseQuery,
  searchUrl,
  skuCandidates,
  suggestQuery,
  suggestUrl,
} from "@/lib/search/request";
import { storeFromCode } from "@/lib/store/request";

const magento = vi.hoisted(() => vi.fn());
vi.mock("@/lib/magento/magento", async (importActual) => ({
  ...(await importActual<typeof import("@/lib/magento/magento")>()),
  magento,
}));

const store = () => storeFromCode("default");

function answer(data: unknown) {
  magento.mockResolvedValueOnce({ data, errors: [] });
}

const item = (uid: string, sku: string, name: string) => ({
  uid,
  sku,
  name,
  url_key: sku.toLowerCase(),
});

function suggest(q: string | null) {
  const url = new URL("http://shop.test/api/search/suggest");
  if (q !== null) url.searchParams.set("q", q);
  return GET(new NextRequest(url, { headers: { host: "shop.test" } }));
}

beforeEach(() => {
  magento.mockReset();
});

describe("the query rules", () => {
  it("trims, collapses whitespace and cuts long input", () => {
    expect(normaliseQuery("  linen \t  shirt \n")).toBe("linen shirt");
    expect(normaliseQuery(["dress", "shirt"])).toBe("dress");
    expect(normaliseQuery(undefined)).toBe("");
    expect(Array.from(normaliseQuery("é".repeat(MAX_QUERY_LENGTH + 20)))).toHaveLength(
      MAX_QUERY_LENGTH,
    );
  });

  it("lower-cases the suggest query and tries the SKU as typed and upper-cased", () => {
    expect(suggestQuery(" W-DRS-07 ")).toBe("w-drs-07");
    expect(skuCandidates("w-drs-07")).toEqual(["w-drs-07", "W-DRS-07"]);
    expect(skuCandidates("123")).toEqual(["123"]);
  });

  it("searches from three characters", () => {
    expect(isSearchable("ab")).toBe(false);
    expect(isSearchable("abc")).toBe(true);
    expect(isSearchable("日本語")).toBe(true);
  });

  it("builds the search and suggest URLs", () => {
    expect(searchUrl("  Linen & co ")).toBe("/search?q=Linen%20%26%20co");
    expect(searchUrl("   ")).toBe("/search");
    expect(suggestUrl(" Linen  Shirt")).toBe("/api/search/suggest?q=linen%20shirt");
  });
});

describe("the query's path segment (D-078)", () => {
  it("round-trips any normalised query, % and / included, with URL-safe characters only", () => {
    for (const query of ["dress", "100%", "a%2541", "Linen / co", "日本語 ✓", "x".repeat(100)]) {
      const segment = querySegment(query);
      expect(segment).toMatch(/^[A-Za-z0-9_-]+$/);
      expect(queryFromSegment(segment)).toBe(query);
    }
  });

  it("rejects what the proxy never writes", () => {
    expect(queryFromSegment("ab%25")).toBeNull();
    expect(queryFromSegment(querySegment("ab"))).toBeNull();
    expect(queryFromSegment(querySegment(" dress "))).toBeNull();
    expect(queryFromSegment("__placeholder__")).toBeNull();
    expect(queryFromSegment("_w")).toBeNull();
  });
});

describe("fetchSearchResults", () => {
  it("maps Magento's search into the shared listing shape, by GET", async () => {
    answer({
      products: {
        total_count: 1,
        page_info: { current_page: 1, page_size: 24, total_pages: 1 },
        sort_fields: { default: "position", options: [] },
        aggregations: [],
        items: [
          {
            ...item("MQ==", "E2E-SIMPLE", "E2E Simple"),
            small_image: null,
            price_range: {
              minimum_price: { regular_price: { value: 25 }, final_price: { value: 25 } },
              maximum_price: { final_price: { value: 25 } },
            },
          },
        ],
      },
    });
    const results = await fetchSearchResults(store(), "e2e simple");
    expect(results.query).toBe("e2e simple");
    expect(results.listing.totalCount).toBe(1);
    expect(results.listing.products[0]).toMatchObject({ sku: "E2E-SIMPLE", urlKey: "e2e-simple" });
    expect(magento.mock.calls[0]?.[1]).toEqual({
      search: "e2e simple",
      pageSize: 24,
      currentPage: 1,
    });
    expect(magento.mock.calls[0]?.[2]).toMatchObject({ method: "GET" });
  });
});

const listingAnswer = (
  skus: readonly string[],
  aggregations: unknown[],
  options: { total?: number; page?: number } = {},
) => ({
  products: {
    total_count: options.total ?? skus.length,
    page_info: { current_page: options.page ?? 1, page_size: 24, total_pages: 3 },
    sort_fields: {
      default: "position",
      options: [
        { label: "Position", value: "position" },
        { label: "Product Name", value: "name" },
        { label: "Price", value: "price" },
      ],
    },
    aggregations,
    items: skus.map((sku) => ({
      ...item(`${sku}=`, sku, sku),
      small_image: null,
      price_range: {
        minimum_price: { regular_price: { value: 25 }, final_price: { value: 25 } },
        maximum_price: { final_price: { value: 25 } },
      },
    })),
  },
});

const colour = (options: { value: string; label: string; count: number }[]) => ({
  attribute_code: "color",
  label: "Colour",
  options,
});

describe("fetchSearchResults with listing parameters (#187)", () => {
  it("sends the filters and the sort, and leaves both out when there are none", async () => {
    answer(listingAnswer(["E2E-PAGE-02"], []));
    await fetchSearchResults(store(), "paging", {
      page: 2,
      sort: { field: "name", direction: "DESC" },
      filters: { color: ["4"], price: ["10-20"] },
    });
    expect(magento.mock.calls[0]?.[1]).toEqual({
      search: "paging",
      filter: { color: { eq: "4" }, price: { from: "10", to: "19.999" } },
      sort: { name: "DESC" },
      pageSize: 24,
      currentPage: 2,
    });
    expect(magento.mock.calls[0]?.[2]).toMatchObject({ method: "GET" });
  });

  it("answers a page beyond the last with no products and the search's real count (#209)", async () => {
    magento.mockRejectedValueOnce(
      new MagentoGraphQLError("input error", { operation: "SearchResults" }, [
        {
          message: "currentPage value 30 specified is greater than the 3 page(s) available.",
          category: "graphql-input",
        },
      ]),
    );
    answer(listingAnswer(["A", "B"], [], { total: 50 }));
    const results = await fetchSearchResults(store(), "paging", {
      page: 30,
      sort: null,
      filters: {},
    });
    expect(results.listing.products).toEqual([]);
    expect(results.listing.currentPage).toBe(30);
    expect(results.listing.totalCount).toBe(50);
  });
});

describe("searchRefinement (#187)", () => {
  it("is one request when the URL holds nothing but the query", async () => {
    answer(listingAnswer(["A", "B"], [colour([{ value: "4", label: "Black", count: 1 }])]));
    const refined = await searchRefinement(store(), "paging", { q: "paging", foo: "1" });
    expect(magento).toHaveBeenCalledTimes(1);
    expect(refined.params).toEqual({ page: 1, sort: null, filters: {} });
    expect(refined.listing).toBe(refined.unrefined);
    expect(refined.sorts.map((sort) => sort.value)).toEqual(["name", "price"]);
  });

  it("parses against the unrefined search's facets and sorts, then asks for the refined page", async () => {
    const facet = colour([
      { value: "4", label: "Black", count: 25 },
      { value: "5", label: "White", count: 25 },
    ]);
    answer(listingAnswer(["A", "B"], [facet], { total: 50 }));
    answer(
      listingAnswer(["B"], [colour([{ value: "4", label: "Black", count: 25 }])], { page: 2 }),
    );
    const refined = await searchRefinement(store(), "paging", {
      q: "paging",
      color: "4",
      size: "35",
      sort: "position",
      p: "2",
    });
    // `size` is no facet of this search and `position` is no search sort: both are dropped.
    expect(refined.params).toEqual({ page: 2, sort: null, filters: { color: ["4"] } });
    expect(magento).toHaveBeenCalledTimes(2);
    expect(magento.mock.calls[0]?.[1]).toEqual({ search: "paging", pageSize: 24, currentPage: 1 });
    expect(magento.mock.calls[1]?.[1]).toEqual({
      search: "paging",
      filter: { color: { eq: "4" } },
      pageSize: 24,
      currentPage: 2,
    });
    expect(refined.listing.products.map((product) => product.sku)).toEqual(["B"]);
    // The filtered facet keeps the unrefined options, so a second colour can be added.
    expect(refined.facets[0]?.options.map((option) => option.value)).toEqual(["4", "5"]);
  });

  it("never reads the query or the listing's own parameters as a filter", async () => {
    const reserved = (code: string) => ({
      attribute_code: code,
      label: code,
      options: [{ value: "paging", label: "Paging", count: 1 }],
    });
    answer(listingAnswer(["A"], [reserved("q"), reserved("sort")]));
    const refined = await searchRefinement(store(), "paging", { q: "paging", sort: "paging" });
    expect(refined.params).toEqual({ page: 1, sort: null, filters: {} });
    expect(magento).toHaveBeenCalledTimes(1);
  });

  it("sends nothing more for a query without results", async () => {
    answer(listingAnswer([], []));
    const refined = await searchRefinement(store(), "qqzzxx", { q: "qqzzxx", sort: "name" });
    expect(magento).toHaveBeenCalledTimes(1);
    expect(refined.unrefined.products).toEqual([]);
  });

  it("offers Magento's sorts without position", () => {
    expect(
      searchSorts({
        totalCount: 0,
        currentPage: 1,
        pageSize: 24,
        totalPages: 1,
        facets: [],
        defaultSort: "position",
        products: [],
        sorts: [
          { label: "Position", value: "position" },
          { label: "Brand", value: "brand" },
        ],
      }),
    ).toEqual([{ label: "Brand", value: "brand" }]);
  });
});

describe("fetchSuggestions", () => {
  it("lists the exact SKU match first and not again among the products", async () => {
    const image = { url: "https://api.shop.test/media/catalog/product/e/2/e2e.png", label: "" };
    answer({
      products: {
        items: [
          { ...item("MQ==", "E2E-SIMPLE", "E2E Simple"), small_image: image },
          {
            ...item("Mg==", "E2E-CONFIG", "E2E Configurable"),
            // Magento's placeholder for a product without an image: the palette's empty box.
            small_image: {
              url: "https://api.shop.test/static/version1/frontend/Magento/luma/en_US/Magento_Catalog/images/product/placeholder/small_image.jpg",
              label: "E2E Configurable",
            },
          },
        ],
      },
      skuMatch: { items: [{ ...item("MQ==", "E2E-SIMPLE", "E2E Simple"), small_image: image }] },
      categories: {
        items: [
          {
            uid: "NQ==",
            name: "Dresses",
            url_path: "women/clothing/dresses",
            breadcrumbs: [{ category_name: "Women" }, { category_name: "Clothing" }],
          },
          { uid: "Ng==", name: "Women", url_path: "women", breadcrumbs: null },
          null,
        ],
      },
    });
    const suggestions = await fetchSuggestions(store(), "e2e-simple");
    expect(suggestions).toEqual({
      query: "e2e-simple",
      // The thumbnail is the product's small image, its label the product's name when it has none.
      skuMatch: {
        uid: "MQ==",
        sku: "E2E-SIMPLE",
        name: "E2E Simple",
        path: "/e2e-simple",
        image: { url: image.url, label: "E2E Simple" },
      },
      products: [
        {
          uid: "Mg==",
          sku: "E2E-CONFIG",
          name: "E2E Configurable",
          path: "/e2e-config",
          image: null,
        },
      ],
      // A category names its parent, the last of its breadcrumbs; a top category none.
      categories: [
        { uid: "NQ==", name: "Dresses", path: "/women/clothing/dresses", parent: "Clothing" },
        { uid: "Ng==", name: "Women", path: "/women", parent: null },
      ],
    });
    expect(magento.mock.calls[0]?.[1]).toMatchObject({ skus: ["e2e-simple", "E2E-SIMPLE"] });
    expect(magento.mock.calls[0]?.[2]).toMatchObject({ method: "GET" });
  });
});

describe("GET /api/search/suggest", () => {
  it("answers a query under three characters without calling Magento, cached for a minute", async () => {
    for (const q of [null, "", "ab", "  a  "]) {
      const response = await suggest(q);
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("public, s-maxage=60");
      expect(await response.json()).toMatchObject({ products: [], categories: [], skuMatch: null });
    }
    expect(magento).not.toHaveBeenCalled();
  });

  it("answers suggestions for the lower-cased query, cached for a minute", async () => {
    answer({ products: { items: [] }, skuMatch: { items: [] }, categories: { items: [] } });
    const response = await suggest("  Linen   SHIRT ");
    expect(response.headers.get("cache-control")).toBe("public, s-maxage=60");
    expect(await response.json()).toMatchObject({ query: "linen shirt" });
    expect(magento.mock.calls[0]?.[1]).toMatchObject({ search: "linen shirt" });
  });

  it("answers an empty list that is never cached when Magento fails", async () => {
    const error = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const failure of [
      new MagentoUnavailable("down", { operation: "SearchSuggestions" }),
      new MagentoServerError("boom", { operation: "SearchSuggestions", status: 500 }, []),
    ]) {
      magento.mockRejectedValueOnce(failure);
      const response = await suggest("dress");
      expect(response.status).toBe(200);
      expect(response.headers.get("cache-control")).toBe("no-store");
      expect(await response.json()).toEqual({
        query: "dress",
        skuMatch: null,
        products: [],
        categories: [],
      });
    }
    expect(error).toHaveBeenCalledTimes(1);
    error.mockRestore();
  });
});
