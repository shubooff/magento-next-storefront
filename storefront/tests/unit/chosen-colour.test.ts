import { describe, expect, it } from "vitest";

import { chosenSwatches, inChosenColour } from "@/lib/catalog/chosen-colour";
import { DEFAULT_LISTING_PARAMS } from "@/lib/catalog/listing";
import type { ChosenSwatch, Facet, ProductListing, ProductTile } from "@/lib/catalog/types";

// A listing filtered by one colour shows its products in it (#786, D-255).

const option = (value: string, swatch: Facet["options"][number]["swatch"]) => ({
  label: value,
  value,
  count: 1,
  swatch,
});
const FACETS: Facet[] = [
  { code: "size", label: "Size", options: [option("35", null)] },
  {
    code: "shade",
    label: "Shade",
    options: [option("4", { color: "#1c1c1c", image: null }), option("5", null)],
  },
];
const params = (filters: Record<string, readonly string[]>) => ({
  ...DEFAULT_LISTING_PARAMS,
  filters,
});

describe("chosenSwatches", () => {
  it("is the one chosen value of the facet with swatches, whatever its code", () => {
    expect(chosenSwatches(params({ size: ["35"], shade: ["4"] }), FACETS)).toEqual([
      { code: "shade", value: "4" },
    ]);
  });

  it("is each such value when two facets have swatches", () => {
    const pattern = { code: "pattern", label: "Pattern", options: FACETS[1]!.options };
    const both = [pattern, ...FACETS];
    expect(chosenSwatches(params({ pattern: ["5"], shade: ["4"] }), both)).toEqual([
      { code: "pattern", value: "5" },
      { code: "shade", value: "4" },
    ]);
    expect(chosenSwatches(params({ pattern: ["4", "5"], shade: ["4"] }), both)).toEqual([
      { code: "shade", value: "4" },
    ]);
  });

  it("is none without a colour, and with two", () => {
    expect(chosenSwatches(params({ size: ["35"] }), FACETS)).toEqual([]);
    expect(chosenSwatches(params({ shade: ["4", "5"] }), FACETS)).toEqual([]);
  });
});

describe("inChosenColour", () => {
  const tile = (uid: string): ProductTile => ({
    uid,
    sku: uid,
    name: `Product ${uid}`,
    urlKey: uid,
    image: { url: "https://m/own.jpg", label: "Own" },
    price: null,
    attributes: [],
    swatches: null,
  });
  const variant = (shade: number, url: string | null) => ({
    attributes: [
      { code: "shade", value_index: shade },
      { code: "size", value_index: 4 },
    ],
    product: { small_image: { url } },
  });
  const show = (
    variants?: ReturnType<typeof variant>[],
    chosen: ChosenSwatch[] = [{ code: "shade", value: "4" }],
  ) =>
    inChosenColour(
      { products: [tile("a")] } as unknown as ProductListing,
      [null, { uid: "a", variants }],
      chosen,
    ).products[0]!;

  it("shows the first picture of a variant in that colour, named as the product", () => {
    const shown = show([
      variant(5, "https://m/white.jpg"),
      variant(4, null),
      variant(4, "https://m/black.jpg"),
    ]);
    expect(shown.image).toEqual({ url: "https://m/black.jpg", label: "Product a" });
    expect(shown.chosen).toEqual({ code: "shade", value: "4" });
  });

  it("keeps the product's own picture when its variants in that colour have none", () => {
    const placeholder =
      "https://m/static/version1/Magento_Catalog/images/product/placeholder/small_image.jpg";
    const shown = show([variant(4, placeholder)]);
    expect(shown.image?.url).toBe("https://m/own.jpg");
    expect(shown.chosen).toEqual({ code: "shade", value: "4" });
  });

  it("takes the chosen value the variants come in, not one of another attribute", () => {
    const shown = show(
      [variant(4, "https://m/black.jpg")],
      [
        { code: "pattern", value: "9" },
        { code: "shade", value: "4" },
      ],
    );
    expect(shown.image?.url).toBe("https://m/black.jpg");
    expect(shown.chosen).toEqual({ code: "shade", value: "4" });
  });

  it("leaves a product without such a variant as it is", () => {
    expect(show([variant(5, "https://m/white.jpg")])).toEqual(tile("a"));
    expect(show()).toEqual(tile("a"));
  });
});
