// Search domain types (spec 03, section 5). Pages, components and the suggest endpoint use these.

import type { CatalogImage, CategoryLink, ProductListing } from "@/lib/catalog/types";

/** A product a suggestion links to: its name, public path and small image (the palette's thumbnail). */
export type SuggestedProduct = {
  readonly uid: string;
  readonly sku: string;
  readonly name: string;
  /** The product's public path, `/<url_key>`. */
  readonly path: string;
  readonly image: CatalogImage | null;
};

/** A category a suggestion links to, with its parent's name (the palette shows it beside). */
export type SuggestedCategory = CategoryLink & {
  readonly parent: string | null;
};

/** What the suggest endpoint answers for one query (`/api/search/suggest?q=`). */
export type Suggestions = {
  /** The query as normalised (`suggestQuery`), which is what was searched. */
  readonly query: string;
  /** The product whose SKU is the query exactly, for the command palette's SKU lookup. */
  readonly skuMatch: SuggestedProduct | null;
  readonly products: readonly SuggestedProduct[];
  readonly categories: readonly SuggestedCategory[];
};

/** One page of search results, in the shape every product listing shares (D-064). */
export type SearchResults = {
  readonly query: string;
  readonly listing: ProductListing;
};
