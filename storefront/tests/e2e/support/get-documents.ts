import {
  AddressFormDocument,
  BrandsDocument,
  CategoriesByUidDocument,
  CategoryBlockProductsDocument,
  CategoryListingDocument,
  CategoryProductsDocument,
  CategoryProductsInColourDocument,
  CmsBlockDocument,
  CmsPageDocument,
  EditorCategoriesByUidDocument,
  EditorCategorySearchDocument,
  EditorProductsBySkuDocument,
  EditorProductSearchDocument,
  NavigationDocument,
  PaymentSettingsDocument,
  ProductAttributeMetadataDocument,
  ProductDocument,
  ProductRailsDocument,
  ProductsBySkuDocument,
  RouteDocument,
  SearchResultsDocument,
  SearchResultsInColourDocument,
  SearchSuggestionsDocument,
  StoreConfigDocument,
} from "@/lib/graphql/graphql";
import type { TypedDocumentString } from "@/lib/graphql/graphql";

/** One of the storefront's own GraphQL documents, with variables it could send. */
export type StorefrontRequest = {
  readonly document: string;
  readonly variables: Record<string, unknown>;
};

export function storefrontRequest<TVariables extends Record<string, unknown>>(
  document: TypedDocumentString<unknown, TVariables>,
  variables: TVariables,
): StorefrontRequest {
  return { document: document.toString(), variables };
}

/**
 * Every operation the storefront sends by GET, by name, on Shubo_E2eFixtures' entities; `uid` is the
 * category `e2e/paging`'s. tests/unit/get-documents.test.ts holds the list against the code, so a new
 * GET document gets its cache check (contract.spec.ts) or fails there.
 */
export function getRequests(uid: string): Record<string, StorefrontRequest> {
  const skus = ["E2E-PAGE-01", "E2E-PAGE-02"];
  return {
    AddressForm: storefrontRequest(AddressFormDocument, {}),
    Brands: storefrontRequest(BrandsDocument, {
      attributes: [{ attribute_code: "brand", entity_type: "catalog_product" }],
    }),
    CategoriesByUid: storefrontRequest(CategoriesByUidDocument, { uids: [uid] }),
    CategoryBlockProducts: storefrontRequest(CategoryBlockProductsDocument, {
      uid,
      sort: { price: "DESC" },
      pageSize: 4,
    }),
    CategoryListing: storefrontRequest(CategoryListingDocument, { uid, pageSize: 24 }),
    CategoryProducts: storefrontRequest(CategoryProductsDocument, {
      filter: { category_uid: { eq: uid } },
      sort: { name: "ASC" },
      pageSize: 24,
      currentPage: 1,
    }),
    CategoryProductsInColour: storefrontRequest(CategoryProductsInColourDocument, {
      filter: { category_uid: { eq: uid }, color: { eq: "4" } },
      sort: { name: "ASC" },
      pageSize: 24,
      currentPage: 1,
    }),
    CmsBlock: storefrontRequest(CmsBlockDocument, { identifier: "e2e-category-block" }),
    CmsPage: storefrontRequest(CmsPageDocument, { identifier: "e2e-cms" }),
    EditorCategoriesByUid: storefrontRequest(EditorCategoriesByUidDocument, {
      uids: [uid],
      pageSize: 1,
    }),
    EditorCategorySearch: storefrontRequest(EditorCategorySearchDocument, {
      search: "E2E",
      pageSize: 20,
      currentPage: 1,
    }),
    EditorProductSearch: storefrontRequest(EditorProductSearchDocument, {
      search: "paging",
      pageSize: 20,
      currentPage: 1,
    }),
    EditorProductsBySku: storefrontRequest(EditorProductsBySkuDocument, { skus, pageSize: 2 }),
    Navigation: storefrontRequest(NavigationDocument, {}),
    PaymentSettings: storefrontRequest(PaymentSettingsDocument, {}),
    Product: storefrontRequest(ProductDocument, { urlKey: "e2e-simple" }),
    ProductAttributeMetadata: storefrontRequest(ProductAttributeMetadataDocument, {}),
    ProductRails: storefrontRequest(ProductRailsDocument, { sku: "E2E-SIMPLE" }),
    ProductsBySku: storefrontRequest(ProductsBySkuDocument, { skus, pageSize: 48 }),
    Route: storefrontRequest(RouteDocument, { url: "e2e-simple" }),
    SearchResults: storefrontRequest(SearchResultsDocument, {
      search: "paging",
      pageSize: 24,
      currentPage: 1,
    }),
    SearchResultsInColour: storefrontRequest(SearchResultsInColourDocument, {
      search: "paging",
      filter: { color: { eq: "4" } },
      pageSize: 24,
      currentPage: 1,
    }),
    SearchSuggestions: storefrontRequest(SearchSuggestionsDocument, {
      search: "paging",
      skus: ["paging", "PAGING"],
      productCount: 6,
      categoryCount: 4,
    }),
    StoreConfig: storefrontRequest(StoreConfigDocument, {}),
  };
}
