import { HEX_COLOUR, toBreadcrumbs, toProductTile } from "@/lib/catalog/listing";
import { sampleUrlPath } from "@/lib/downloads/request";
import type {
  AttributeMetadata,
  BundleInput,
  BundleItem,
  BundleOptions,
  BundleSelection,
  CatalogImage,
  ChildPrice,
  CategoryLink,
  ConfigurableOption,
  ConfigurableOptions,
  CustomOption,
  CustomOptionInput,
  DownloadableOptions,
  GroupedChild,
  GroupedOptions,
  OptionPrice,
  OptionSwatch,
  ProductAttribute,
  ProductAttributeInput,
  ProductAttributeValue,
  ProductTile,
  ProductType,
  ProductVariant,
  StockStatus,
  TierPrice,
  VariantPrice,
  VariantStock,
  StockState,
} from "@/lib/catalog/types";
import type { ProductStockStatus, ProductTileFragment } from "@/lib/graphql/graphql";
import { sanitizeMagentoHtml } from "@/lib/html/sanitize";
import type { MagentoHtmlOptions } from "@/lib/html/sanitize";

// Maps Magento's product answers into the catalogue's product types (spec 03, section 4). Pure, so
// unit tests cover it without Magento.

type MagentoImage = { readonly url: string | null; readonly label: string | null } | null;

type MagentoGalleryEntry = {
  readonly __typename: string;
  readonly url: string | null;
  readonly label: string | null;
  readonly position: number | null;
  readonly disabled: boolean | null;
} | null;

type MagentoAttributeValue =
  | { readonly code: string; readonly value: string }
  | { readonly code: string; readonly selected_options: ReadonlyArray<{ label: string } | null> }
  | null;

type MagentoProductCategory = {
  readonly uid: string;
  readonly name: string | null;
  readonly url_path: string | null;
  readonly level: number | null;
  readonly breadcrumbs: Parameters<typeof toBreadcrumbs>[0];
} | null;

/**
 * The breadcrumb path of a product (spec 03, section 6): its deepest category's ancestors and that
 * category, top first. Of several categories at the same depth, the first in Magento's order.
 */
export function toProductBreadcrumbs(
  categories: ReadonlyArray<MagentoProductCategory> | null | undefined,
): CategoryLink[] {
  let deepest: NonNullable<MagentoProductCategory> | null = null;
  for (const category of categories ?? []) {
    if (!category?.name || !category.url_path) continue;
    if (!deepest || (category.level ?? 0) > (deepest.level ?? 0)) deepest = category;
  }
  if (!deepest?.name || !deepest.url_path) return [];
  return [
    ...toBreadcrumbs(deepest.breadcrumbs),
    { uid: deepest.uid, name: deepest.name, path: `/${deepest.url_path}` },
  ];
}

/** Magento's `stock_status`; null when it gives none or one this code does not know. */
export function toStockStatus(status: string | null | undefined): StockStatus | null {
  if (status === "IN_STOCK") return "in-stock";
  if (status === "OUT_OF_STOCK") return "out-of-stock";
  return null;
}

const PRODUCT_TYPES: Readonly<Record<string, ProductType>> = {
  SimpleProduct: "simple",
  ConfigurableProduct: "configurable",
  VirtualProduct: "virtual",
  DownloadableProduct: "downloadable",
  BundleProduct: "bundle",
  GroupedProduct: "grouped",
};

// Inputs whose stored value means nothing to a shopper as it is: a price would need formatting
// (and the price shown is Magento's, from the price document), images belong to the gallery.
const HIDDEN_INPUTS = new Set(["PRICE", "WEIGHT", "MEDIA_IMAGE", "GALLERY"]);

export function toProductType(typename: string): ProductType {
  return PRODUCT_TYPES[typename] ?? "other";
}

// Magento's placeholder for a product without an image: the theme's default, or the one
// configured in the admin (served from the media folder, through the image cache or not).
const PLACEHOLDER =
  /\/(?:Magento_Catalog\/images\/product|catalog\/product(?:\/cache\/[0-9a-f]{32})?)\/placeholder\//;

/** Whether an image URL is Magento's placeholder rather than an image of the product. */
export function isPlaceholder(url: string): boolean {
  return PLACEHOLDER.test(url);
}

/** An image with its alt text: Magento's label, else the product name. */
export function toImage(image: MagentoImage, name: string): CatalogImage | null {
  return image?.url ? { url: image.url, label: image.label || name } : null;
}

/**
 * The gallery: Magento's enabled gallery images by position, each URL once, videos left out until
 * the gallery can play them. The base image leads when it is one of them; a base image hidden from
 * the product page, or Magento's placeholder beside real images, is not shown. Without enabled
 * images, the base image (or its placeholder) alone.
 */
export function toGallery(
  base: MagentoImage,
  gallery: ReadonlyArray<MagentoGalleryEntry> | null | undefined,
  name: string,
): CatalogImage[] {
  const images: CatalogImage[] = [];
  const seen = new Set<string>();
  const entries = (gallery ?? [])
    .filter((entry) => entry?.__typename === "ProductImage" && !entry.disabled)
    .sort((a, b) => (a?.position ?? 0) - (b?.position ?? 0));
  for (const entry of entries) {
    const image = toImage(entry, name);
    if (!image || seen.has(image.url)) continue;
    seen.add(image.url);
    images.push(image);
  }
  const baseImage = toImage(base, name);
  if (images.length === 0) return baseImage ? [baseImage] : [];
  const lead = baseImage ? images.findIndex((image) => image.url === baseImage.url) : -1;
  if (lead > 0) images.unshift(...images.splice(lead, 1));
  return images;
}

/** The spec table's values as the product stores them, text sanitised as HTML. */
export function toAttributeInputs(
  items: ReadonlyArray<MagentoAttributeValue> | null | undefined,
  html: MagentoHtmlOptions,
): ProductAttributeInput[] {
  return (items ?? []).flatMap((item): ProductAttributeInput[] => {
    if (!item) return [];
    if ("selected_options" in item) {
      const labels = item.selected_options.flatMap((option) =>
        option?.label?.trim() ? [option.label.trim()] : [],
      );
      return labels.length > 0 ? [{ code: item.code, value: { kind: "options", labels } }] : [];
    }
    const raw = item.value.trim();
    if (!raw) return [];
    const safe = sanitizeMagentoHtml(raw, html);
    return safe ? [{ code: item.code, value: { kind: "text", raw, html: safe } }] : [];
  });
}

/**
 * The attribute a product's brand is stored in (the demo catalogue's `brand`, spec 08 section 7):
 * shown above the product's name (DS-8). A shop without it shows no brand line.
 */
export const BRAND_ATTRIBUTE = "brand";

/** The product's brands, as Magento stores them in `BRAND_ATTRIBUTE`: several in a multiselect. */
export function productBrands(attributes: readonly ProductAttributeInput[]): readonly string[] {
  const attribute = attributes.find((item) => item.code === BRAND_ATTRIBUTE);
  if (!attribute) return [];
  if (attribute.value.kind === "options") return attribute.value.labels.filter(Boolean);
  // A text attribute may hold HTML (a textarea): its text only, the tags dropped.
  const text = attribute.value.raw
    .replace(/<[^>]*>/g, " ")
    .replace(/\s+/g, " ")
    .trim();
  return text ? [text] : [];
}

/** The brand line above the product's name; null when it has none. */
export function productBrand(attributes: readonly ProductAttributeInput[]): string | null {
  return productBrands(attributes).join(", ") || null;
}

/**
 * The spec table: each value labelled from the metadata, in Magento's order. A code the metadata
 * does not list is not visible on the storefront and is left out.
 */
export function labelAttributes(
  inputs: readonly ProductAttributeInput[],
  metadata: readonly AttributeMetadata[],
): ProductAttribute[] {
  const byCode = new Map(metadata.map((attribute) => [attribute.code, attribute]));
  return inputs.flatMap((input) => {
    const meta = byCode.get(input.code);
    if (!meta || HIDDEN_INPUTS.has(meta.input ?? "")) return [];
    const value = toAttributeValue(input.value, meta.input);
    return value ? [{ code: input.code, label: meta.label, value }] : [];
  });
}

// Magento stores a date as `YYYY-MM-DD 00:00:00`; the calendar date is what it means.
const STORED_DATE = /^(\d{4}-\d{2}-\d{2})(?:[ T]|$)/;

function toAttributeValue(
  value: ProductAttributeInput["value"],
  input: string | null,
): ProductAttributeValue | null {
  if (value.kind === "options") return value;
  if (input === "BOOLEAN") return { kind: "boolean", value: value.raw === "1" };
  if (input === "DATE" || input === "DATETIME") {
    const date = STORED_DATE.exec(value.raw)?.[1];
    return date ? { kind: "date", date } : null;
  }
  return { kind: "html", html: value.html };
}

/** A rail's tiles, leaving out any Magento answered without the fields a tile links with. */
export function toTiles(
  items: ReadonlyArray<ProductTileFragment | null> | null | undefined,
): ProductTile[] {
  return (items ?? []).flatMap((item) => {
    const tile = item ? toProductTile(item) : null;
    return tile ? [tile] : [];
  });
}

type MagentoConfigurableOption = {
  readonly attribute_code: string | null;
  readonly label: string | null;
  readonly position: number | null;
  readonly values: ReadonlyArray<{
    readonly uid: string | null;
    readonly label: string | null;
    readonly swatch_data: {
      readonly __typename: string;
      readonly value: string | null;
      readonly thumbnail?: string | null;
    } | null;
  } | null> | null;
} | null;

type MagentoVariant = {
  readonly attributes: ReadonlyArray<{
    readonly code: string | null;
    readonly uid: string;
    readonly value_index: number | null;
  } | null> | null;
  readonly product: {
    readonly uid: string;
    readonly sku: string | null;
    readonly image: MagentoImage;
  } | null;
} | null;

/**
 * A configurable product's options and variant matrix (spec 03, section 4). Options follow
 * Magento's position; a value's ID is the `value_index` its variants carry (the option values
 * list only a `uid`), so a value no variant has is left out, as is a variant missing one of the
 * options. Variants keep Magento's order and its sold-out children (D-039).
 */
export function toConfigurableOptions(
  options: ReadonlyArray<MagentoConfigurableOption> | null | undefined,
  variants: ReadonlyArray<MagentoVariant> | null | undefined,
  name: string,
): ConfigurableOptions {
  const idByUid = new Map<string, string>();
  for (const variant of variants ?? []) {
    for (const attribute of variant?.attributes ?? []) {
      if (attribute?.value_index != null) idByUid.set(attribute.uid, String(attribute.value_index));
    }
  }
  const sorted = (options ?? [])
    .flatMap((option) => (option?.attribute_code ? [option] : []))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0));
  const configurable: ConfigurableOption[] = sorted.flatMap((option) => {
    const values = (option.values ?? []).flatMap((value) => {
      const id = value?.uid ? idByUid.get(value.uid) : undefined;
      return id && value?.uid && value.label
        ? [{ id, uid: value.uid, label: value.label, swatch: toSwatch(value.swatch_data) }]
        : [];
    });
    const code = option.attribute_code ?? "";
    return values.length > 0 ? [{ code, label: option.label || code, values }] : [];
  });
  const codes = configurable.map((option) => option.code);
  const matrix = (variants ?? []).flatMap((variant): ProductVariant[] => {
    const product = variant?.product;
    if (!product?.sku) return [];
    const chosen: Record<string, string> = {};
    for (const attribute of variant?.attributes ?? []) {
      if (attribute?.code && attribute.value_index != null) {
        chosen[attribute.code] = String(attribute.value_index);
      }
    }
    if (!codes.every((code) => code in chosen)) return [];
    const picked = Object.fromEntries(codes.map((code) => [code, chosen[code] ?? ""]));
    // A child without an image of its own answers with the placeholder: the parent's stays.
    const image = toImage(product.image, name);
    return [
      {
        uid: product.uid,
        sku: product.sku,
        options: picked,
        image: image && !isPlaceholder(image.url) ? image : null,
      },
    ];
  });
  return { kind: "configurable", options: configurable, variants: matrix };
}

function toSwatch(
  swatch: {
    readonly __typename: string;
    readonly value: string | null;
    readonly thumbnail?: string | null;
  } | null,
): OptionSwatch {
  const value = swatch?.value?.trim() ?? "";
  if (swatch?.__typename === "ColorSwatchData" && HEX_COLOUR.test(value)) {
    return { kind: "color", color: value };
  }
  if (swatch?.__typename === "ImageSwatchData" && swatch.thumbnail) {
    return { kind: "image", url: swatch.thumbnail };
  }
  return null;
}

type MagentoTierPrice = {
  readonly quantity: number | null;
  readonly final_price: { readonly value: number | null } | null;
  readonly discount: { readonly percent_off: number | null } | null;
} | null;

/** Magento's tier prices, lowest quantity first. */
export function toTierPrices(
  tiers: ReadonlyArray<MagentoTierPrice> | null | undefined,
): TierPrice[] {
  return (tiers ?? [])
    .flatMap((tier) => {
      const price = tier?.final_price?.value;
      return tier?.quantity != null && price != null
        ? [{ quantity: tier.quantity, price, percentOff: tier.discount?.percent_off ?? null }]
        : [];
    })
    .sort((a, b) => a.quantity - b.quantity);
}

type MagentoVariantPrice = {
  readonly product: {
    readonly sku: string | null;
    readonly price_range: {
      readonly minimum_price: {
        readonly regular_price: { readonly value: number | null };
        readonly final_price: { readonly value: number | null };
      };
    };
    readonly price_tiers: ReadonlyArray<MagentoTierPrice> | null;
  } | null;
} | null;

/** A configurable product's price map: each variant's own price as Magento answers it. */
export function toVariantPrices(
  variants: ReadonlyArray<MagentoVariantPrice> | null | undefined,
): VariantPrice[] {
  return (variants ?? []).flatMap((variant) => {
    const product = variant?.product;
    const final = product?.price_range.minimum_price.final_price.value;
    const regular = product?.price_range.minimum_price.regular_price.value;
    if (!product?.sku || final == null) return [];
    return [
      {
        sku: product.sku,
        final,
        regular: regular ?? final,
        tiers: toTierPrices(product.price_tiers),
      },
    ];
  });
}

/** Anything but IN_STOCK, a missing status included, counts as sold out: the button stays off. */
export function toStockState(item: {
  readonly stock_status?: ProductStockStatus | null;
  readonly only_x_left_in_stock?: number | null;
}): StockState {
  const inStock = item.stock_status === "IN_STOCK";
  const left = item.only_x_left_in_stock;
  return { inStock, onlyLeft: inStock && left != null && left > 0 ? left : null };
}

const BUNDLE_INPUTS: ReadonlySet<string> = new Set(["select", "radio", "checkbox", "multi"]);

type MagentoBundleItem = {
  readonly uid: string | null;
  readonly title: string | null;
  readonly required: boolean | null;
  readonly type: string | null;
  readonly position: number | null;
  readonly options: ReadonlyArray<{
    readonly uid: string;
    readonly label: string | null;
    readonly quantity: number | null;
    readonly can_change_quantity: boolean | null;
    readonly is_default: boolean | null;
    readonly position: number | null;
    readonly product: { readonly sku: string | null } | null;
  } | null> | null;
} | null;

/**
 * A bundle's items (spec 03, section 4.1) in Magento's position order, each with its selections in
 * theirs. An item without a selection, or with an input type this code does not know, is left out
 * when it is optional; when it is required, no item is returned, so the page shows "not available
 * online" rather than a form Magento would refuse.
 */
export function toBundleOptions(
  items: ReadonlyArray<MagentoBundleItem> | null | undefined,
): BundleOptions {
  const byPosition = <T extends { readonly position: number | null }>(a: T, b: T) =>
    (a.position ?? 0) - (b.position ?? 0);
  const result: BundleItem[] = [];
  for (const item of [...(items ?? [])]
    .flatMap((entry) => (entry ? [entry] : []))
    .sort(byPosition)) {
    const selections = (item.options ?? [])
      .flatMap((option) => (option ? [option] : []))
      .sort(byPosition)
      .flatMap((option): BundleSelection[] => {
        const sku = option.product?.sku;
        const label = option.label?.trim() || sku;
        if (!sku || !label) return [];
        return [
          {
            uid: option.uid,
            label,
            sku,
            quantity: option.quantity != null && option.quantity > 0 ? option.quantity : 1,
            canChangeQuantity: option.can_change_quantity === true,
            isDefault: option.is_default === true,
          },
        ];
      });
    const input = item.type ?? "";
    if (!item.uid || selections.length === 0 || !BUNDLE_INPUTS.has(input)) {
      if (item.required) return { kind: "bundle", items: [] };
      continue;
    }
    result.push({
      uid: item.uid,
      title: item.title?.trim() || "",
      required: item.required === true,
      input: input as BundleInput,
      selections,
    });
  }
  return { kind: "bundle", items: result };
}

type MagentoGroupedItem = {
  readonly position: number | null;
  readonly qty: number | null;
  readonly product: {
    readonly uid: string;
    readonly sku: string | null;
    readonly name: string | null;
    readonly thumbnail: MagentoImage;
  } | null;
} | null;

/** A grouped product's children in Magento's position order, each with its default quantity. */
export function toGroupedOptions(
  items: ReadonlyArray<MagentoGroupedItem> | null | undefined,
): GroupedOptions {
  const children = (items ?? [])
    .flatMap((item) => (item ? [item] : []))
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0))
    .flatMap((item): GroupedChild[] => {
      const product = item.product;
      if (!product?.sku || !product.name) return [];
      const image = toImage(product.thumbnail, product.name);
      return [
        {
          uid: product.uid,
          sku: product.sku,
          name: product.name,
          quantity: item.qty != null && item.qty > 0 ? item.qty : 0,
          image: image && !isPlaceholder(image.url) ? image : null,
        },
      ];
    });
  return { kind: "grouped", children };
}

type MagentoDownloadableLink = {
  readonly uid: string;
  readonly title: string | null;
  readonly sort_order: number | null;
} | null;

type MagentoDownloadableSample = {
  readonly title: string | null;
  readonly sort_order: number | null;
  readonly sample_url?: string | null;
} | null;

/**
 * A downloadable product's links (spec 03, section 4.1) and samples in Magento's sort order:
 * checkboxes when the links are bought separately, otherwise the list of what the product grants.
 * A sample's URL, on the storefront's host, becomes its storefront path (D-145).
 */
export function toDownloadableOptions(
  title: string | null | undefined,
  separately: number | boolean | null | undefined,
  links: ReadonlyArray<MagentoDownloadableLink> | null | undefined,
  samples: ReadonlyArray<MagentoDownloadableSample> | null | undefined,
): DownloadableOptions {
  const bySortOrder = <T extends { readonly sort_order: number | null }>(a: T, b: T) =>
    (a.sort_order ?? 0) - (b.sort_order ?? 0);
  return {
    kind: "downloadable",
    title: title?.trim() ?? "",
    separately: separately === true || separately === 1,
    links: (links ?? [])
      .flatMap((link) => (link?.title?.trim() ? [link] : []))
      .sort(bySortOrder)
      .map((link) => ({ uid: link.uid, title: link.title?.trim() ?? "" })),
    samples: (samples ?? [])
      .flatMap((sample) => (sample?.title?.trim() ? [sample] : []))
      .sort(bySortOrder)
      .map((sample) => ({
        title: sample.title?.trim() ?? "",
        path: sampleUrlPath(sample.sample_url),
      })),
  };
}

type MagentoBundlePriceItem = {
  readonly options: ReadonlyArray<{
    readonly uid: string;
    readonly price: number | null;
    readonly price_type: string | null;
  } | null> | null;
} | null;

/**
 * The prices Magento lists for a fixed-price bundle's selections: an amount, or a percentage of
 * the bundle's price. A dynamic bundle's selections cost what their products cost, which Magento
 * does not list here, so it has none.
 */
export function toBundlePrices(
  dynamic: boolean | null | undefined,
  items: ReadonlyArray<MagentoBundlePriceItem> | null | undefined,
): OptionPrice[] {
  if (dynamic !== false) return [];
  return (items ?? []).flatMap((item) =>
    (item?.options ?? []).flatMap((option): OptionPrice[] => {
      if (!option || option.price == null) return [];
      if (option.price_type === "PERCENT") {
        return [{ uid: option.uid, kind: "percent", value: option.price }];
      }
      return option.price_type === "FIXED"
        ? [{ uid: option.uid, kind: "amount", value: option.price }]
        : [];
    }),
  );
}

/** A downloadable product's per-link prices as Magento lists them. */
export function toLinkPrices(
  links:
    | ReadonlyArray<{ readonly uid: string; readonly price: number | null } | null>
    | null
    | undefined,
): OptionPrice[] {
  return (links ?? []).flatMap((link) =>
    link && link.price != null
      ? [{ uid: link.uid, kind: "amount" as const, value: link.price }]
      : [],
  );
}

type MagentoCustomOption = {
  readonly __typename?: string;
  readonly uid: string;
  readonly title: string | null;
  readonly required: boolean | null;
  readonly sort_order: number | null;
  readonly value?: {
    readonly uid: string;
    readonly max_characters?: number | null;
    readonly type?: string | null;
  } | null;
  readonly choices?: ReadonlyArray<{
    readonly uid: string;
    readonly title: string | null;
    readonly sort_order: number | null;
  } | null> | null;
} | null;

const CHOICE_INPUTS: Readonly<Record<string, CustomOptionInput>> = {
  CustomizableDropDownOption: "select",
  CustomizableRadioOption: "radio",
  CustomizableCheckboxOption: "checkbox",
  CustomizableMultipleOption: "multi",
};

/**
 * A product's custom options as the storefront takes them (D-150), in Magento's sort order: a text
 * field, a text area, a date without a time, and the four kinds of choice. Any other (a file, a
 * date with a time, a time) is left out, and `unsupportedOption` says whether one of those is
 * required, which makes the product one the storefront cannot sell. A choice without a value, a
 * typed option without a uid and an option without a title are left out the same way.
 */
export function toCustomOptions(options: ReadonlyArray<MagentoCustomOption> | null | undefined): {
  customOptions: CustomOption[];
  unsupportedOption: boolean;
} {
  const bySortOrder = <T extends { readonly sort_order: number | null }>(a: T, b: T) =>
    (a.sort_order ?? 0) - (b.sort_order ?? 0);
  const customOptions: CustomOption[] = [];
  let unsupportedOption = false;
  for (const option of (options ?? []).flatMap((o) => (o ? [o] : [])).sort(bySortOrder)) {
    const title = option.title?.trim() ?? "";
    const required = option.required === true;
    const input = customInput(option);
    if (!input) {
      unsupportedOption ||= required;
      continue;
    }
    // An option the form could not show or send: if it is required, Magento refuses every add.
    if (!title) {
      unsupportedOption ||= required;
      continue;
    }
    if (input === "field" || input === "area" || input === "date") {
      if (!option.value?.uid) {
        unsupportedOption ||= required;
        continue;
      }
      customOptions.push({
        uid: option.value.uid,
        title,
        required,
        input,
        maxCharacters: input === "date" ? 0 : Math.max(0, option.value.max_characters ?? 0),
        values: [],
      });
      continue;
    }
    const values = (option.choices ?? [])
      .flatMap((value) => (value?.uid && value.title?.trim() ? [value] : []))
      .sort(bySortOrder)
      .map((value) => ({ uid: value.uid, title: value.title?.trim() ?? "" }));
    if (values.length === 0) {
      unsupportedOption ||= required;
      continue;
    }
    customOptions.push({ uid: option.uid, title, required, input, maxCharacters: 0, values });
  }
  return { customOptions, unsupportedOption };
}

function customInput(option: NonNullable<MagentoCustomOption>): CustomOptionInput | null {
  switch (option.__typename) {
    case "CustomizableFieldOption":
      return "field";
    case "CustomizableAreaOption":
      return "area";
    case "CustomizableDateOption":
      // A date and time, or a time, would be misread by Magento 2.4.9's GraphQL (D-150).
      return option.value?.type === "DATE" ? "date" : null;
    default:
      return CHOICE_INPUTS[option.__typename ?? ""] ?? null;
  }
}

type MagentoCustomOptionPrice = {
  readonly uid: string;
  readonly price: number | null;
  readonly price_type: string | null;
} | null;

/**
 * The prices Magento lists for a product's custom options and their values, by uid: an amount, or
 * a percentage of the product's price.
 */
export function toCustomOptionPrices(
  options:
    | ReadonlyArray<{
        readonly value?: MagentoCustomOptionPrice;
        readonly choices?: ReadonlyArray<MagentoCustomOptionPrice> | null;
      } | null>
    | null
    | undefined,
): OptionPrice[] {
  return (options ?? []).flatMap((option) =>
    [option?.value ?? null, ...(option?.choices ?? [])].flatMap((price): OptionPrice[] => {
      if (!price || price.price == null) return [];
      if (price.price_type === "PERCENT") {
        return [{ uid: price.uid, kind: "percent", value: price.price }];
      }
      return price.price_type === "FIXED"
        ? [{ uid: price.uid, kind: "amount", value: price.price }]
        : [];
    }),
  );
}

type MagentoStockProduct = {
  readonly uid: string;
  readonly sku: string | null;
  readonly stock_status?: ProductStockStatus | null;
  readonly only_x_left_in_stock?: number | null;
} | null;

/** Products' stock by SKU, each once, in Magento's order, sold-out ones included. */
export function toChildStock(products: Iterable<MagentoStockProduct | undefined>): VariantStock[] {
  const seen = new Set<string>();
  const stock: VariantStock[] = [];
  for (const product of products) {
    if (!product?.uid || !product.sku || seen.has(product.sku)) continue;
    seen.add(product.sku);
    stock.push({ uid: product.uid, sku: product.sku, ...toStockState(product) });
  }
  return stock;
}

type MagentoChildPrice = {
  readonly product: {
    readonly uid: string;
    readonly sku: string | null;
    readonly price_range: {
      readonly minimum_price: {
        readonly regular_price: { readonly value: number | null };
        readonly final_price: { readonly value: number | null };
      };
    };
    readonly price_tiers: ReadonlyArray<MagentoTierPrice> | null;
  } | null;
} | null;

/** A grouped product's children's own prices as Magento answers them, with their uids. */
export function toChildPrices(
  items: ReadonlyArray<MagentoChildPrice> | null | undefined,
): ChildPrice[] {
  const uids = new Map(
    (items ?? []).flatMap((item) =>
      item?.product?.sku ? [[item.product.sku, item.product.uid] as const] : [],
    ),
  );
  return toVariantPrices(items).flatMap((price) => {
    const uid = uids.get(price.sku);
    return uid ? [{ ...price, uid }] : [];
  });
}
