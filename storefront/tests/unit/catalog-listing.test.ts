import { describe, expect, it, vi } from "vitest";

import { createListingStore } from "@/lib/catalog/browser";
import {
  DEFAULT_LISTING_PARAMS,
  defaultListingState,
  toProductListing,
  toProductTile,
} from "@/lib/catalog/listing";
import type { ListingState } from "@/lib/catalog/types";
import type { ProductListingFragment, ProductTileFragment } from "@/lib/graphql/graphql";

const image = "http://api.shop.test:8180/media/catalog/product/cache/abc/p/front.png";

function price(minimum: number, regular = minimum, maximum = minimum, percentOff = 0) {
  return {
    minimum_price: {
      regular_price: { value: regular },
      final_price: { value: minimum },
      discount: { percent_off: percentOff },
    },
    maximum_price: { final_price: { value: maximum } },
  };
}

const simple: ProductTileFragment = {
  uid: "MQ==",
  sku: "E2E-SIMPLE",
  name: "E2E Simple",
  url_key: "e2e-simple",
  listing_attributes: [],
  small_image: { url: image, label: "E2E Simple" },
  price_range: price(25),
};

function configurable(
  options: Extract<ProductTileFragment, { configurable_options: unknown }>["configurable_options"],
): ProductTileFragment {
  return {
    ...simple,
    sku: "E2E-CONFIG",
    price_range: price(30, 40, 35, 25),
    configurable_options: options,
  };
}

const colour = (label: string, value: string | null) => ({
  uid: label,
  label,
  swatch_data: { __typename: "ColorSwatchData" as const, value },
});
const text = (label: string) => ({
  uid: label,
  label,
  swatch_data: { __typename: "TextSwatchData" as const, value: label },
});

describe("toProductTile", () => {
  it("passes Magento's price range through unchanged", () => {
    expect(toProductTile(simple)).toEqual({
      uid: "MQ==",
      sku: "E2E-SIMPLE",
      name: "E2E Simple",
      urlKey: "e2e-simple",
      image: { url: image, label: "E2E Simple" },
      price: { minimum: 25, maximum: 25, regular: 25, percentOff: null },
      attributes: [],
      swatches: null,
    });
    expect(toProductTile(configurable([]))?.price).toEqual({
      minimum: 30,
      maximum: 35,
      regular: 40,
      percentOff: 25,
    });
  });

  it("has no price when Magento sends none, and no tile without a URL key", () => {
    const noPrice = {
      ...simple,
      price_range: {
        ...price(1),
        minimum_price: {
          regular_price: { value: null },
          final_price: { value: null },
          discount: null,
        },
      },
    };
    expect(toProductTile(noPrice)?.price).toBeNull();
    expect(toProductTile({ ...simple, url_key: null })).toBeNull();
    expect(toProductTile({ ...simple, small_image: null })?.image).toBeNull();
    expect(toProductTile({ ...simple, small_image: { url: image, label: "" } })?.image?.label).toBe(
      "E2E Simple",
    );
  });

  it("shows the colour option's swatches, whatever its position", () => {
    const tile = toProductTile(
      configurable([
        { attribute_code: "size", label: "Size", position: 0, values: [text("S"), text("M")] },
        {
          attribute_code: "color",
          label: "Colour",
          position: 1,
          values: [colour("Black", "#1C1C1C"), colour("Sky", "#abc")],
        },
      ]),
    );
    expect(tile?.swatches).toEqual({
      label: "Colour",
      values: [
        { uid: "Black", label: "Black", color: "#1C1C1C", image: null },
        { uid: "Sky", label: "Sky", color: "#abc", image: null },
      ],
    });
  });

  it("shows only colour and image swatches, never text swatches such as sizes", () => {
    const tartan = {
      uid: "Tartan",
      label: "Tartan",
      swatch_data: {
        __typename: "ImageSwatchData" as const,
        value: "/s/w/tartan.png",
        thumbnail:
          "http://api.shop.test:8180/media/attribute/swatch/swatch_thumb/110x90/s/w/tartan.png",
      },
    };
    const tile = toProductTile(
      configurable([
        { attribute_code: "size", label: "Size", position: 0, values: [text("S")] },
        { attribute_code: "color", label: "Colour", position: 1, values: [tartan, text("Plain")] },
      ]),
    );
    expect(tile?.swatches).toEqual({
      label: "Colour",
      values: [
        { uid: "Tartan", label: "Tartan", color: null, image: tartan.swatch_data.thumbnail },
      ],
    });
    const sizesOnly = toProductTile(
      configurable([
        { attribute_code: "length", label: "Length", position: 2, values: [text("Long")] },
        { attribute_code: "size", label: "Size", position: 0, values: [text("S")] },
      ]),
    );
    expect(sizesOnly?.swatches).toBeNull();
    expect(toProductTile(configurable([]))?.swatches).toBeNull();
  });

  it("keeps the attributes Magento lists for cards, in its order", () => {
    const tile = toProductTile({
      ...simple,
      listing_attributes: [
        { code: "material", label: "Material", value: "Linen, Wool" },
        { code: "fit", label: "Fit", value: " Relaxed " },
      ],
    });
    expect(tile?.attributes).toEqual([
      { code: "material", label: "Material", value: "Linen, Wool" },
      { code: "fit", label: "Fit", value: "Relaxed" },
    ]);
  });

  it("leaves out an attribute without a value, and has none when Magento lists none", () => {
    const tile = toProductTile({
      ...simple,
      listing_attributes: [null, { code: "fit", label: "Fit", value: "  " }],
    });
    expect(tile?.attributes).toEqual([]);
    expect(toProductTile(simple)?.attributes).toEqual([]);
  });

  it("never passes anything but a hex colour on to a style, and leaves the rest out", () => {
    const tile = toProductTile(
      configurable([
        {
          attribute_code: "color",
          label: "Colour",
          position: 0,
          values: [
            colour("Red", "red;background-image:url(//x)"),
            colour("Blank", null),
            colour("Ok", " #fff "),
          ],
        },
      ]),
    );
    expect(tile?.swatches?.values).toEqual([
      { uid: "Ok", label: "Ok", color: "#fff", image: null },
    ]);
  });
});

describe("toProductListing", () => {
  const answer: ProductListingFragment = {
    total_count: 50,
    page_info: { current_page: 1, page_size: 24, total_pages: 3 },
    sort_fields: {
      default: "position",
      options: [
        { label: "Position", value: "position" },
        { label: null, value: "broken" },
        { label: "Price", value: "price" },
      ],
    },
    aggregations: [
      {
        attribute_code: "price",
        label: "Price",
        options: [{ label: "10-20", value: "10_20", count: 3, swatch_data: null }],
      },
      { attribute_code: "empty", label: "Empty", options: [] },
      {
        attribute_code: "color",
        label: null,
        options: [
          {
            label: "Black",
            value: "4",
            count: null,
            swatch_data: { __typename: "ColorSwatchData", value: "#1C1C1C" },
          },
          { label: null, value: "5", count: 1, swatch_data: null },
          {
            label: "Tartan",
            value: "6",
            count: 2,
            swatch_data: {
              __typename: "ImageSwatchData",
              value: "/t.png",
              thumbnail: "http://api.shop.test:8180/media/t.png",
            },
          },
          {
            label: "Red",
            value: "7",
            count: 1,
            swatch_data: { __typename: "ColorSwatchData", value: "red;x" },
          },
          {
            label: "S",
            value: "8",
            count: 1,
            swatch_data: { __typename: "TextSwatchData", value: "S" },
          },
        ],
      },
    ],
    items: [simple, null, { ...simple, uid: "Mg==", sku: null }],
  };

  it("keeps Magento's facets and sorts in order and drops what cannot be shown", () => {
    expect(toProductListing(answer, 24)).toEqual({
      totalCount: 50,
      currentPage: 1,
      pageSize: 24,
      totalPages: 3,
      facets: [
        {
          code: "price",
          label: "Price",
          options: [{ label: "10-20", value: "10_20", count: 3, swatch: null }],
        },
        {
          code: "color",
          label: "color",
          options: [
            { label: "Black", value: "4", count: 0, swatch: { color: "#1C1C1C", image: null } },
            {
              label: "Tartan",
              value: "6",
              count: 2,
              swatch: { color: null, image: "http://api.shop.test:8180/media/t.png" },
            },
            // Only a hex colour reaches a style; a text swatch (a size) draws no dot.
            { label: "Red", value: "7", count: 1, swatch: null },
            { label: "S", value: "8", count: 1, swatch: null },
          ],
        },
      ],
      sorts: [
        { label: "Position", value: "position" },
        { label: "Price", value: "price" },
      ],
      defaultSort: "position",
      products: [toProductTile(simple)],
    });
  });

  it("answers an empty listing for a missing answer", () => {
    expect(toProductListing(null, 24)).toMatchObject({
      totalCount: 0,
      totalPages: 1,
      pageSize: 24,
      facets: [],
      products: [],
      defaultSort: null,
    });
  });

  it("gives the default state: no parameters, the default listing's facets and count", () => {
    const listing = toProductListing(answer, 24);
    expect(defaultListingState(listing)).toEqual({
      params: DEFAULT_LISTING_PARAMS,
      facets: listing.facets,
      totalCount: 50,
    });
    expect(DEFAULT_LISTING_PARAMS).toEqual({ page: 1, sort: null, filters: {} });
  });
});

describe("createListingStore", () => {
  const initial: ListingState = { params: DEFAULT_LISTING_PARAMS, facets: [], totalCount: 3 };

  it("holds the initial state until a page publishes, then notifies subscribers", () => {
    const store = createListingStore(initial);
    const listener = vi.fn();
    const unsubscribe = store.subscribe(listener);
    expect(store.get()).toBe(initial);
    store.set(initial);
    expect(listener).not.toHaveBeenCalled();
    const next = { ...initial, totalCount: 1 };
    store.set(next);
    expect(store.get()).toBe(next);
    expect(listener).toHaveBeenCalledTimes(1);
    unsubscribe();
    store.set(initial);
    expect(listener).toHaveBeenCalledTimes(1);
  });

  it("keeps the initial state for hydration after a page published", () => {
    const store = createListingStore(initial);
    store.set({ ...initial, totalCount: 1 });
    expect(store.getInitial()).toBe(initial);
  });

  it("keys swatches by Magento's uid, so equal labels stay apart", () => {
    const tile = toProductTile(
      configurable([
        {
          attribute_code: "color",
          label: "Colour",
          position: 0,
          values: [
            { ...colour("Blue", "#00f"), uid: "a" },
            { ...colour("Blue", "#00e"), uid: "b" },
          ],
        },
      ]),
    );
    expect(tile?.swatches?.values.map((value) => value.uid)).toEqual(["a", "b"]);
  });

  it("keeps each store separate", () => {
    const a = createListingStore(initial);
    const b = createListingStore(initial);
    a.set({ ...initial, totalCount: 9 });
    expect(b.get()).toBe(initial);
  });
});
