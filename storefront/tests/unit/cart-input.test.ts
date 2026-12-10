import { describe, expect, it } from "vitest";

import {
  addedQuantity,
  bundleItem,
  downloadableItem,
  groupedItem,
  raisesLine,
  variantItem,
  withCustomOptions,
  withQuantity,
} from "@/lib/cart/buy-item";
import { addToCartSchema, toCartItems } from "@/lib/cart/input";
import type {
  BundleOptions,
  ConfigurableOptions,
  DownloadableOptions,
  GroupedOptions,
} from "@/lib/catalog/types";

// The product form to Magento's CartItemInput (spec 05, section 4.4): one test per product type.
// P5-1 added simple, virtual and configurable; P5-8 adds bundle, grouped and downloadable (D-144).

// Magento's UIDs: base64 of `bundle/<item>/<selection>/<quantity>` and `downloadable/<link>`.
const TOTE = "YnVuZGxlLzEwLzIwLzE="; // bundle/10/20/1
const MERINO = "YnVuZGxlLzEyLzI1LzI="; // bundle/12/25/2
const SIZE_M = "ZG93bmxvYWRhYmxlLzU="; // downloadable/5
// Custom options (P5-10, D-150): `custom-option/<option>` typed, `custom-option/<option>/<value>` chosen.
const MONOGRAM = "Y3VzdG9tLW9wdGlvbi82"; // custom-option/6
const LINEN = "Y3VzdG9tLW9wdGlvbi84Lzg="; // custom-option/8/8
const STAR = "Y3VzdG9tLW9wdGlvbi8xMS8xMw=="; // custom-option/11/13
const CUSTOM = { selected: [LINEN, STAR], entered: [{ uid: MONOGRAM, value: "ABC" }] };

const swatch = { kind: "none" } as never;

describe("toCartItems", () => {
  it("sends a simple or virtual product by its SKU", () => {
    const input = addToCartSchema.parse({ kind: "simple", sku: "E2E-VIRTUAL", quantity: 3 });
    expect(toCartItems(input)).toEqual([{ sku: "E2E-VIRTUAL", quantity: 3 }]);
  });

  it("sends a configurable product as its parent with the chosen values' UIDs", () => {
    const input = addToCartSchema.parse({
      kind: "configurable",
      sku: "W-DRS-01",
      selected: ["Y29uZmlndXJhYmxlLzkzLzEw", "Y29uZmlndXJhYmxlLzE0NC8zMQ=="],
      quantity: 1,
    });
    expect(toCartItems(input)).toEqual([
      {
        sku: "W-DRS-01",
        quantity: 1,
        selected_options: ["Y29uZmlndXJhYmxlLzkzLzEw", "Y29uZmlndXJhYmxlLzE0NC8zMQ=="],
      },
    ]);
  });

  it("sends a bundle as the set with its selections, a quantity the shopper set as entered", () => {
    const input = addToCartSchema.parse({
      kind: "bundle",
      sku: "W-BND-01",
      selections: [{ uid: TOTE }, { uid: MERINO, quantity: 3 }],
      quantity: 2,
    });
    expect(toCartItems(input)).toEqual([
      {
        sku: "W-BND-01",
        quantity: 2,
        selected_options: [TOTE],
        entered_options: [{ uid: MERINO, value: "3" }],
      },
    ]);
  });

  it("sends a bundle without a quantity the shopper set as selections only", () => {
    const input = addToCartSchema.parse({
      kind: "bundle",
      sku: "E2E-BUNDLE",
      selections: [{ uid: TOTE }],
      quantity: 1,
    });
    expect(toCartItems(input)).toEqual([
      { sku: "E2E-BUNDLE", quantity: 1, selected_options: [TOTE] },
    ]);
  });

  it("sends a grouped product's children, each as its own line by its SKU", () => {
    const input = addToCartSchema.parse({
      kind: "grouped",
      children: [
        { sku: "E2E-PART-A", quantity: 1 },
        { sku: "E2E-PART-B", quantity: 2 },
      ],
    });
    expect(toCartItems(input)).toEqual([
      { sku: "E2E-PART-A", quantity: 1 },
      { sku: "E2E-PART-B", quantity: 2 },
    ]);
  });

  it("sends a downloadable product with its chosen links, or alone when all come with it", () => {
    const chosen = addToCartSchema.parse({
      kind: "downloadable",
      sku: "STU-PAT-02",
      links: [SIZE_M],
      quantity: 1,
    });
    expect(toCartItems(chosen)).toEqual([
      { sku: "STU-PAT-02", quantity: 1, selected_options: [SIZE_M] },
    ]);
    const all = addToCartSchema.parse({
      kind: "downloadable",
      sku: "E2E-DOWNLOAD",
      links: [],
      quantity: 1,
    });
    expect(toCartItems(all)).toEqual([{ sku: "E2E-DOWNLOAD", quantity: 1 }]);
  });

  it("adds a simple product's custom options: chosen values selected, typed ones entered", () => {
    expect(
      toCartItems(
        addToCartSchema.parse({ kind: "simple", sku: "E2E-CUSTOM", quantity: 2, custom: CUSTOM }),
      ),
    ).toEqual([
      {
        sku: "E2E-CUSTOM",
        quantity: 2,
        selected_options: [LINEN, STAR],
        entered_options: [{ uid: MONOGRAM, value: "ABC" }],
      },
    ]);
  });

  it("adds a configurable product's custom options after its values' UIDs", () => {
    const input = addToCartSchema.parse({
      kind: "configurable",
      sku: "W-DRS-01",
      selected: ["Y29uZmlndXJhYmxlLzkzLzUw"],
      quantity: 1,
      custom: { selected: [], entered: [{ uid: MONOGRAM, value: "AB" }] },
    });
    expect(toCartItems(input)).toEqual([
      {
        sku: "W-DRS-01",
        quantity: 1,
        selected_options: ["Y29uZmlndXJhYmxlLzkzLzUw"],
        entered_options: [{ uid: MONOGRAM, value: "AB" }],
      },
    ]);
  });

  it("adds a bundle's custom options to its selections and their entered quantities", () => {
    const input = addToCartSchema.parse({
      kind: "bundle",
      sku: "E2E-BUNDLE",
      selections: [{ uid: TOTE }, { uid: MERINO, quantity: 3 }],
      quantity: 1,
      custom: CUSTOM,
    });
    expect(toCartItems(input)).toEqual([
      {
        sku: "E2E-BUNDLE",
        quantity: 1,
        selected_options: [TOTE, LINEN, STAR],
        entered_options: [
          { uid: MERINO, value: "3" },
          { uid: MONOGRAM, value: "ABC" },
        ],
      },
    ]);
  });

  it("adds a downloadable product's custom options, with or without its links", () => {
    const input = (links: string[]) =>
      addToCartSchema.parse({
        kind: "downloadable",
        sku: "E2E-DOWNLOAD",
        links,
        quantity: 1,
        custom: { selected: [LINEN], entered: [] },
      });
    expect(toCartItems(input([SIZE_M]))).toEqual([
      { sku: "E2E-DOWNLOAD", quantity: 1, selected_options: [SIZE_M, LINEN] },
    ]);
    expect(toCartItems(input([]))).toEqual([
      { sku: "E2E-DOWNLOAD", quantity: 1, selected_options: [LINEN] },
    ]);
  });

  it("refuses custom options on a grouped product, an empty or overlong typed value and a bad UID", () => {
    for (const input of [
      {
        kind: "grouped",
        children: [{ sku: "E2E-PART-A", quantity: 1 }],
        custom: { selected: [], entered: [] },
      },
      { kind: "simple", sku: "E2E-CUSTOM", quantity: 1, custom: { selected: [] } },
      {
        kind: "simple",
        sku: "E2E-CUSTOM",
        quantity: 1,
        custom: { selected: [], entered: [{ uid: MONOGRAM, value: "" }] },
      },
      {
        kind: "simple",
        sku: "E2E-CUSTOM",
        quantity: 1,
        custom: { selected: [], entered: [{ uid: MONOGRAM, value: "x".repeat(2001) }] },
      },
      {
        kind: "simple",
        sku: "E2E-CUSTOM",
        quantity: 1,
        custom: { selected: ["custom-option/8/8"], entered: [] },
      },
      {
        kind: "simple",
        sku: "E2E-CUSTOM",
        quantity: 1,
        custom: { selected: [], entered: [{ uid: MONOGRAM, value: "A", price: 0 }] },
      },
    ]) {
      expect(addToCartSchema.safeParse(input).success).toBe(false);
    }
  });

  it("refuses an unknown kind, an extra field, a missing choice and a value that is not a UID", () => {
    for (const input of [
      { kind: "gift-card", sku: "GC-1", quantity: 1 },
      { kind: "bundle", sku: "E2E-BUNDLE", quantity: 1 },
      { kind: "bundle", sku: "E2E-BUNDLE", selections: [], quantity: 1 },
      { kind: "bundle", sku: "E2E-BUNDLE", selections: [{ uid: TOTE, price: 0 }], quantity: 1 },
      { kind: "bundle", sku: "E2E-BUNDLE", selections: [{ uid: TOTE, quantity: 0 }], quantity: 1 },
      { kind: "grouped", children: [] },
      { kind: "grouped", sku: "E2E-GROUPED", children: [{ sku: "E2E-PART-A", quantity: 1 }] },
      { kind: "grouped", children: [{ sku: "E2E-PART-A", quantity: 1.5 }] },
      { kind: "downloadable", sku: "E2E-DOWNLOAD", links: ["../etc"], quantity: 1 },
      { kind: "downloadable", sku: "E2E-DOWNLOAD", quantity: 1 },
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

const product = {
  sku: "P",
  variantSku: null,
  name: "Product",
  urlKey: "product",
  image: null,
  options: [],
};

describe("bundleItem", () => {
  const options: BundleOptions = {
    kind: "bundle",
    items: [
      {
        uid: "YnVuZGxlLzEw",
        title: "Bag",
        required: true,
        input: "select",
        selections: [
          {
            uid: TOTE,
            label: "Leather Tote",
            sku: "B1",
            quantity: 1,
            canChangeQuantity: false,
            isDefault: true,
          },
        ],
      },
      {
        uid: "YnVuZGxlLzEy",
        title: "Socks",
        required: false,
        input: "checkbox",
        selections: [
          {
            uid: MERINO,
            label: "Merino",
            sku: "S1",
            quantity: 2,
            canChangeQuantity: true,
            isDefault: false,
          },
        ],
      },
    ],
  };

  it("adds every chosen selection, with the typed quantity where the shopper sets one", () => {
    const item = bundleItem(product, options, {
      selected: { YnVuZGxlLzEw: [TOTE], YnVuZGxlLzEy: [MERINO] },
      quantities: { [MERINO]: "3" },
    });
    expect(item).toEqual({
      input: {
        kind: "bundle",
        sku: "P",
        selections: [{ uid: TOTE }, { uid: MERINO, quantity: 3 }],
      },
      product: {
        ...product,
        options: [
          { label: "Bag", value: "Leather Tote" },
          { label: "Socks", value: "Merino" },
        ],
      },
    });
    expect(withQuantity(item!.input, 2)).toEqual({ ...item!.input, quantity: 2 });
  });

  it("is null while a typed quantity is not a whole number of at least 1, or nothing is chosen", () => {
    const selected = { YnVuZGxlLzEw: [TOTE], YnVuZGxlLzEy: [MERINO] };
    expect(bundleItem(product, options, { selected, quantities: { [MERINO]: "0" } })).toBeNull();
    expect(bundleItem(product, options, { selected, quantities: { [MERINO]: "x" } })).toBeNull();
    expect(bundleItem(product, options, { selected: {}, quantities: {} })).toBeNull();
  });
});

describe("groupedItem", () => {
  const options: GroupedOptions = {
    kind: "grouped",
    children: [
      { uid: "a", sku: "A", name: "Part A", quantity: 1, image: null },
      { uid: "b", sku: "B", name: "Part B", quantity: 0, image: null },
      { uid: "c", sku: "C", name: "Part C", quantity: 0, image: null },
    ],
  };

  it("adds each child above zero and leaves out sold-out ones", () => {
    const item = groupedItem(product, options, { A: "1", B: "", C: "4" }, (sku) => sku === "C");
    expect(item).toEqual({
      input: { kind: "grouped", children: [{ sku: "A", quantity: 1 }] },
      product: { ...product, options: [{ label: "Part A", value: "1" }] },
    });
    expect(withQuantity(item!.input, 5)).toEqual(item!.input);
    expect(addedQuantity(withQuantity(item!.input, 5))).toBe(1);
  });

  it("is null while a field is not a whole number or no child is wanted", () => {
    expect(groupedItem(product, options, { A: "-1" }, () => false)).toBeNull();
    expect(groupedItem(product, options, { A: "0", B: "0" }, () => false)).toBeNull();
  });
});

describe("downloadableItem", () => {
  const links = [
    { uid: SIZE_M, title: "Size M" },
    { uid: "ZG93bmxvYWRhYmxlLzY=", title: "Size L" },
  ];

  it("adds the chosen links when they are bought separately, null with none", () => {
    const options: DownloadableOptions = {
      kind: "downloadable",
      title: "Sizes",
      separately: true,
      links,
      samples: [],
    };
    expect(downloadableItem(product, options, [SIZE_M])).toEqual({
      input: { kind: "downloadable", sku: "P", links: [SIZE_M] },
      product: { ...product, options: [{ label: "Sizes", value: "Size M" }] },
    });
    expect(downloadableItem(product, options, [])).toBeNull();
  });

  it("adds the product alone when every link comes with it", () => {
    const options: DownloadableOptions = {
      kind: "downloadable",
      title: "",
      separately: false,
      links,
      samples: [],
    };
    expect(downloadableItem(product, options, [])).toEqual({
      input: { kind: "downloadable", sku: "P", links: [] },
      product,
    });
  });
});

describe("withCustomOptions", () => {
  const product = {
    sku: "E2E-CUSTOM",
    variantSku: null,
    name: "E2E Custom options",
    urlKey: "e2e-custom",
    image: null,
    options: [],
  };
  const labels = [{ label: "Monogram", value: "ABC" }];

  it("adds the options to the input and their labels to the line", () => {
    expect(
      withCustomOptions({ kind: "simple", sku: "E2E-CUSTOM", quantity: 1 }, product, {
        input: CUSTOM,
        labels,
      }),
    ).toEqual({
      input: { kind: "simple", sku: "E2E-CUSTOM", quantity: 1, custom: CUSTOM },
      product: { ...product, options: labels, customOptions: true },
    });
  });

  it("sends no custom part when nothing was filled in", () => {
    expect(
      withCustomOptions({ kind: "simple", sku: "E2E-CUSTOM", quantity: 1 }, product, {
        input: { selected: [], entered: [] },
        labels: [],
      }).input,
    ).toEqual({ kind: "simple", sku: "E2E-CUSTOM", quantity: 1 });
  });
});

describe("raisesLine", () => {
  const plain = {};
  it("does not raise a line for an add with custom options, which the line does not name", () => {
    expect(raisesLine({ kind: "simple", custom: CUSTOM }, plain)).toBe(false);
    expect(raisesLine({ kind: "configurable", custom: CUSTOM }, plain)).toBe(false);
  });

  it("does not raise a line for a product with custom options left empty, whose lines may have some", () => {
    const product = {
      sku: "E2E-CUSTOM",
      variantSku: null,
      name: "E2E Custom options",
      urlKey: "e2e-custom",
      image: null,
      options: [],
    };
    const added = withCustomOptions({ kind: "simple", sku: "E2E-CUSTOM", quantity: 1 }, product, {
      input: { selected: [], entered: [] },
      labels: [],
    });
    expect(added.input).not.toHaveProperty("custom");
    expect(raisesLine(added.input, added.product)).toBe(false);
  });

  it("raises an existing line only for a choice the line names", () => {
    expect(raisesLine({ kind: "simple" }, plain)).toBe(true);
    expect(raisesLine({ kind: "configurable" }, plain)).toBe(true);
    expect(raisesLine({ kind: "bundle" }, plain)).toBe(false);
    expect(raisesLine({ kind: "grouped" }, plain)).toBe(false);
    expect(raisesLine({ kind: "downloadable" }, plain)).toBe(false);
  });
});
