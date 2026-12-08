import { describe, expect, it } from "vitest";

import { variantItem } from "@/lib/cart/buy-item";
import { addToCartSchema, toCartItem } from "@/lib/cart/input";
import type { ConfigurableOptions } from "@/lib/catalog/types";

// The product form to Magento's CartItemInput (spec 05, section 4.4): one test per product type
// P5-1 adds; P5-8 adds bundle, grouped and downloadable.

const swatch = { kind: "none" } as never;

describe("toCartItem", () => {
  it("sends a simple or virtual product by its SKU", () => {
    const input = addToCartSchema.parse({ kind: "simple", sku: "E2E-VIRTUAL", quantity: 3 });
    expect(toCartItem(input)).toEqual({ sku: "E2E-VIRTUAL", quantity: 3 });
  });

  it("sends a configurable product as its parent with the chosen values' UIDs", () => {
    const input = addToCartSchema.parse({
      kind: "configurable",
      sku: "W-DRS-01",
      selected: ["Y29uZmlndXJhYmxlLzkzLzEw", "Y29uZmlndXJhYmxlLzE0NC8zMQ=="],
      quantity: 1,
    });
    expect(toCartItem(input)).toEqual({
      sku: "W-DRS-01",
      quantity: 1,
      selected_options: ["Y29uZmlndXJhYmxlLzkzLzEw", "Y29uZmlndXJhYmxlLzE0NC8zMQ=="],
    });
  });

  it("refuses a kind P5-1 does not add, an extra field and a value that is not a UID", () => {
    for (const input of [
      { kind: "bundle", sku: "E2E-BUNDLE", quantity: 1 },
      { kind: "simple", sku: "E2E-SIMPLE", quantity: 1, price: 0 },
      { kind: "configurable", sku: "W-DRS-01", selected: ["<script>"], quantity: 1 },
      { kind: "configurable", sku: "W-DRS-01", selected: [], quantity: 1 },
    ]) {
      expect(addToCartSchema.safeParse(input).success).toBe(false);
    }
  });
});

describe("variantItem", () => {
  const options: ConfigurableOptions = {
    kind: "configurable",
    options: [
      { code: "size", label: "Size", values: [{ id: "31", uid: "U0laRS1T", label: "S", swatch }] },
      {
        code: "color",
        label: "Colour",
        values: [{ id: "10", uid: "T0xJVkU=", label: "Olive", swatch }],
      },
    ],
    variants: [],
  };
  const product = {
    sku: "W-DRS-01",
    variantSku: null,
    name: "Linen Wrap Dress",
    urlKey: "linen-wrap-dress",
    image: { url: "parent.jpg", label: "" },
    options: [],
  };

  it("names the parent, the values' UIDs and the line's labels in the options' order", () => {
    const variant = {
      uid: "v",
      sku: "W-DRS-01-OLIVE-S",
      options: { color: "10", size: "31" },
      image: { url: "olive.jpg", label: "" },
    };
    expect(variantItem(product, options, variant)).toEqual({
      input: { kind: "configurable", sku: "W-DRS-01", selected: ["U0laRS1T", "T0xJVkU="] },
      product: {
        ...product,
        variantSku: "W-DRS-01-OLIVE-S",
        image: { url: "olive.jpg", label: "" },
        options: [
          { label: "Size", value: "S" },
          { label: "Colour", value: "Olive" },
        ],
      },
    });
  });

  it("is null when a value of the variant is not among the options", () => {
    const variant = { uid: "v", sku: "X", options: { color: "99", size: "31" }, image: null };
    expect(variantItem(product, options, variant)).toBeNull();
  });
});
