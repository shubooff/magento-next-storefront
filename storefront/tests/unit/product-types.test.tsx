import { renderToStaticMarkup } from "../support/render";
import { describe, expect, it, vi } from "vitest";

import {
  toBundleOptions,
  toBundlePrices,
  toChildPrices,
  toChildStock,
  toDownloadableOptions,
  toGroupedOptions,
  toLinkPrices,
} from "@/lib/catalog/product";
import {
  bundleState,
  chooseBundle,
  downloadableState,
  groupedState,
  initialBundleChoice,
  initialGroupedChoice,
  parseQuantity,
  setBundleQuantity,
} from "@/lib/catalog/product-choice";
import type { PurchaseStock } from "@/lib/catalog/product-choice";
import type {
  BundleOptions,
  DownloadableOptions,
  GroupedOptions,
  Product,
  ProductOptions,
} from "@/lib/catalog/types";
import { translator } from "@/lib/i18n/messages";
import { storeFromCode } from "@/lib/store/request";
import { en } from "@/messages/en";

vi.mock("@/lib/magento/magento", () => ({ magento: vi.fn() }));
vi.mock("@/components/ui/image", () => ({
  Image: ({ alt, src }: { alt: string; src: string }) => <span data-image={src} data-alt={alt} />,
}));

const { ProductPurchase } = await import("@/components/product/product-purchase");
const { ProductPriceView } = await import("@/components/product/product-price-view");
const { PurchaseOptionsForm } = await import("@/components/product/purchase-options-form");
const { PurchaseChoiceProvider } = await import("@/components/product/purchase-choice");

const t = translator("en-US");
const money = { locale: "en-US", currency: "USD" };

// The demo catalogue's W-BND-01 as Magento answers it, trimmed: a required select and radio, an
// optional checkbox item with a quantity the shopper sets, an optional multi-select.
const bundleItems = [
  {
    uid: "item-tee",
    title: "Tee",
    required: true,
    type: "radio",
    position: 2,
    options: [
      {
        uid: "tee-black",
        label: "Tee, black",
        quantity: 1,
        can_change_quantity: false,
        is_default: false,
        position: 2,
        product: { sku: "TEE-BLK" },
      },
      {
        uid: "tee-white",
        label: "Tee, white",
        quantity: 1,
        can_change_quantity: false,
        is_default: true,
        position: 1,
        product: { sku: "TEE-WHT" },
      },
    ],
  },
  {
    uid: "item-bag",
    title: "Bag",
    required: true,
    type: "select",
    position: 1,
    options: [
      {
        uid: "bag-tote",
        label: "Tote",
        quantity: 1,
        can_change_quantity: false,
        is_default: false,
        position: 1,
        product: { sku: "BAG-1" },
      },
      {
        uid: "bag-mini",
        label: "Mini",
        quantity: 1,
        can_change_quantity: false,
        is_default: false,
        position: 2,
        product: { sku: "BAG-2" },
      },
    ],
  },
  {
    uid: "item-socks",
    title: "Socks",
    required: false,
    type: "checkbox",
    position: 3,
    options: [
      {
        uid: "socks-merino",
        label: "Merino",
        quantity: 2,
        can_change_quantity: true,
        is_default: false,
        position: 1,
        product: { sku: "SCK-1" },
      },
    ],
  },
  {
    uid: "item-jewellery",
    title: "Jewellery",
    required: false,
    type: "multi",
    position: 4,
    options: [
      {
        uid: "jwl-ring",
        label: "Ring",
        quantity: 1,
        can_change_quantity: false,
        is_default: false,
        position: 1,
        product: { sku: "JWL-1" },
      },
      null,
    ],
  },
];

const bundle: BundleOptions = toBundleOptions(bundleItems);

const inStock = { inStock: true, onlyLeft: null };
const soldOut = { inStock: false, onlyLeft: null };
const stockOf = (own = inStock, children: Record<string, typeof inStock> = {}): PurchaseStock => ({
  own,
  bySku: new Map(Object.entries(children)),
});

describe("toBundleOptions", () => {
  it("keeps Magento's item and selection order, inputs, defaults and quantities", () => {
    expect(bundle.items.map((item) => [item.title, item.input, item.required])).toEqual([
      ["Bag", "select", true],
      ["Tee", "radio", true],
      ["Socks", "checkbox", false],
      ["Jewellery", "multi", false],
    ]);
    expect(bundle.items[1]?.selections.map((selection) => selection.uid)).toEqual([
      "tee-white",
      "tee-black",
    ]);
    expect(bundle.items[2]?.selections[0]).toEqual({
      uid: "socks-merino",
      label: "Merino",
      sku: "SCK-1",
      quantity: 2,
      canChangeQuantity: true,
      isDefault: false,
    });
    expect(bundle.items[3]?.selections).toHaveLength(1);
  });

  it("drops an optional item it cannot show, and every item when a required one is unusable", () => {
    const odd = { ...bundleItems[2], uid: "odd", type: "slider", required: false };
    expect(toBundleOptions([...bundleItems, odd]).items).toHaveLength(4);
    expect(toBundleOptions([...bundleItems, { ...odd, required: true }]).items).toEqual([]);
    const empty = { ...bundleItems[0], options: [] };
    expect(toBundleOptions([empty]).items).toEqual([]);
  });
});

describe("toGroupedOptions", () => {
  it("lists the children by position with their default quantity, placeholder images as none", () => {
    const grouped = toGroupedOptions([
      {
        position: 2,
        qty: 0,
        product: {
          uid: "Mg==",
          sku: "B",
          name: "Second",
          thumbnail: {
            url: "https://m/media/catalog/product/placeholder/default/x.jpg",
            label: null,
          },
        },
      },
      {
        position: 1,
        qty: 1,
        product: {
          uid: "MQ==",
          sku: "A",
          name: "First",
          thumbnail: { url: "https://m/media/a.png", label: "A front" },
        },
      },
      { position: 3, qty: 1, product: { uid: "Mw==", sku: null, name: "No SKU", thumbnail: null } },
    ]);
    expect(grouped.children).toEqual([
      {
        uid: "MQ==",
        sku: "A",
        name: "First",
        quantity: 1,
        image: { url: "https://m/media/a.png", label: "A front" },
      },
      { uid: "Mg==", sku: "B", name: "Second", quantity: 0, image: null },
    ]);
  });
});

describe("toDownloadableOptions", () => {
  it("sorts links and samples and reads whether links are bought separately", () => {
    const options = toDownloadableOptions(
      " Sizes ",
      1,
      [
        { uid: "l2", title: "Size M", sort_order: 2 },
        { uid: "l1", title: "Size S", sort_order: 1 },
        { uid: "l3", title: " ", sort_order: 3 },
      ],
      [
        {
          title: "Fabric guide",
          sort_order: 2,
          sample_url: "http://shop.test:3000/downloadable/download/sample/sample_id/2/",
        },
        { title: "Preview", sort_order: 1, sample_url: "https://elsewhere.example/sample.pdf" },
      ],
    );
    expect(options).toEqual({
      kind: "downloadable",
      title: "Sizes",
      separately: true,
      links: [
        { uid: "l1", title: "Size S" },
        { uid: "l2", title: "Size M" },
      ],
      samples: [
        { title: "Preview", path: null },
        { title: "Fabric guide", path: "/downloadable/download/sample/sample_id/2/" },
      ],
    });
    expect(toDownloadableOptions(null, 0, [], null).separately).toBe(false);
  });
});

describe("option prices", () => {
  const items = [
    {
      options: [
        { uid: "a", price: 0, price_type: "FIXED" },
        { uid: "b", price: 2, price_type: "FIXED" },
        { uid: "c", price: 10, price_type: "PERCENT" },
        { uid: "d", price: 5, price_type: "DYNAMIC" },
      ],
    },
  ];

  it("lists a fixed-price bundle's selection prices as Magento gives them", () => {
    expect(toBundlePrices(false, items)).toEqual([
      { uid: "a", kind: "amount", value: 0 },
      { uid: "b", kind: "amount", value: 2 },
      { uid: "c", kind: "percent", value: 10 },
    ]);
  });

  it("lists none for a dynamic-price bundle", () => {
    expect(toBundlePrices(true, items)).toEqual([]);
    expect(toBundlePrices(null, items)).toEqual([]);
  });

  it("lists a downloadable product's link prices", () => {
    expect(toLinkPrices([{ uid: "l1", price: 12 }, { uid: "l2", price: null }, null])).toEqual([
      { uid: "l1", kind: "amount", value: 12 },
    ]);
  });
});

describe("toChildPrices", () => {
  it("keeps each child's uid with Magento's price", () => {
    const price = (final: number) => ({
      minimum_price: { regular_price: { value: final }, final_price: { value: final } },
    });
    expect(
      toChildPrices([
        { product: { uid: "MQ==", sku: "A", price_range: price(18), price_tiers: [] } },
        { product: { uid: "Mg==", sku: null, price_range: price(12), price_tiers: [] } },
        null,
      ]),
    ).toEqual([{ uid: "MQ==", sku: "A", final: 18, regular: 18, tiers: [] }]);
  });
});

describe("toChildStock", () => {
  it("lists each product once, sold-out ones included", () => {
    expect(
      toChildStock([
        { uid: "MQ==", sku: "A", stock_status: "IN_STOCK", only_x_left_in_stock: 2 },
        { uid: "MQ==", sku: "A", stock_status: "IN_STOCK" },
        { uid: "Mg==", sku: "B", stock_status: "OUT_OF_STOCK" },
        null,
      ]),
    ).toEqual([
      { uid: "MQ==", sku: "A", inStock: true, onlyLeft: 2 },
      { uid: "Mg==", sku: "B", inStock: false, onlyLeft: null },
    ]);
  });
});

describe("parseQuantity", () => {
  it("accepts whole numbers only", () => {
    expect(parseQuantity(" 3 ")).toBe(3);
    expect(parseQuantity("0")).toBe(0);
    // The cart's limit for one line, which the add-to-cart schema keeps.
    expect(parseQuantity("999")).toBe(999);
    for (const text of ["", "-1", "1.5", "2e3", "abc", "1000", "10001"])
      expect(parseQuantity(text)).toBeNull();
  });
});

describe("bundleState", () => {
  it("rounds a decimal default quantity to a whole number of at least 1", () => {
    const decimal = toBundleOptions([
      {
        ...bundleItems[2],
        options: [{ ...bundleItems[2]!.options[0]!, uid: "half", quantity: 0.4 }],
      },
    ]);
    expect(initialBundleChoice(decimal).quantities).toEqual({ half: "1" });
  });

  it("starts from Magento's defaults: one for a single choice", () => {
    expect(initialBundleChoice(bundle)).toEqual({
      selected: {
        "item-bag": [],
        "item-tee": ["tee-white"],
        "item-socks": [],
        "item-jewellery": [],
      },
      quantities: {
        "bag-tote": "1",
        "bag-mini": "1",
        "tee-white": "1",
        "tee-black": "1",
        "socks-merino": "2",
        "jwl-ring": "1",
      },
    });
  });

  it("asks for every required item before anything else", () => {
    const start = initialBundleChoice(bundle);
    expect(bundleState(bundle, start, stockOf())).toEqual({ kind: "choose" });
    const chosen = chooseBundle(start, "item-bag", ["bag-mini"]);
    expect(bundleState(bundle, chosen, null)).toEqual({ kind: "ready", stock: null });
    expect(bundleState(bundle, chooseBundle(chosen, "item-tee", []), stockOf())).toEqual({
      kind: "choose",
    });
  });

  it("needs a quantity of at least 1 where the shopper sets it", () => {
    const chosen = chooseBundle(
      chooseBundle(initialBundleChoice(bundle), "item-bag", ["bag-tote"]),
      "item-socks",
      ["socks-merino"],
    );
    expect(bundleState(bundle, setBundleQuantity(chosen, "socks-merino", "0"), null)).toEqual({
      kind: "quantity",
    });
    expect(bundleState(bundle, setBundleQuantity(chosen, "socks-merino", "3"), null).kind).toBe(
      "ready",
    );
  });

  it("is sold out when the bundle or a chosen selection's product is, or stock does not list it", () => {
    const chosen = chooseBundle(initialBundleChoice(bundle), "item-bag", ["bag-tote"]);
    const all = { "BAG-1": inStock, "BAG-2": soldOut, "TEE-WHT": inStock };
    expect(bundleState(bundle, chosen, stockOf(inStock, all))).toEqual({
      kind: "ready",
      stock: inStock,
    });
    expect(bundleState(bundle, chosen, stockOf(soldOut, all))).toEqual({
      kind: "ready",
      stock: soldOut,
    });
    const mini = chooseBundle(chosen, "item-bag", ["bag-mini"]);
    expect(bundleState(bundle, mini, stockOf(inStock, all))).toEqual({
      kind: "ready",
      stock: soldOut,
    });
    expect(bundleState(bundle, chosen, stockOf(inStock, { "BAG-1": inStock }))).toEqual({
      kind: "ready",
      stock: soldOut,
    });
  });
});

const grouped: GroupedOptions = {
  kind: "grouped",
  children: [
    { uid: "MQ==", sku: "A", name: "First", quantity: 1, image: null },
    { uid: "Mg==", sku: "B", name: "Second", quantity: 0, image: null },
  ],
};

describe("groupedState", () => {
  it("needs one child above zero and whole numbers in every field", () => {
    const start = initialGroupedChoice(grouped);
    expect(start).toEqual({ A: "1", B: "0" });
    expect(groupedState(grouped, start, null)).toEqual({ kind: "ready", stock: null });
    expect(groupedState(grouped, { A: "0", B: "0" }, null)).toEqual({ kind: "choose" });
    expect(groupedState(grouped, { A: "1", B: "x" }, null)).toEqual({ kind: "quantity" });
  });

  it("reads an empty field as 0, as Magento's grouped form does", () => {
    expect(groupedState(grouped, { A: "2", B: " " }, null)).toEqual({ kind: "ready", stock: null });
    expect(groupedState(grouped, { A: "", B: "" }, null)).toEqual({ kind: "choose" });
  });

  it("rounds a decimal default quantity to a whole number", () => {
    const decimal: GroupedOptions = {
      ...grouped,
      children: grouped.children.map((child, index) => ({
        ...child,
        quantity: [1.5, 0.4][index] ?? 0,
      })),
    };
    expect(initialGroupedChoice(decimal)).toEqual({ A: "2", B: "0" });
  });

  it("ignores a sold-out child's field and follows the grouped product's own stock", () => {
    const children = { A: soldOut, B: inStock };
    expect(groupedState(grouped, { A: "1", B: "0" }, stockOf(inStock, children))).toEqual({
      kind: "choose",
    });
    expect(groupedState(grouped, { A: "x", B: "2" }, stockOf(inStock, children))).toEqual({
      kind: "ready",
      stock: inStock,
    });
    expect(groupedState(grouped, { A: "0", B: "2" }, stockOf(soldOut, children))).toEqual({
      kind: "ready",
      stock: soldOut,
    });
  });
});

const downloadable: DownloadableOptions = {
  kind: "downloadable",
  title: "Sizes",
  separately: true,
  links: [
    { uid: "l1", title: "Size S" },
    { uid: "l2", title: "Size M" },
  ],
  samples: [
    { title: "Preview", path: "/downloadable/download/sample/sample_id/1/" },
    { title: "Fabric guide", path: null },
  ],
};

describe("downloadableState", () => {
  it("needs one link when they are bought separately; stock is the product's own", () => {
    expect(downloadableState(downloadable, [], stockOf())).toEqual({ kind: "choose" });
    expect(downloadableState(downloadable, ["l2"], stockOf(soldOut))).toEqual({
      kind: "ready",
      stock: soldOut,
    });
    expect(downloadableState({ ...downloadable, separately: false }, [], null)).toEqual({
      kind: "ready",
      stock: null,
    });
  });
});

describe("ProductPriceView", () => {
  const prices = { minimum: 84.4, maximum: 422, regular: 84.4, tiers: [] };
  it("writes a range as from–to, or From always", () => {
    expect(
      renderToStaticMarkup(
        <ProductPriceView prices={prices} money={money} t={t} display="range" />,
      ),
    ).toContain("$84.40 – $422.00");
    const from = renderToStaticMarkup(
      <ProductPriceView prices={{ ...prices, maximum: 84.4 }} money={money} t={t} display="from" />,
    );
    expect(from).toContain(en.product.priceFrom);
  });

  it("keeps the tier list below a range", () => {
    const html = renderToStaticMarkup(
      <ProductPriceView
        prices={{ ...prices, tiers: [{ quantity: 2, price: 80, percentOff: 5 }] }}
        money={money}
        t={t}
        display="range"
      />,
    );
    expect(html).toContain("$84.40 – $422.00");
    expect(html).toContain('data-slot="tier-prices"');
  });
});

describe("option forms", () => {
  const render = (options: Exclude<ProductOptions, { kind: "configurable" }>, initial: unknown) =>
    renderToStaticMarkup(
      <PurchaseChoiceProvider initial={initial}>
        <PurchaseOptionsForm
          options={options}
          prices={{
            children: [{ uid: "MQ==", sku: "A", final: 15, regular: 18, tiers: [] }],
            options: [
              { uid: "bag-mini", kind: "amount", value: 2 },
              { uid: "l2", kind: "amount", value: 12 },
            ],
          }}
          money={money}
        />
      </PurchaseChoiceProvider>,
    );

  it("renders a bundle item by its input type, with Magento's listed selection prices", () => {
    const html = render(bundle, initialBundleChoice(bundle));
    expect(html).toContain('data-input="select"');
    expect(html).toContain("<select");
    expect(html).toContain("Mini, +$2.00");
    expect(html).toMatch(/checked="" value="tee-white"/);
    expect(html).toMatch(/type="checkbox"[^>]*value="socks-merino"/);
    expect(html).toContain("Bag · required");
    // A multi-select item is the board's native multi-select, without the drop-down's chevron.
    expect(html).toMatch(
      /<select data-slot="native-select" class="[^"]*h-16[^"]*" id="[^"]+" multiple=""/,
    );
    expect(html).toContain("Jewellery · optional, choose any");
    expect(html).toContain(en.product.bundlePriceNote);
  });

  it("renders a grouped product's children with their own prices and quantity steppers", () => {
    const html = render(grouped, initialGroupedChoice(grouped));
    expect(html).toContain("$15.00");
    expect(html).toContain("<s");
    expect(html.match(/data-slot="quantity-stepper"/g)).toHaveLength(2);
  });

  it("renders a downloadable product's link checkboxes with prices, and its samples", () => {
    const html = render(downloadable, []);
    expect(html.match(/type="checkbox"/g)).toHaveLength(2);
    expect(html).toContain("+$12.00");
    // A sample the storefront serves is a download link (D-145); one it does not, its title alone.
    expect(html).toMatch(
      /<a href="\/downloadable\/download\/sample\/sample_id\/1\/" download=""[^>]*>Preview<\/a>/,
    );
    expect(html).toContain("Fabric guide");
    expect(html).not.toMatch(/<a[^>]*>Fabric guide/);
  });
});

describe("ProductPurchase", () => {
  const product = (type: Product["type"], options: ProductOptions): Product => ({
    uid: "MQ==",
    sku: "SKU",
    name: "Name",
    urlKey: "name",
    type,
    image: null,
    gallery: [],
    description: "" as Product["description"],
    shortDescription: "" as Product["shortDescription"],
    metaTitle: null,
    summary: "",
    stockStatus: null,
    breadcrumbs: [],
    attributes: [],
    options,
    customOptions: [],
    unsupportedOption: false,
    contentBlock: null,
  });

  it.each([
    ["bundle", bundle, en.product.chooseBundle],
    [
      "grouped",
      { ...grouped, children: grouped.children.map((c) => ({ ...c, quantity: 0 })) },
      en.product.chooseQuantity,
    ],
    ["downloadable", downloadable, en.product.chooseLinks],
  ] as const)(
    "shows a %s product's options above a disabled buy box asking for them",
    (type, options, hint) => {
      const html = renderToStaticMarkup(
        <ProductPurchase
          store={storeFromCode("default")}
          product={product(type, options)}
          locale="en-US"
          t={t}
        />,
      );
      expect(html).toContain(`data-kind="${type}"`);
      expect(html).toContain(hint);
      expect(html).toMatch(/data-slot="add-to-cart"[^>]*disabled/);
      expect(html).not.toContain(en.product.notAvailable);
    },
  );

  it("shows the not-available state when options do not match the type or offer nothing", () => {
    for (const [type, options] of [
      ["grouped", bundle],
      ["bundle", { kind: "bundle", items: [] }],
      ["downloadable", { ...downloadable, links: [] }],
    ] as const) {
      const html = renderToStaticMarkup(
        <ProductPurchase
          store={storeFromCode("default")}
          product={product(type, options)}
          locale="en-US"
          t={t}
        />,
      );
      expect(html).toContain(en.product.notAvailable);
      // The board's way to order it anyway: the contact page.
      expect(html).toMatch(/<a [^>]*href="\/contact"[^>]*>Contact us<\/a>/);
    }
  });
});
