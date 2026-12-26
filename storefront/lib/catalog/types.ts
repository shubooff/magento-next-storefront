// Catalogue domain types. Pages and components use these, never GraphQL result types.

import type { CmsBlock } from "@/lib/cms/types";
import type { SafeHtml } from "@/lib/html/sanitize";

/** A category link: its public path is Magento's `url_path`. */
export type CategoryLink = {
  readonly uid: string;
  readonly name: string;
  readonly path: string;
};

/**
 * A category as a tile shows it (spec 04, CategoryTiles): its link, its entity ID for its cache tag
 * and Magento's category image, null when it has none.
 */
export type CategoryTile = CategoryLink & {
  readonly id: number;
  readonly image: CatalogImage | null;
};

/** A category in the menu (`include_in_menu`), with its menu children in Magento's order. */
export type NavCategory = CategoryLink & {
  readonly children: readonly NavCategory[];
};

/** Magento's guest price of a listing tile, in the store's display currency (never computed here). */
export type TilePrice = {
  /** The lowest final price: the product's, or its cheapest variant's. */
  readonly minimum: number;
  /** The highest final price; above `minimum` when variants or options differ in price. */
  readonly maximum: number;
  /** The regular price behind `minimum`; above it when that price is reduced. */
  readonly regular: number;
  /** Magento's saving of `minimum` against `regular`, in percent; null when it gives none. */
  readonly percentOff: number | null;
};

/** One attribute a product card shows ("Linen"), as Magento's `listing_attributes` answers it. */
export type TileAttribute = {
  readonly code: string;
  readonly label: string;
  /** As the store shows it: an option's label, a multi-select's labels joined, or the text. */
  readonly value: string;
};

/** A facet option's swatch, a dot beside its name: a hex colour or an image thumbnail. */
export type FacetSwatch =
  | { readonly color: string; readonly image: null }
  | { readonly color: null; readonly image: string };

/** One value of a configurable product's colour option, as a tile shows it: a dot. */
export type TileSwatch = {
  /** Magento's value uid; labels need not be unique within an option. */
  readonly uid: string;
  readonly label: string;
  /** A `#rgb` or `#rrggbb` colour from Magento's colour swatch; null for an image swatch. */
  readonly color: string | null;
  /** The thumbnail of Magento's image swatch (a pattern such as tartan); null for a colour. */
  readonly image: string | null;
};

/**
 * A listing tile (spec 03, section 3.1): one image, the price range, the card's attributes and the
 * colour swatches; no media gallery and no stock, because listings are cached and stock is read at
 * request time.
 */
export type ProductTile = {
  readonly uid: string;
  readonly sku: string;
  readonly name: string;
  readonly urlKey: string;
  /** Magento's small image; its placeholder when the product has none. */
  readonly image: CatalogImage | null;
  readonly price: TilePrice | null;
  /**
   * The attributes the store lists for product cards (Magento's `listing_attributes`, D-091), in its
   * order, with Magento's labels and values; empty when it lists none or the product has none.
   */
  readonly attributes: readonly TileAttribute[];
  /**
   * The configurable option with colour or image swatches, shown as dots; null for other types and
   * for a configurable product without one.
   */
  readonly swatches: { readonly label: string; readonly values: readonly TileSwatch[] } | null;
  /** The colour the listing is filtered by, which `image` shows and the card's link opens (#786). */
  readonly chosen?: ChosenSwatch;
};

/** An attribute's code and one of its option IDs, as a listing's and a product's URL write them. */
export type ChosenSwatch = { readonly code: string; readonly value: string };

/** One option of a facet: `value` is what a filter parameter carries (spec 03, section 3.2). */
export type FacetOption = {
  readonly label: string;
  readonly value: string;
  readonly count: number;
  /** Magento's colour or image swatch of the option; null for others (D-091). */
  readonly swatch?: FacetSwatch | null;
};

/** A filterable attribute of a listing: one of Magento's aggregations, in Magento's order. */
export type Facet = {
  readonly code: string;
  readonly label: string;
  readonly options: readonly FacetOption[];
};

/** A sort Magento offers for a listing (spec 03, section 3.4). */
export type SortOption = {
  readonly label: string;
  readonly value: string;
};

/**
 * One page of a product listing, as categories, filtered views and search share it: the facets
 * and sorts Magento answers with, the counts, and the tiles.
 */
export type ProductListing = {
  readonly totalCount: number;
  /** 1-based. */
  readonly currentPage: number;
  readonly pageSize: number;
  readonly totalPages: number;
  readonly facets: readonly Facet[];
  readonly sorts: readonly SortOption[];
  /** The sort Magento applies without a `sort` parameter; null if it names none. */
  readonly defaultSort: string | null;
  readonly products: readonly ProductTile[];
};

/** A listing's sort: a field Magento offers (`SortOption.value`) and a direction. */
export type ListingSort = {
  readonly field: string;
  readonly direction: "ASC" | "DESC";
};

/**
 * The listing state a URL describes (spec 03, section 3.2): the page, the sort and the active
 * filters by attribute code, with Magento's option values (`price` holds one `from-to` value).
 * `parseListingParams` and `buildListingUrl` (P2-3) read and write it.
 */
export type ListingParams = {
  /** 1-based. */
  readonly page: number;
  /** null: the listing's default sort. */
  readonly sort: ListingSort | null;
  readonly filters: Readonly<Record<string, readonly string[]>>;
};

/**
 * What the listing store holds (spec 02, section 4): the state of the listing a page rendered,
 * for the parts of the shared category layout that cannot see the URL (filter panel, chips, sort,
 * count).
 */
export type ListingState = {
  readonly params: ListingParams;
  readonly facets: readonly Facet[];
  readonly totalCount: number;
};

/** A category's header and page 1 of its default listing: no filters, Magento's default sort. */
export type CategoryListing = {
  readonly uid: string;
  readonly name: string;
  /** Its public path, Magento's `url_path`. */
  readonly path: string;
  /** Sanitised in the operation (spec 04, section 9); empty when the category has none. */
  readonly description: SafeHtml;
  /** Magento's meta title; null when unset, and the name is the title. */
  readonly metaTitle: string | null;
  /** Its meta description, else a summary of its description; empty when it has neither. */
  readonly summary: string;
  /** Its ancestors below the store root, top first. */
  readonly breadcrumbs: readonly CategoryLink[];
  /**
   * The ID of the category's CMS block (Magento's "CMS block" setting, `landing_page`; spec 04,
   * section 2), as text for `getCmsBlock`, which reads it by ID; null when it has none or shows
   * products only. Not core's `cms_block`, which carries no cache identity and answers a disabled or
   * missing block with an error (spec 04, section 3.2).
   */
  readonly cmsBlock: string | null;
  /**
   * True when an image of its HTML could not be measured (D-117): `settle()` then keeps the entry
   * briefly, so the sizes are read again a minute later. Absent otherwise.
   */
  readonly incomplete?: true;
  readonly listing: ProductListing;
};

/** An image as Magento serves it: its media URL and its alt text (Magento's image label). */
export type CatalogImage = {
  readonly url: string;
  readonly label: string;
};

/** A product type, from Magento's `__typename`. `other` is a type this code does not know. */
export type ProductType =
  | "simple"
  | "configurable"
  | "virtual"
  | "downloadable"
  | "bundle"
  | "grouped"
  | "other";

/** Whether Magento sells a product now (`stock_status`); its salable quantity is not read here. */
export type StockStatus = "in-stock" | "out-of-stock";

/**
 * A spec-table attribute's value as the product stores it, before the metadata is applied: the
 * labels of the options chosen, or a text value both as Magento stores it and sanitised as HTML
 * (a textarea may hold HTML; spec 04, section 9).
 */
export type ProductAttributeInput = {
  readonly code: string;
  readonly value:
    | { readonly kind: "options"; readonly labels: readonly string[] }
    | { readonly kind: "text"; readonly raw: string; readonly html: SafeHtml };
};

/** A value of a spec-table attribute, ready to show (labels resolved, nothing computed). */
export type ProductAttributeValue =
  | { readonly kind: "options"; readonly labels: readonly string[] }
  | { readonly kind: "html"; readonly html: SafeHtml }
  | { readonly kind: "boolean"; readonly value: boolean }
  /** A calendar date, `YYYY-MM-DD`, formatted in the store's locale when shown. */
  | { readonly kind: "date"; readonly date: string };

/** One brand: an option of the product attribute `BRAND_ATTRIBUTE`, its label and Magento's value. */
export type Brand = {
  readonly label: string;
  readonly value: string;
};

/** What the spec table needs to know about an attribute: the store's label and Magento's input type. */
export type AttributeMetadata = {
  readonly code: string;
  readonly label: string;
  /** Magento's `frontend_input` (`SELECT`, `BOOLEAN`, `TEXT`, …); null when Magento gives none. */
  readonly input: string | null;
};

/** One row of the spec table: an attribute Magento marks "Visible on Catalog Pages on Storefront". */
export type ProductAttribute = {
  readonly code: string;
  /** The store's label from the attribute metadata; the code when Magento has none. */
  readonly label: string;
  readonly value: ProductAttributeValue;
};

/** How a configurable option's value is shown besides its label (Magento's swatch). */
export type OptionSwatch =
  | { readonly kind: "color"; readonly color: string }
  | { readonly kind: "image"; readonly url: string }
  | null;

/** One value of a configurable option. */
export type ConfigurableOptionValue = {
  /** Magento's option ID (`value_index`): what the URL parameter carries (spec 03, section 4). */
  readonly id: string;
  /** Magento's value UID: what the cart's `selected_options` carry (spec 05, section 4.4). */
  readonly uid: string;
  readonly label: string;
  readonly swatch: OptionSwatch;
};

/** One axis of a configurable product (colour, size), its values in Magento's order. */
export type ConfigurableOption = {
  /** The attribute code: the URL parameter's name. */
  readonly code: string;
  readonly label: string;
  readonly values: readonly ConfigurableOptionValue[];
};

/** One child product of a configurable product: its option IDs by attribute code, and its image. */
export type ProductVariant = {
  readonly uid: string;
  readonly sku: string;
  readonly options: Readonly<Record<string, string>>;
  /** The variant's base image; null when it has none. */
  readonly image: CatalogImage | null;
};

/**
 * A configurable product's options and variant matrix. The matrix holds every child Magento
 * returns, sold-out ones included (D-039), and no prices or stock.
 */
export type ConfigurableOptions = {
  readonly kind: "configurable";
  /** In Magento's position order. */
  readonly options: readonly ConfigurableOption[];
  /** In Magento's order. */
  readonly variants: readonly ProductVariant[];
};

/** How a bundle item is chosen, as Magento defines it (`BundleItem.type`). */
export type BundleInput = "select" | "radio" | "checkbox" | "multi";

/** One product a bundle item offers (Magento's bundle selection). */
export type BundleSelection = {
  /** Magento's `BundleItemOption.uid`: what the cart's `selected_options` carry (spec 05, 4.4). */
  readonly uid: string;
  readonly label: string;
  /** The selection's product: its stock is read by SKU from the stock entry. */
  readonly sku: string;
  /** Magento's default quantity of the selection. */
  readonly quantity: number;
  /** Whether the shopper may set the quantity (Magento's "User Defined"). */
  readonly canChangeQuantity: boolean;
  /** Chosen when the page opens (Magento's "Default"). */
  readonly isDefault: boolean;
};

/** One item of a bundle: a choice among its selections, in Magento's position order. */
export type BundleItem = {
  readonly uid: string;
  readonly title: string;
  readonly required: boolean;
  readonly input: BundleInput;
  readonly selections: readonly BundleSelection[];
};

export type BundleOptions = {
  readonly kind: "bundle";
  /** In Magento's position order; an item without a selection is left out. */
  readonly items: readonly BundleItem[];
};

/** One child of a grouped product, in Magento's position order. */
export type GroupedChild = {
  readonly uid: string;
  readonly sku: string;
  readonly name: string;
  /** Magento's default quantity for the child; 0 when the field starts empty. */
  readonly quantity: number;
  /** Its thumbnail; null when it has none of its own (Magento's placeholder). */
  readonly image: CatalogImage | null;
};

export type GroupedOptions = {
  readonly kind: "grouped";
  readonly children: readonly GroupedChild[];
};

/** A downloadable product's link (a file the order grants), in Magento's sort order. */
export type DownloadableLink = {
  /** Magento's `DownloadableProductLinks.uid`: what the cart's `selected_options` carry. */
  readonly uid: string;
  readonly title: string;
};

/** A downloadable product's sample file. */
export type DownloadableSample = {
  readonly title: string;
  /**
   * The storefront path that streams it from Magento (`/downloadable/download/sample/…`, D-145);
   * null when Magento gave no sample URL the storefront serves (the sample is listed unlinked).
   */
  readonly path: string | null;
};

export type DownloadableOptions = {
  readonly kind: "downloadable";
  /** Magento's heading for the links (`links_title`); empty when it has none. */
  readonly title: string;
  /** Whether each link is bought on its own (checkboxes) or all come with the product. */
  readonly separately: boolean;
  readonly links: readonly DownloadableLink[];
  /** Its sample files, in Magento's order. */
  readonly samples: readonly DownloadableSample[];
};

/**
 * How a custom option is filled in (D-150): Magento's `field`, `area` and `date` (a date without a
 * time) are typed; `drop_down` (`select`), `radio`, `checkbox` and `multiple` (`multi`) choose among
 * values. Magento's `file`, `date_time` and `time` are not sold here.
 */
export type CustomOptionInput =
  | "field"
  | "area"
  | "date"
  | "select"
  | "radio"
  | "checkbox"
  | "multi";

/** One value of a custom option the shopper chooses from. */
export type CustomOptionValue = {
  /** Magento's value UID (`custom-option/<option>/<value>`): what `selected_options` carries. */
  readonly uid: string;
  readonly title: string;
};

/** A product's own option (Magento's customizable option), in Magento's sort order (spec 05, 4.4). */
export type CustomOption = {
  /**
   * Magento's UID: for a typed option its value's (`custom-option/<option>`), which
   * `entered_options` carries; for a chosen one the option's, which keys its values.
   */
  readonly uid: string;
  readonly title: string;
  readonly required: boolean;
  readonly input: CustomOptionInput;
  /** A field's or text area's character limit; 0 for none or another input. */
  readonly maxCharacters: number;
  /** The values to choose from; empty for a typed option. */
  readonly values: readonly CustomOptionValue[];
};

/**
 * What a product offers to choose before it goes into the cart, by type (spec 03, sections 4 and
 * 4.1). Content only: prices and stock are read apart, with the price and stock entries.
 */
export type ProductOptions =
  | ConfigurableOptions
  | BundleOptions
  | GroupedOptions
  | DownloadableOptions;

/** Product content, without prices or stock (spec 03, section 4). */
export type Product = {
  readonly uid: string;
  readonly sku: string;
  readonly name: string;
  readonly urlKey: string;
  readonly type: ProductType;
  /** The base image; Magento's placeholder when the product has none. */
  readonly image: CatalogImage | null;
  /**
   * The gallery in Magento's order, starting with the base image, enabled images only (videos are
   * not shown yet). Empty when the product has neither.
   */
  readonly gallery: readonly CatalogImage[];
  /** Sanitised in the operation (spec 04, section 9); empty when the product has none. */
  readonly description: SafeHtml;
  readonly shortDescription: SafeHtml;
  /** Magento's meta title; null when unset, and the name is the title. */
  readonly metaTitle: string | null;
  /** Its meta description, else a summary of its short description or description; may be empty. */
  readonly summary: string;
  /** Magento's `stock_status` for structured data; null when Magento gives none. */
  readonly stockStatus: StockStatus | null;
  /**
   * The path of its deepest category, top first and ending with that category (spec 03, section
   * 6); empty when it is in none.
   */
  readonly breadcrumbs: readonly CategoryLink[];
  /**
   * The spec table's values in Magento's order, attributes without a value left out. Labelled
   * when shown, from the attribute metadata, so a failing metadata read degrades only the table.
   */
  readonly attributes: readonly ProductAttributeInput[];
  /** The options to choose, by type; null for a simple or virtual product. */
  readonly options: ProductOptions | null;
  /**
   * Its own options (Magento's custom options) that the storefront takes, in Magento's order;
   * empty when it has none (D-150). An optional one of a type not sold here is left out.
   */
  readonly customOptions: readonly CustomOption[];
  /**
   * True when a required custom option is of a type not sold here (a file, a time): the product
   * cannot be added, and the page shows "not available online" (D-150).
   */
  readonly unsupportedOption: boolean;
  /**
   * True when an image of its descriptions' HTML could not be measured (D-117): `settle()` then keeps
   * the entry briefly, so the sizes are read again a minute later. Absent otherwise.
   */
  readonly incomplete?: true;
  /**
   * The CMS block its `content_block` attribute selects (spec 04, sections 2 and 3.2), active in the
   * store; null when it has none. Its tags are on the product's entry, so its publish refreshes it; a
   * block without a published tree shows nothing (D-114).
   */
  readonly contentBlock: CmsBlock | null;
};

/** A quantity discount: from `quantity` units on, each costs `price` (Magento's tier price). */
export type TierPrice = {
  readonly quantity: number;
  readonly price: number;
  /** Magento's saving against the regular price, in percent; null when it gives none. */
  readonly percentOff: number | null;
};

/** A variant's guest price: Magento's final and regular price and its tiers, by SKU. */
export type VariantPrice = {
  readonly sku: string;
  readonly final: number;
  readonly regular: number;
  /** Tier prices, lowest quantity first; empty when there are none. */
  readonly tiers: readonly TierPrice[];
};

/** A grouped child's guest price; its uid tags the price entry. */
export type ChildPrice = VariantPrice & { readonly uid: string };

/** The guest price of a product, Magento's values in the store's display currency. */
export type ProductPrices = {
  readonly uid: string;
  readonly minimum: number;
  readonly maximum: number;
  readonly regular: number;
  /** Tier prices, lowest quantity first; empty when there are none. */
  readonly tiers: readonly TierPrice[];
  /** A configurable product's price map, one entry per variant; empty for other types. */
  readonly variants: readonly VariantPrice[];
  /** A grouped product's children's own prices, by SKU; empty for other types. */
  readonly children: readonly ChildPrice[];
  /**
   * Magento's price of each bundle selection of a fixed-price bundle, of each downloadable link
   * and of each custom option or custom option value, by its uid, as Magento lists it (never added
   * to anything); else empty.
   */
  readonly options: readonly OptionPrice[];
};

/**
 * A bundle selection's, downloadable link's or custom option's price as Magento lists it: an
 * amount, or for a fixed-price bundle's selection or a custom option priced in percent, a
 * percentage of the product's price.
 */
export type OptionPrice = {
  readonly uid: string;
  readonly kind: "amount" | "percent";
  readonly value: number;
};

/**
 * Whether a product or variant can be ordered now, as Magento reports it (`stock_status`), and
 * `only_x_left_in_stock`: the quantity left when it is at or below the store's threshold
 * (`cataloginventory/options/stock_threshold_qty`), otherwise null.
 */
export type StockState = {
  readonly inStock: boolean;
  /** Null when Magento gives no figure or the product is sold out. */
  readonly onlyLeft: number | null;
};

export type VariantStock = StockState & { readonly uid: string; readonly sku: string };

/**
 * The stock of a product and, for a configurable product, of each variant (spec 03, section 4):
 * the buy button, "only N left" and swatch availability read only from it.
 */
export type ProductStock = StockState & {
  readonly uid: string;
  /** A configurable product's variants in Magento's order, sold-out ones included; else empty. */
  readonly variants: readonly VariantStock[];
  /**
   * A grouped product's children, or the products a bundle's selections offer (each once), in
   * Magento's order, sold-out ones included; else empty.
   */
  readonly children: readonly VariantStock[];
};

/** A product's related and upsell products as tiles (spec 03, section 4), in Magento's order. */
export type ProductRails = {
  readonly related: readonly ProductTile[];
  readonly upsell: readonly ProductTile[];
};

/** At most this many products in a CMS product block (spec 04, section 4.4): the listing maximum. */
export const BLOCK_PRODUCTS_MAX = 48;

/** The order of a CMS product grid that shows a category (spec 04, section 4.4). */
export type BlockProductSort = "position" | "name" | "price-asc" | "price-desc";
