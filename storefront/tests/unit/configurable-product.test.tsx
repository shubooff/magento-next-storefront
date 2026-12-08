import { renderToStaticMarkup } from "../support/render";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { toConfigurableOptions, toVariantPrices } from "@/lib/catalog/product";
import type { ConfigurableOptions } from "@/lib/catalog/types";
import {
  choose,
  parseSelection,
  selectedVariant,
  selectionImage,
  selectionSearch,
  valueState,
} from "@/lib/catalog/variant-selection";
import { storeFromCode } from "@/lib/store/request";
import { en } from "@/messages/en";

// A configurable product's variant matrix, selection and option states (P2-5; spec 03, section 4).

const magento = vi.hoisted(() => vi.fn());
vi.mock("@/lib/magento/magento", () => ({ magento }));
const search = vi.hoisted(() => ({ value: "" }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams(search.value) }));
vi.mock("@/components/ui/image", () => ({
  Image: ({ alt, src }: { alt: string; src: string }) => <span data-image={src} data-alt={alt} />,
}));

const { fetchProduct, fetchProductPrices } = await import("@/lib/catalog/operations");
const { OptionPickerView } = await import("@/components/product/option-picker");
const { ProductSelectionProvider } = await import("@/components/product/product-selection");
const { VariantBuyBox } = await import("@/components/product/variant-buy-box");

beforeEach(() => {
  magento.mockReset();
  vi.stubEnv("STORE_CURRENCY", "USD");
  vi.stubEnv("MAGENTO_MEDIA_ORIGIN", "http://api.shop.test:8180");
  vi.stubEnv("STOREFRONT_ORIGIN", "http://shop.test:3000");
});

const image = (name: string) => ({
  url: `http://api.shop.test:8180/media/${name}.png`,
  label: name,
});

// Colour Black (4), Navy (13) × size S (31), M (32), L (33): Navy/L does not exist, Black/M is
// sold out (in the tests that pass stock).
const options = [
  {
    attribute_code: "size",
    label: "Size",
    position: 1,
    values: [
      { uid: "c2l6ZS9T", label: "S", swatch_data: { __typename: "TextSwatchData", value: "S" } },
      { uid: "c2l6ZS9N", label: "M", swatch_data: { __typename: "TextSwatchData", value: "M" } },
      { uid: "c2l6ZS9M", label: "L", swatch_data: { __typename: "TextSwatchData", value: "L" } },
    ],
  },
  {
    attribute_code: "color",
    label: "Colour",
    position: 0,
    values: [
      {
        uid: "Y29sL0I=",
        label: "Black",
        swatch_data: { __typename: "ColorSwatchData", value: "#1C1C1C" },
      },
      {
        uid: "Y29sL04=",
        label: "Navy",
        swatch_data: {
          __typename: "ImageSwatchData",
          value: "/n/a/navy.png",
          thumbnail: "http://api.shop.test:8180/media/attribute/swatch/navy.png",
        },
      },
      // A value no variant has: left out.
      { uid: "Y29sL1I=", label: "Red", swatch_data: null },
    ],
  },
];

const ids = { Black: 4, Navy: 13, S: 31, M: 32, L: 33 } as const;
const uids = {
  Black: "Y29sL0I=",
  Navy: "Y29sL04=",
  S: "c2l6ZS9T",
  M: "c2l6ZS9N",
  L: "c2l6ZS9M",
} as const;

function variant(colour: "Black" | "Navy", size: "S" | "M" | "L") {
  const sku = `CFG-${colour}-${size}`.toUpperCase();
  return {
    attributes: [
      { code: "color", uid: uids[colour], value_index: ids[colour] },
      { code: "size", uid: uids[size], value_index: ids[size] },
    ],
    product: { uid: btoa(sku), sku, image: image(`${colour}-${size}`.toLowerCase()) },
  };
}

const variants = [
  variant("Black", "S"),
  variant("Black", "M"),
  variant("Black", "L"),
  variant("Navy", "S"),
  variant("Navy", "M"),
];

const product: ConfigurableOptions = toConfigurableOptions(options, variants, "Shirt");
const params = (search: string) => new URLSearchParams(search);
const SOLD_OUT = new Set(["CFG-BLACK-M"]);

/** The markup's text, tags as spaces. */
const text = (html: string) =>
  html
    .replace(/<[^>]+>/g, " ")
    .replace(/\s+/g, " ")
    .trim();

describe("toConfigurableOptions", () => {
  it("orders options by position and identifies values by Magento's option ID", () => {
    expect(product.options).toEqual([
      {
        code: "color",
        label: "Colour",
        values: [
          { id: "4", uid: "Y29sL0I=", label: "Black", swatch: { kind: "color", color: "#1C1C1C" } },
          {
            id: "13",
            uid: "Y29sL04=",
            label: "Navy",
            swatch: {
              kind: "image",
              url: "http://api.shop.test:8180/media/attribute/swatch/navy.png",
            },
          },
        ],
      },
      {
        code: "size",
        label: "Size",
        values: [
          { id: "31", uid: "c2l6ZS9T", label: "S", swatch: null },
          { id: "32", uid: "c2l6ZS9N", label: "M", swatch: null },
          { id: "33", uid: "c2l6ZS9M", label: "L", swatch: null },
        ],
      },
    ]);
  });

  it("leaves out a variant image that is Magento's placeholder", () => {
    const placeholders = [
      "http://api.shop.test:8180/static/version1/frontend/Magento/luma/en_US/Magento_Catalog/images/product/placeholder/image.jpg",
      "http://api.shop.test:8180/media/catalog/product/cache/74c1057f7991b4edb2bc7bdaa94de933/placeholder/default/ph.png",
    ];
    for (const url of placeholders) {
      const own = {
        ...variant("Black", "S"),
        product: { ...variant("Black", "S").product, image: { url, label: "x" } },
      };
      expect(toConfigurableOptions(options, [own], "Shirt").variants[0]?.image).toBeNull();
    }
  });

  it("keeps every variant with its option IDs and image, and drops one missing an option", () => {
    const broken = { ...variant("Navy", "L"), attributes: [variant("Navy", "L").attributes[0]] };
    const matrix = toConfigurableOptions(options, [...variants, broken], "Shirt").variants;
    expect(matrix).toHaveLength(5);
    expect(matrix[1]).toEqual({
      uid: btoa("CFG-BLACK-M"),
      sku: "CFG-BLACK-M",
      options: { color: "4", size: "32" },
      image: image("black-m"),
    });
  });
});

describe("selection", () => {
  it("reads a selection from the URL, dropping unknown values and impossible combinations", () => {
    expect(parseSelection(product, params("color=13&size=32&utm_source=x"))).toEqual({
      color: "13",
      size: "32",
    });
    expect(parseSelection(product, params("color=99&size=31"))).toEqual({ size: "31" });
    // Navy/L does not exist: the option after the colour is dropped.
    expect(parseSelection(product, params("color=13&size=33"))).toEqual({ color: "13" });
  });

  it("names a variant only when every option is chosen and exactly one variant matches", () => {
    expect(selectedVariant(product, { color: "4" })).toBeNull();
    expect(selectedVariant(product, { color: "4", size: "32" })?.sku).toBe("CFG-BLACK-M");
    // An option Magento answered without usable values is left out; its variants then share the
    // remaining options, and a selection naming two of them names none.
    const sizeOnly = toConfigurableOptions(options.slice(0, 1), variants, "Shirt");
    expect(selectedVariant(sizeOnly, { size: "31" })).toBeNull();
    expect(selectedVariant({ ...product, options: [] }, {})).toBeNull();
  });

  it("keeps the other options when they fit the new value, else clears them", () => {
    expect(choose(product, { color: "4", size: "31" }, "color", "13")).toEqual({
      color: "13",
      size: "31",
    });
    expect(choose(product, { color: "4", size: "33" }, "color", "13")).toEqual({ color: "13" });
    expect(choose(product, { color: "4", size: "33" }, "size", null)).toEqual({ color: "4" });
  });

  it("writes the options in the product's order and keeps the URL's other parameters", () => {
    expect(selectionSearch(product, { size: "32", color: "4" }, "?utm_source=x&size=31")).toBe(
      "?utm_source=x&color=4&size=32",
    );
    expect(selectionSearch(product, {}, "?color=4&size=31")).toBe("");
  });

  it("states each value: available, sold out but selectable, or not in this combination", () => {
    expect(valueState(product, { color: "13" }, "size", "33", SOLD_OUT)).toBe("unavailable");
    expect(valueState(product, { color: "4" }, "size", "32", SOLD_OUT)).toBe("sold-out");
    // With Navy chosen, M exists and is in stock.
    expect(valueState(product, { color: "13" }, "size", "32", SOLD_OUT)).toBe("available");
    // The first option is always selectable: Navy with L chosen is a valid choice that clears L.
    expect(valueState(product, { color: "4", size: "33" }, "color", "13", SOLD_OUT)).toBe(
      "available",
    );
    expect(choose(product, { color: "4", size: "33" }, "color", "13")).toEqual({ color: "13" });
    // Before stock is known, nothing is sold out.
    expect(valueState(product, { color: "4" }, "size", "32", null)).toBe("available");
  });

  it("never leaves a variant out of reach when the matrix is sparse", () => {
    // Only Black/S and Navy/L exist. With Navy and L chosen, Black stays selectable, and choosing
    // it clears L, which makes S selectable.
    const sparse = toConfigurableOptions(
      options,
      [variant("Black", "S"), variant("Navy", "L")],
      "Shirt",
    );
    const stuck = { color: "13", size: "33" };
    expect(valueState(sparse, stuck, "color", "4", null)).toBe("available");
    expect(valueState(sparse, stuck, "size", "31", null)).toBe("unavailable");
    const next = choose(sparse, stuck, "color", "4");
    expect(next).toEqual({ color: "4" });
    expect(valueState(sparse, next, "size", "31", null)).toBe("available");
  });

  it("judges sold out by the other options chosen, else by the earlier ones", () => {
    // Black with L chosen: Black/L is in stock. Navy with L chosen does not exist, so Navy is
    // judged by its variants alone (both in stock).
    expect(valueState(product, { size: "33" }, "color", "4", SOLD_OUT)).toBe("available");
    const allSold = new Set(["CFG-NAVY-S", "CFG-NAVY-M"]);
    expect(valueState(product, { color: "4", size: "33" }, "color", "13", allSold)).toBe(
      "sold-out",
    );
  });

  it("shows the image of the first variant that agrees with the selection", () => {
    expect(selectionImage(product, {})).toBeNull();
    expect(selectionImage(product, { color: "13" })).toEqual(image("navy-s"));
    expect(selectionImage(product, { color: "13", size: "32" })).toEqual(image("navy-m"));
    // A size alone does not choose the image: colour has the swatches.
    expect(selectionImage(product, { size: "32" })).toBeNull();
  });
});

describe("OptionPickerView", () => {
  const button = (html: string, value: string) =>
    html.match(new RegExp(`<button[^>]*data-value="${value}"[^>]*>`))?.[0] ?? "";
  /** A size's accessible name: its content's text, parts apart. */
  const sizeButton = (html: string, value: string) =>
    text(html.match(new RegExp(`<button[^>]*data-value="${value}"[^>]*>.*?</button>`))?.[0] ?? "");

  it("names each value's state in words and disables a combination that does not exist", () => {
    const html = renderToStaticMarkup(
      <OptionPickerView
        options={product}
        selection={{ color: "4", size: "32" }}
        soldOut={SOLD_OUT}
        stock={null}
      />,
    );
    expect(text(html)).toContain("Colour: Black");
    expect(text(html)).toContain("Size: M, sold out");
    expect(button(html, "32")).toContain('aria-pressed="true"');
    // A size is named by what it shows ("Size M Sold out"); a colour by its label and state.
    expect(sizeButton(html, "32")).toBe("Size M Sold out");
    expect(sizeButton(html, "31")).toBe("Size S");
    // Black in M is sold out: the colour says so in words, and is named by what it shows.
    expect(button(html, "4")).toContain('aria-pressed="true"');
    expect(html).toMatch(/data-value="4"[^>]*>.*?Black<span[^>]*>Sold out<\/span><\/button>/);
    // Every size exists in black; Navy has no L, so with L chosen Navy would be unavailable.
    expect(html).not.toContain('data-state="unavailable"');
    const navy = renderToStaticMarkup(
      <OptionPickerView
        options={product}
        selection={{ color: "13" }}
        soldOut={SOLD_OUT}
        stock={null}
      />,
    );
    expect(button(navy, "33")).toContain('data-state="unavailable"');
    expect(button(navy, "33")).toContain('disabled=""');
    expect(sizeButton(navy, "33")).toBe("Size L not available with what is chosen");
    expect(text(navy)).toContain("Size: Choose one");
  });

  it("fills a chosen size in ink and edges a chosen swatch (the Product boards)", () => {
    const html = renderToStaticMarkup(
      <OptionPickerView
        options={product}
        selection={{ color: "4", size: "32" }}
        soldOut={SOLD_OUT}
        stock={null}
      />,
    );
    // The values are Toggle's `option` and `swatch` variants, drawn from their pressed and stock
    // state. M is chosen and sold out: filled, struck through, and muted only when not chosen.
    expect(button(html, "32")).toContain('aria-pressed="true"');
    expect(button(html, "32")).toContain('data-state="sold-out"');
    expect(button(html, "32")).toContain("aria-pressed:bg-foreground aria-pressed:text-background");
    expect(button(html, "32")).toContain("data-[state=sold-out]:line-through");
    expect(button(html, "32")).toContain(
      "data-[state=sold-out]:not-aria-pressed:text-muted-foreground",
    );
    // Black is a colour swatch: its colour stays visible inside a 2 px ink edge.
    expect(button(html, "4")).toContain('aria-pressed="true"');
    expect(button(html, "4")).toContain("aria-pressed:border-2 aria-pressed:border-foreground");
    expect(button(html, "4")).not.toContain("bg-foreground");
    expect(button(html, "31")).toContain('aria-pressed="false"');
  });

  it('says "Only N left" on a value whose variant Magento reports low (#243)', () => {
    const stock = new Map([
      ["CFG-BLACK-S", { inStock: true, onlyLeft: 2 }],
      ["CFG-BLACK-M", { inStock: true, onlyLeft: null }],
    ]);
    const html = renderToStaticMarkup(
      <OptionPickerView
        options={product}
        selection={{ color: "4" }}
        soldOut={new Set()}
        stock={stock}
      />,
    );
    expect(sizeButton(html, "31")).toBe("Size S Only 2 left");
    expect(sizeButton(html, "32")).toBe("Size M");
  });

  it("says a sold-out colour is sold out in words, not by colour alone (spec 03 section 4)", () => {
    // Navy has no stock at all: every variant with it is sold out.
    const html = renderToStaticMarkup(
      <OptionPickerView
        options={product}
        selection={{}}
        soldOut={new Set(["CFG-NAVY-S", "CFG-NAVY-M"])}
        stock={null}
      />,
    );
    const navy = html.match(/<button[^>]*data-value="13"[^>]*>.*?<\/button>/)?.[0] ?? "";
    expect(navy).toContain('data-state="sold-out"');
    expect(navy).not.toContain("aria-label=");
    expect(text(navy)).toBe(`Colour Navy ${en.product.soldOut}`);
    expect(navy).toContain("border-dashed");
    // An available colour keeps its name and shows no note.
    expect(button(html, "4")).toContain('aria-label="Colour Black"');
  });
});

describe("fetchProduct and fetchProductPrices for a configurable product", () => {
  const store = () => storeFromCode("default");

  it("reads the variant matrix with the content", async () => {
    magento.mockResolvedValueOnce({
      errors: [],
      data: {
        products: {
          items: [
            {
              __typename: "ConfigurableProduct",
              uid: "OQ==",
              sku: "CFG",
              name: "Shirt",
              url_key: "shirt",
              image: null,
              media_gallery: [],
              description: { html: "" },
              short_description: { html: "" },
              custom_attributesV2: { items: [] },
              configurable_options: options,
              variants,
            },
          ],
        },
      },
    });
    const result = await fetchProduct(store(), "shirt");
    expect(result.type).toBe("configurable");
    expect(result.options).toEqual(product);
  });

  it("reads each variant's own price for the price map", async () => {
    const price = (final: number, regular: number) => ({
      minimum_price: { final_price: { value: final }, regular_price: { value: regular } },
    });
    magento.mockResolvedValueOnce({
      errors: [],
      data: {
        products: {
          items: [
            {
              uid: "OQ==",
              sku: "CFG",
              price_range: {
                minimum_price: { final_price: { value: 40 }, regular_price: { value: 50 } },
                maximum_price: { final_price: { value: 55 } },
              },
              price_tiers: [],
              variants: [
                { product: { sku: "CFG-BLACK-S", price_range: price(40, 50), price_tiers: [] } },
                {
                  product: {
                    sku: "CFG-BLACK-M",
                    price_range: price(55, 55),
                    price_tiers: [
                      { quantity: 3, final_price: { value: 50 }, discount: { percent_off: 9 } },
                    ],
                  },
                },
              ],
            },
          ],
        },
      },
    });
    const prices = await fetchProductPrices(store(), "CFG");
    expect(prices.variants).toEqual([
      { sku: "CFG-BLACK-S", final: 40, regular: 50, tiers: [] },
      {
        sku: "CFG-BLACK-M",
        final: 55,
        regular: 55,
        tiers: [{ quantity: 3, price: 50, percentOff: 9 }],
      },
    ]);
    expect(magento.mock.calls[0]?.[2]).toMatchObject({ method: "POST" });
  });

  it("drops a variant Magento answers without a price", () => {
    expect(toVariantPrices([{ product: null }, null])).toEqual([]);
  });
});

describe("VariantBuyBox", () => {
  const render = (
    query: string,
    variants: Parameters<typeof VariantBuyBox>[0]["variants"],
    inStock: boolean | null = true,
    reserveNote = false,
  ) => {
    search.value = query;
    return renderToStaticMarkup(
      <ProductSelectionProvider options={product}>
        <VariantBuyBox
          variants={variants}
          inStock={variants === null ? null : inStock}
          reserveNote={reserveNote}
        />
      </ProductSelectionProvider>,
    );
  };
  const stock = (sku: string, inStock: boolean) => ({
    uid: btoa(sku),
    sku,
    inStock,
    onlyLeft: null,
  });

  it("asks for the options until every one is chosen", () => {
    const html = render("color=4", [stock("CFG-BLACK-S", true)]);
    expect(html).toContain(en.product.chooseOptions);
    expect(html).toMatch(/<button[^>]* disabled/);
  });

  it("follows the chosen variant's stock", () => {
    expect(render("color=4&size=31", [stock("CFG-BLACK-S", true)])).toContain(
      'data-stock="in-stock"',
    );
    expect(render("color=4&size=32", [stock("CFG-BLACK-M", false)])).toContain(
      'data-stock="sold-out"',
    );
  });

  it("counts a variant the stock entry does not list as sold out, and is neutral before stock", () => {
    expect(render("color=4&size=31", [])).toContain('data-stock="sold-out"');
    expect(render("color=4&size=31", null)).toContain('data-stock="unknown"');
  });

  it("shows the sold-out state, not the request for options, when Magento reports the product sold out", () => {
    const all = variants.map((entry) => stock(entry.product.sku, false));
    const html = render("", all, false);
    const allSoldOut = en.product.allSoldOut;
    expect(html).toContain('data-stock="sold-out"');
    expect(html).toContain(allSoldOut);
    expect(html).not.toContain(en.product.chooseOptions);
    // The button says "Sold out" (#243), disabled.
    expect(html).toMatch(/<button[^>]* disabled=""[^>]*>Sold out<\/button>/);
    // The product's own status is Magento's: an empty entry with the product sold out says so.
    expect(render("", [], false)).toContain(allSoldOut);
    // The product in stock: the shopper still chooses, whatever the entries say (rule 17).
    const inStock = render("", all, true);
    expect(inStock).toContain(en.product.chooseOptions);
    expect(inStock).not.toContain(allSoldOut);
  });

  it("keeps the note's line in every state of a product the catalogue saw sold out", () => {
    const all = variants.map((entry) => stock(entry.product.sku, false));
    for (const html of [
      render("", null, true, true),
      render("", all, true, true),
      render("", all, false, true),
    ]) {
      expect(html).toMatch(/data-slot="stock-note"/);
    }
    // Otherwise the box is the board's: the badge's line and the button, no note line.
    expect(render("", null)).not.toMatch(/data-slot="stock-note"/);
  });
});
