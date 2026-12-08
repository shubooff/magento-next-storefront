import { describe, expect, it } from "vitest";

import { panelFacets } from "@/lib/catalog/listing";
import {
  buildListingUrl,
  filterValue,
  isRefined,
  lastListingPage,
  parseListingParams,
  priceRange,
  removeFilter,
  toggleFilter,
  toMagentoFilter,
  toMagentoSort,
} from "@/lib/catalog/listing-url";

const codes = ["price", "color", "size", "category_uid"];
const options = { sorts: ["position", "name", "price"], defaultSort: "position" };
const parse = (query: string) => parseListingParams(new URLSearchParams(query), codes, options);

describe("parseListingParams", () => {
  it("reads page, sort, direction and filters", () => {
    expect(parse("color=17,4&p=2&sort=price&dir=desc&price=10-20")).toEqual({
      page: 2,
      sort: { field: "price", direction: "DESC" },
      filters: { color: ["17", "4"], price: ["10-20"] },
    });
  });

  it("drops parameters that are not filters of the listing, and unknown sorts", () => {
    expect(parse("foo=1&brand=3&utm_source=x&sort=rating")).toEqual({
      page: 1,
      sort: null,
      filters: {},
    });
  });

  it("treats the default sort, in either direction, as no sort", () => {
    expect(parse("sort=position").sort).toBeNull();
    expect(parse("sort=position&dir=desc").sort).toBeNull();
  });

  it("keeps only the allowed values of a restricted filter", () => {
    const params = parseListingParams(
      new URLSearchParams("category_uid=NA%3D%3D,OTk%3D&color=99"),
      codes,
      { allowedValues: { category_uid: ["NA=="] } },
    );
    expect(params.filters).toEqual({ category_uid: ["NA=="], color: ["99"] });
  });

  it("falls back to page 1 for a page that is not a positive integer", () => {
    for (const p of ["0", "-1", "abc", "1.5", "99999999"]) expect(parse(`p=${p}`).page).toBe(1);
  });

  it("orders and deduplicates option values, and drops malformed ones", () => {
    expect(parse("color=9,4,9,&color=<x>&size=31").filters).toEqual({
      color: ["4", "9"],
      size: ["31"],
    });
  });

  it("keeps one well-formed price range", () => {
    expect(parse("price=abc").filters).toEqual({});
    expect(parse("price=-").filters).toEqual({});
    expect(parse("price=100-").filters).toEqual({ price: ["100-"] });
    expect(parse("price=10-20,30-40").filters).toEqual({ price: ["30-40"] });
  });

  it("accepts category uids, which are base64", () => {
    expect(parse("category_uid=NA%3D%3D").filters).toEqual({ category_uid: ["NA=="] });
  });

  it("reads a page's resolved searchParams too", () => {
    expect(parseListingParams({ color: ["4", "5"], p: "2" }, codes, options)).toEqual({
      page: 2,
      sort: null,
      filters: { color: ["4", "5"] },
    });
  });
});

describe("buildListingUrl", () => {
  it("writes filters by code, then sort, direction and page, in one order", () => {
    expect(
      buildListingUrl("/women", {
        page: 3,
        sort: { field: "price", direction: "DESC" },
        filters: { size: ["31"], color: ["4", "17"] },
      }),
    ).toBe("/women?color=4,17&size=31&sort=price&dir=desc&p=3");
  });

  it("leaves page 1, the ascending direction and empty filters out", () => {
    expect(
      buildListingUrl("/women", {
        page: 1,
        sort: { field: "name", direction: "ASC" },
        filters: { color: [] },
      }),
    ).toBe("/women?sort=name");
    expect(buildListingUrl("/women", { page: 1, sort: null, filters: {} })).toBe("/women");
  });

  it("keeps the listing's own parameters first", () => {
    expect(
      buildListingUrl("/search", { page: 2, sort: null, filters: {} }, { q: "red dress" }),
    ).toBe("/search?q=red%20dress&p=2");
  });

  it("encodes values", () => {
    expect(
      buildListingUrl("/women", { page: 1, sort: null, filters: { category_uid: ["NA=="] } }),
    ).toBe("/women?category_uid=NA%3D%3D");
  });

  it("round-trips through the parser to the same URL", () => {
    const url = "/women?category_uid=NA%3D%3D&color=4,9&price=10-20&sort=name&dir=desc&p=2";
    const query = url.split("?")[1] ?? "";
    expect(buildListingUrl("/women", parse(query))).toBe(url);
    expect(
      buildListingUrl(
        "/women",
        parse("p=2&dir=desc&color=9,4&sort=name&price=10-20&category_uid=NA%3D%3D"),
      ),
    ).toBe(url);
  });
});

describe("state changes", () => {
  const params = { page: 4, sort: null, filters: { color: ["4"] } };

  it("toggle a value on and off, back on page 1", () => {
    expect(toggleFilter(params, "color", "9")).toEqual({
      page: 1,
      sort: null,
      filters: { color: ["4", "9"] },
    });
    expect(toggleFilter(params, "color", "4")).toEqual({ page: 1, sort: null, filters: {} });
  });

  it("replace the price range", () => {
    const priced = { ...params, filters: { price: ["10-20"] } };
    expect(toggleFilter(priced, "price", "20-30").filters).toEqual({ price: ["20-30"] });
  });

  it("remove one value", () => {
    expect(
      removeFilter({ ...params, filters: { color: ["4", "9"] } }, "color", "4").filters,
    ).toEqual({
      color: ["9"],
    });
  });

  it("write Magento's price option as a URL range", () => {
    expect(filterValue("price", { value: "10_20" })).toBe("10-20");
    expect(filterValue("color", { value: "4" })).toBe("4");
  });
});

describe("Magento input", () => {
  it("ends a closed price range just below its upper bound, as Magento's buckets are half-open", () => {
    expect(toMagentoFilter({ page: 1, sort: null, filters: { price: ["10-20"] } })).toEqual({
      price: { from: "10", to: "19.999" },
    });
    expect(toMagentoFilter({ page: 1, sort: null, filters: { price: ["-20"] } })).toEqual({
      price: { to: "20" },
    });
  });

  it("maps options to eq or in, and price to a range, on top of the category", () => {
    expect(
      toMagentoFilter(
        { page: 1, sort: null, filters: { color: ["4", "9"], size: ["31"], price: ["10-"] } },
        { category_uid: { eq: "Mw==" } },
      ),
    ).toEqual({
      category_uid: { eq: "Mw==" },
      color: { in: ["4", "9"] },
      size: { eq: "31" },
      price: { from: "10" },
    });
  });

  it("narrows the category to a subcategory filter", () => {
    expect(
      toMagentoFilter(
        { page: 1, sort: null, filters: { category_uid: ["NA=="] } },
        { category_uid: { eq: "Mw==" } },
      ),
    ).toEqual({ category_uid: { eq: "NA==" } });
  });

  it("parses price ranges", () => {
    expect(priceRange("10-20")).toEqual({ from: "10", to: "20" });
    expect(priceRange("-20")).toEqual({ to: "20" });
    expect(priceRange("-")).toBeNull();
    expect(priceRange("x")).toBeNull();
  });

  it("sorts by the state's sort, else the fallback", () => {
    const fallback = { field: "position", direction: "ASC" } as const;
    expect(toMagentoSort(null, fallback)).toEqual({ position: "ASC" });
    expect(toMagentoSort({ field: "price", direction: "DESC" }, fallback)).toEqual({
      price: "DESC",
    });
  });
});

describe("panelFacets", () => {
  const colour = (counts: [string, number][]) => ({
    code: "color",
    label: "Colour",
    options: counts.map(([value, count]) => ({ label: value, value, count })),
  });
  const size = (count: number) => ({
    code: "size",
    label: "Size",
    options: [{ label: "M", value: "32", count }],
  });
  const defaults = [
    colour([
      ["4", 25],
      ["5", 25],
    ]),
    size(50),
  ];
  const refined = [colour([["4", 25]]), size(25)];

  it("keeps the default options of a facet with an active filter, so a second value can be chosen", () => {
    const params = { page: 1, sort: null, filters: { color: ["4"] } };
    expect(panelFacets(defaults, refined, params)).toEqual([defaults[0], refined[1]]);
  });

  it("keeps the category's facets for an empty answer", () => {
    expect(panelFacets(defaults, [], { page: 9, sort: null, filters: {} })).toBe(defaults);
  });
});

describe("indexing and pages", () => {
  it("counts a filter or a sort as refined, not a page", () => {
    expect(isRefined({ page: 2, sort: null, filters: {} })).toBe(false);
    expect(isRefined({ page: 1, sort: { field: "name", direction: "ASC" }, filters: {} })).toBe(
      true,
    );
  });

  it("caps the last page at Magento's 10,000 results", () => {
    expect(lastListingPage(0, 24)).toBe(1);
    expect(lastListingPage(49, 24)).toBe(3);
    expect(lastListingPage(50_000, 24)).toBe(417);
  });
});
