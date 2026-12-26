import "server-only";

import { DEFAULT_LISTING_PARAMS, LISTING_PAGE_SIZE, toProductListing } from "@/lib/catalog/listing";
import { inChosenColour } from "@/lib/catalog/chosen-colour";
import { toMagentoFilter, toMagentoSort } from "@/lib/catalog/listing-url";
import { readListingPage } from "@/lib/catalog/page-range";
import { isPlaceholder } from "@/lib/catalog/product";
import type { ChosenSwatch, ListingParams } from "@/lib/catalog/types";
import { graphql } from "@/lib/graphql/gql";
import type {
  ProductAttributeFilterInput,
  ProductAttributeSortInput,
  SearchSuggestionsQuery,
} from "@/lib/graphql/graphql";
import { magento } from "@/lib/magento/magento";
import { skuCandidates } from "@/lib/search/request";
import type {
  SearchResults,
  SuggestedCategory,
  SuggestedProduct,
  Suggestions,
} from "@/lib/search/types";
import type { StoreContext } from "@/lib/store/request";

// Search through Magento's built-in search (D-015), behind lib/search/ so a dedicated engine can
// replace it (spec 03, section 5). Results are not cached in Next.js (D-018): both documents go
// by GET, so Varnish caches them at Magento, and the suggest endpoint is cached at the CDN.

const SUGGESTED_PRODUCTS = 6;
const SUGGESTED_CATEGORIES = 4;

const SEARCH_RESULTS_DOCUMENT = graphql(`
  query SearchResults(
    $search: String!
    $filter: ProductAttributeFilterInput
    $sort: ProductAttributeSortInput
    $pageSize: Int!
    $currentPage: Int!
  ) {
    products(
      search: $search
      filter: $filter
      sort: $sort
      pageSize: $pageSize
      currentPage: $currentPage
    ) {
      ...ProductListing
    }
  }
`);

// With each configurable product's variants, for a search filtered by one colour (#786, D-255).
const SEARCH_RESULTS_IN_COLOUR_DOCUMENT = graphql(`
  query SearchResultsInColour(
    $search: String!
    $filter: ProductAttributeFilterInput
    $sort: ProductAttributeSortInput
    $pageSize: Int!
    $currentPage: Int!
  ) {
    products(
      search: $search
      filter: $filter
      sort: $sort
      pageSize: $pageSize
      currentPage: $currentPage
    ) {
      ...ProductListing
      items {
        ... on ConfigurableProduct {
          variants {
            attributes {
              code
              value_index
            }
            product {
              small_image {
                url
              }
            }
          }
        }
      }
    }
  }
`);

const SEARCH_SUGGESTIONS_DOCUMENT = graphql(`
  query SearchSuggestions(
    $search: String!
    $skus: [String!]!
    $productCount: Int!
    $categoryCount: Int!
  ) {
    products(search: $search, pageSize: $productCount) {
      items {
        uid
        sku
        name
        url_key
        small_image {
          url
          label
        }
      }
    }
    skuMatch: products(filter: { sku: { in: $skus } }, pageSize: 1) {
      items {
        uid
        sku
        name
        url_key
        small_image {
          url
          label
        }
      }
    }
    categories(filters: { name: { match: $search } }, pageSize: $categoryCount) {
      items {
        uid
        name
        url_path
        breadcrumbs {
          category_name
        }
      }
    }
  }
`);

type SuggestedItem = NonNullable<
  NonNullable<NonNullable<SearchSuggestionsQuery["products"]>["items"]>[number]
>;

function toSuggestedProduct(item: SuggestedItem | null | undefined): SuggestedProduct | null {
  if (!item?.sku || !item.name || !item.url_key) return null;
  // Magento answers its placeholder for a product without an image: the empty box instead.
  const imageUrl = item.small_image?.url;
  const image = imageUrl && !isPlaceholder(imageUrl) ? imageUrl : null;
  return {
    uid: item.uid,
    sku: item.sku,
    name: item.name,
    path: `/${item.url_key}`,
    image: image ? { url: image, label: item.small_image?.label || item.name } : null,
  };
}

/**
 * The products matching a normalised, searchable query, on the page, with the filters and the sort
 * of `params` (spec 03, section 5). Without a sort Magento orders by relevance; filters and sort are
 * left out of the variables when there are none, so the plain search is one Varnish entry. A page
 * beyond the last keeps the search's count, facets and sorts without products (`readListingPage`).
 * With `chosen`, its products are shown in it.
 */
export async function fetchSearchResults(
  store: StoreContext,
  query: string,
  params: ListingParams = DEFAULT_LISTING_PARAMS,
  chosen: readonly ChosenSwatch[] = [],
): Promise<SearchResults> {
  const filtered = Object.keys(params.filters).length > 0;
  const listing = await readListingPage(params.page, async (currentPage) => {
    const variables = {
      search: query,
      ...(filtered ? { filter: toMagentoFilter(params) as ProductAttributeFilterInput } : {}),
      ...(params.sort
        ? { sort: toMagentoSort(params.sort, params.sort) as ProductAttributeSortInput }
        : {}),
      pageSize: LISTING_PAGE_SIZE,
      currentPage,
    };
    if (chosen.length > 0) {
      const { data } = await magento(SEARCH_RESULTS_IN_COLOUR_DOCUMENT, variables, {
        store,
        method: "GET",
      });
      const found = toProductListing(data.products, LISTING_PAGE_SIZE);
      return inChosenColour(found, data.products?.items, chosen);
    }
    const { data } = await magento(SEARCH_RESULTS_DOCUMENT, variables, { store, method: "GET" });
    return toProductListing(data.products, LISTING_PAGE_SIZE);
  });
  return { query, listing };
}

/**
 * Suggestions for a normalised, searchable query: products with their small image, a few
 * categories with their parent's name, and the product whose SKU is the query.
 */
export async function fetchSuggestions(store: StoreContext, query: string): Promise<Suggestions> {
  const { data } = await magento(
    SEARCH_SUGGESTIONS_DOCUMENT,
    {
      search: query,
      skus: skuCandidates(query),
      productCount: SUGGESTED_PRODUCTS,
      categoryCount: SUGGESTED_CATEGORIES,
    },
    { store, method: "GET" },
  );
  const skuMatch = toSuggestedProduct(data.skuMatch?.items?.[0]);
  const products = (data.products?.items ?? []).flatMap((item) => {
    const product = toSuggestedProduct(item);
    return product && product.uid !== skuMatch?.uid ? [product] : [];
  });
  const categories = (data.categories?.items ?? []).flatMap((item): SuggestedCategory[] =>
    item?.name && item.url_path
      ? [
          {
            uid: item.uid,
            name: item.name,
            path: `/${item.url_path}`,
            parent: item.breadcrumbs?.at(-1)?.category_name || null,
          },
        ]
      : [],
  );
  return { query, skuMatch, products, categories };
}
