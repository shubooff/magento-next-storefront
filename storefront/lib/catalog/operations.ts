import "server-only";

import { BLOCK_PRODUCTS_MAX } from "@/lib/catalog/types";
import type {
  AttributeMetadata,
  BlockProductSort,
  Brand,
  CatalogImage,
  CategoryListing,
  CategoryTile,
  ChosenSwatch,
  ListingParams,
  ListingSort,
  NavCategory,
  Product,
  ProductListing,
  ProductOptions,
  ProductPrices,
  ProductRails,
  ProductStock,
  ProductTile,
} from "@/lib/catalog/types";
import {
  CATEGORY_DEFAULT_SORT,
  LISTING_PAGE_SIZE,
  toBreadcrumbs,
  toProductListing,
} from "@/lib/catalog/listing";
import { inChosenColour } from "@/lib/catalog/chosen-colour";
import { toMagentoFilter, toMagentoSort } from "@/lib/catalog/listing-url";
import { toNavCategories } from "@/lib/catalog/navigation";
import { readListingPage } from "@/lib/catalog/page-range";
import {
  BRAND_ATTRIBUTE,
  toAttributeInputs,
  toBundleOptions,
  toBundlePrices,
  toChildPrices,
  toChildStock,
  toConfigurableOptions,
  toCustomOptionPrices,
  toCustomOptions,
  toDownloadableOptions,
  toGallery,
  toGroupedOptions,
  toImage,
  toLinkPrices,
  toProductBreadcrumbs,
  toProductType,
  toStockStatus,
  toTierPrices,
  toStockState,
  toTiles,
  toVariantPrices,
} from "@/lib/catalog/product";
import { entityIdFromUid } from "@/lib/cache/tag-names";
import { publishedContent } from "@/lib/cms/content";
import { env } from "@/lib/config/env";
import { graphql } from "@/lib/graphql/gql";
import { magentoHtmlOptions } from "@/lib/html/options";
import { sanitizeMagentoHtmlWithSizes } from "@/lib/html/sanitize";
import { pageSummary } from "@/lib/html/text";
import type {
  ProductAttributeFilterInput,
  ProductAttributeSortInput,
  ProductQuery,
} from "@/lib/graphql/graphql";
import { magento } from "@/lib/magento/magento";
import { NotFoundError } from "@/lib/magento/not-found";
import type { StoreContext } from "@/lib/store/request";

// Three levels below the store root: the depth of the demo catalogue's tree (spec 08, section 7.2).
const NAVIGATION_DOCUMENT = graphql(`
  query Navigation {
    categories {
      items {
        uid
        children {
          uid
          name
          url_path
          include_in_menu
          position
          children {
            uid
            name
            url_path
            include_in_menu
            position
            children {
              uid
              name
              url_path
              include_in_menu
              position
            }
          }
        }
      }
    }
  }
`);

/**
 * A listing tile's fields (spec 03, section 3.1; spec 01, section 2, rule 4): one image, the price
 * range, the card's attributes and a configurable product's swatches, no media gallery. Shared by
 * every product listing. `listing_attributes` is Shubo_HeadlessGraphQl's (D-091): the attributes the
 * store lists for cards, read for the whole page at once.
 */
export const PRODUCT_TILE_FRAGMENT = graphql(`
  fragment ProductTile on ProductInterface {
    uid
    sku
    name
    url_key
    listing_attributes {
      code
      label
      value
    }
    small_image {
      url
      label
    }
    price_range {
      minimum_price {
        regular_price {
          value
        }
        final_price {
          value
        }
        discount {
          percent_off
        }
      }
      maximum_price {
        final_price {
          value
        }
      }
    }
    ... on ConfigurableProduct {
      configurable_options {
        attribute_code
        label
        position
        values {
          uid
          label
          swatch_data {
            __typename
            value
            ... on ImageSwatchData {
              thumbnail
            }
          }
        }
      }
    }
  }
`);

/**
 * One page of a product listing with its facets and sorts. A category's facets list its direct
 * subcategories (`includeDirectChildrenOnly`), not its ancestors. Shared by categories and search.
 */
export const PRODUCT_LISTING_FRAGMENT = graphql(`
  fragment ProductListing on Products {
    total_count
    page_info {
      current_page
      page_size
      total_pages
    }
    sort_fields {
      default
      options {
        label
        value
      }
    }
    aggregations(filter: { category: { includeDirectChildrenOnly: true } }) {
      attribute_code
      label
      options {
        label
        value
        count
        swatch_data {
          __typename
          value
          ... on ImageSwatchData {
            thumbnail
          }
        }
      }
    }
    items {
      ...ProductTile
    }
  }
`);

const CATEGORY_LISTING_DOCUMENT = graphql(`
  query CategoryListing($uid: String!, $pageSize: Int!) {
    categories(filters: { category_uid: { eq: $uid } }) {
      items {
        uid
        name
        url_path
        description
        meta_title
        meta_description
        display_mode
        landing_page
        breadcrumbs {
          category_uid
          category_name
          category_url_path
        }
      }
    }
    products(
      filter: { category_uid: { eq: $uid } }
      sort: { position: ASC }
      pageSize: $pageSize
      currentPage: 1
    ) {
      ...ProductListing
    }
  }
`);

// The refine view (spec 03, section 3.1): by GET, so Varnish caches each filtered page.
const CATEGORY_PRODUCTS_DOCUMENT = graphql(`
  query CategoryProducts(
    $filter: ProductAttributeFilterInput!
    $sort: ProductAttributeSortInput!
    $pageSize: Int!
    $currentPage: Int!
  ) {
    products(filter: $filter, sort: $sort, pageSize: $pageSize, currentPage: $currentPage) {
      ...ProductListing
    }
  }
`);

// The same page filtered by one colour, with each configurable product's variants, whose pictures its
// cards show (#786, D-255). A document of its own, so every other listing asks for what it needs only.
const CATEGORY_PRODUCTS_IN_COLOUR_DOCUMENT = graphql(`
  query CategoryProductsInColour(
    $filter: ProductAttributeFilterInput!
    $sort: ProductAttributeSortInput!
    $pageSize: Int!
    $currentPage: Int!
  ) {
    products(filter: $filter, sort: $sort, pageSize: $pageSize, currentPage: $currentPage) {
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

// CMS product blocks (spec 04, section 4.4): tiles by SKU, at most BLOCK_PRODUCTS_MAX.
const PRODUCTS_BY_SKU_DOCUMENT = graphql(`
  query ProductsBySku($skus: [String!]!, $pageSize: Int!) {
    products(filter: { sku: { in: $skus } }, pageSize: $pageSize, currentPage: 1) {
      items {
        ...ProductTile
      }
    }
  }
`);

// A CMS product grid that shows a category: its first products in the chosen order.
const CATEGORY_BLOCK_PRODUCTS_DOCUMENT = graphql(`
  query CategoryBlockProducts($uid: String!, $sort: ProductAttributeSortInput!, $pageSize: Int!) {
    products(
      filter: { category_uid: { eq: $uid } }
      sort: $sort
      pageSize: $pageSize
      currentPage: 1
    ) {
      items {
        ...ProductTile
      }
    }
  }
`);

// CMS category tiles: the categories by UID, with Magento's category image.
const CATEGORIES_BY_UID_DOCUMENT = graphql(`
  query CategoriesByUid($uids: [String!]!) {
    categories(filters: { category_uid: { in: $uids } }, pageSize: 50) {
      items {
        uid
        name
        url_path
        image
      }
    }
  }
`);

// Product content (spec 03, section 4): no prices. `stock_status` is for structured data only
// (spec 03, section 6); the buy box reads stock from its own hole. `url_key` is matched loosely by
// Magento's search engine, so the operation keeps only the exact match.
const PRODUCT_DOCUMENT = graphql(`
  query Product($urlKey: String!) {
    products(filter: { url_key: { eq: $urlKey } }) {
      items {
        __typename
        uid
        sku
        name
        url_key
        image {
          url
          label
        }
        media_gallery {
          __typename
          url
          label
          position
          disabled
        }
        description {
          html
        }
        short_description {
          html
        }
        meta_title
        meta_description
        stock_status
        content_block {
          block_id
          identifier
          blocks_json
          blocks_version
        }
        categories {
          uid
          name
          url_path
          level
          breadcrumbs {
            category_uid
            category_name
            category_url_path
          }
        }
        custom_attributesV2(filters: { is_visible_on_front: true }) {
          items {
            code
            ... on AttributeValue {
              value
            }
            ... on AttributeSelectedOptions {
              selected_options {
                label
              }
            }
          }
        }
        ... on ConfigurableProduct {
          configurable_options {
            attribute_code
            label
            position
            values {
              uid
              label
              swatch_data {
                __typename
                value
                ... on ImageSwatchData {
                  thumbnail
                }
              }
            }
          }
          variants {
            attributes {
              code
              uid
              value_index
            }
            product {
              uid
              sku
              image {
                url
                label
              }
            }
          }
        }
        ... on BundleProduct {
          items {
            uid
            title
            required
            type
            position
            options {
              uid
              label
              quantity
              can_change_quantity
              is_default
              position
              product {
                sku
              }
            }
          }
        }
        ... on GroupedProduct {
          items {
            position
            qty
            product {
              uid
              sku
              name
              thumbnail {
                url
                label
              }
            }
          }
        }
        ... on CustomizableProductInterface {
          options {
            __typename
            uid
            title
            required
            sort_order
            ... on CustomizableFieldOption {
              value {
                uid
                max_characters
              }
            }
            ... on CustomizableAreaOption {
              value {
                uid
                max_characters
              }
            }
            ... on CustomizableDateOption {
              value {
                uid
                type
              }
            }
            ... on CustomizableDropDownOption {
              choices: value {
                uid
                title
                sort_order
              }
            }
            ... on CustomizableRadioOption {
              choices: value {
                uid
                title
                sort_order
              }
            }
            ... on CustomizableCheckboxOption {
              choices: value {
                uid
                title
                sort_order
              }
            }
            ... on CustomizableMultipleOption {
              choices: value {
                uid
                title
                sort_order
              }
            }
          }
        }
        ... on DownloadableProduct {
          links_title
          links_purchased_separately
          downloadable_product_links {
            uid
            title
            sort_order
          }
          downloadable_product_samples {
            title
            sort_order
            sample_url
          }
        }
      }
    }
  }
`);

// The labels and input types of the attributes the spec table may show (spec 03, section 4).
const PRODUCT_ATTRIBUTE_METADATA_DOCUMENT = graphql(`
  query ProductAttributeMetadata {
    attributesList(entityType: CATALOG_PRODUCT, filters: { is_visible_on_front: true }) {
      items {
        code
        label
        frontend_input
      }
    }
  }
`);

// The brand attribute's options (spec 04, section 4.4: the BrandStrip), in Magento's order.
const BRANDS_DOCUMENT = graphql(`
  query Brands($attributes: [AttributeInput!]) {
    customAttributeMetadataV2(attributes: $attributes) {
      items {
        code
        options {
          label
          value
        }
      }
    }
  }
`);

// By POST, so its short lifetime is not hidden behind Varnish (spec 01, section 2, rule 2).
const PRODUCT_PRICES_DOCUMENT = graphql(`
  query ProductPrices($sku: String!) {
    products(filter: { sku: { eq: $sku } }) {
      items {
        __typename
        uid
        sku
        price_range {
          minimum_price {
            regular_price {
              value
            }
            final_price {
              value
            }
          }
          maximum_price {
            final_price {
              value
            }
          }
        }
        price_tiers {
          quantity
          final_price {
            value
          }
          discount {
            percent_off
          }
        }
        ... on ConfigurableProduct {
          variants {
            product {
              sku
              price_range {
                minimum_price {
                  regular_price {
                    value
                  }
                  final_price {
                    value
                  }
                }
              }
              price_tiers {
                quantity
                final_price {
                  value
                }
                discount {
                  percent_off
                }
              }
            }
          }
        }
        ... on GroupedProduct {
          items {
            product {
              uid
              sku
              price_range {
                minimum_price {
                  regular_price {
                    value
                  }
                  final_price {
                    value
                  }
                }
              }
              price_tiers {
                quantity
                final_price {
                  value
                }
                discount {
                  percent_off
                }
              }
            }
          }
        }
        ... on BundleProduct {
          dynamic_price
          items {
            options {
              uid
              price
              price_type
            }
          }
        }
        ... on DownloadableProduct {
          downloadable_product_links {
            uid
            price
          }
        }
        ... on CustomizableProductInterface {
          options {
            ... on CustomizableFieldOption {
              value {
                uid
                price
                price_type
              }
            }
            ... on CustomizableAreaOption {
              value {
                uid
                price
                price_type
              }
            }
            ... on CustomizableDateOption {
              value {
                uid
                price
                price_type
              }
            }
            ... on CustomizableDropDownOption {
              choices: value {
                uid
                price
                price_type
              }
            }
            ... on CustomizableRadioOption {
              choices: value {
                uid
                price
                price_type
              }
            }
            ... on CustomizableCheckboxOption {
              choices: value {
                uid
                price
                price_type
              }
            }
            ... on CustomizableMultipleOption {
              choices: value {
                uid
                price
                price_type
              }
            }
          }
        }
      }
    }
  }
`);

// Stock is always its own document, by POST, so its one-minute lifetime is not hidden behind
// Varnish (spec 01, section 2, rule 2). Variants, a grouped product's children and a bundle's
// selections include sold-out products (D-039).
const PRODUCT_STOCK_DOCUMENT = graphql(`
  query ProductStock($sku: String!) {
    products(filter: { sku: { eq: $sku } }) {
      items {
        __typename
        uid
        sku
        stock_status
        only_x_left_in_stock
        ... on ConfigurableProduct {
          variants {
            product {
              uid
              sku
              stock_status
              only_x_left_in_stock
            }
          }
        }
        ... on GroupedProduct {
          items {
            product {
              uid
              sku
              stock_status
              only_x_left_in_stock
            }
          }
        }
        ... on BundleProduct {
          items {
            options {
              product {
                uid
                sku
                stock_status
                only_x_left_in_stock
              }
            }
          }
        }
      }
    }
  }
`);

// Related and upsell products as tiles; their prices come with them, as on listings (spec 01,
// section 3.2). The tile's fields are written out rather than spread from `ProductTile`: Magento's
// related-product resolvers (AttributesJoiner, 2.4.9) fail with "Internal server error" on a
// fragment spread whose top level holds an inline fragment, which `ProductTile`'s configurable
// options are (D-067). `toTiles` takes `ProductTileFragment`, so a field added to the fragment and
// missing here fails the type check.
const PRODUCT_RAILS_DOCUMENT = graphql(`
  query ProductRails($sku: String!) {
    products(filter: { sku: { eq: $sku } }) {
      items {
        uid
        sku
        related_products {
          uid
          sku
          name
          url_key
          listing_attributes {
            code
            label
            value
          }
          small_image {
            url
            label
          }
          price_range {
            minimum_price {
              regular_price {
                value
              }
              final_price {
                value
              }
              discount {
                percent_off
              }
            }
            maximum_price {
              final_price {
                value
              }
            }
          }
          ... on ConfigurableProduct {
            configurable_options {
              attribute_code
              label
              position
              values {
                uid
                label
                swatch_data {
                  __typename
                  value
                  ... on ImageSwatchData {
                    thumbnail
                  }
                }
              }
            }
          }
        }
        upsell_products {
          uid
          sku
          name
          url_key
          listing_attributes {
            code
            label
            value
          }
          small_image {
            url
            label
          }
          price_range {
            minimum_price {
              regular_price {
                value
              }
              final_price {
                value
              }
              discount {
                percent_off
              }
            }
            maximum_price {
              final_price {
                value
              }
            }
          }
          ... on ConfigurableProduct {
            configurable_options {
              attribute_code
              label
              position
              values {
                uid
                label
                swatch_data {
                  __typename
                  value
                  ... on ImageSwatchData {
                    thumbnail
                  }
                }
              }
            }
          }
        }
      }
    }
  }
`);

export async function fetchNavigation(store: StoreContext): Promise<NavCategory[]> {
  const { data } = await magento(NAVIGATION_DOCUMENT, {}, { store, method: "GET" });
  return toNavCategories(data.categories?.items?.[0]?.children);
}

export async function fetchCategoryListing(
  store: StoreContext,
  uid: string,
): Promise<CategoryListing> {
  const { data } = await magento(
    CATEGORY_LISTING_DOCUMENT,
    { uid, pageSize: LISTING_PAGE_SIZE },
    { store, method: "GET" },
  );
  const category = data.categories?.items?.find((item) => item?.uid === uid);
  if (!category?.name || !category.url_path) throw new NotFoundError(`No category ${uid}`);
  const description = await sanitizeMagentoHtmlWithSizes(
    category.description,
    magentoHtmlOptions(),
  );
  return {
    uid,
    name: category.name,
    path: `/${category.url_path}`,
    description: description.html,
    metaTitle: category.meta_title?.trim() || null,
    summary: pageSummary(category.meta_description, category.description),
    breadcrumbs: toBreadcrumbs(category.breadcrumbs),
    // Magento shows no block in the "Products only" display mode. Only the block's ID: core's
    // `cms_block` answers a disabled or missing block with an error that would fail the whole
    // listing, and carries no cache identity; the content is read apart, by ID (`cmsBlocks` takes it).
    cmsBlock:
      category.display_mode === "PRODUCTS" || !category.landing_page
        ? null
        : String(category.landing_page),
    listing: toProductListing(data.products, LISTING_PAGE_SIZE),
    ...(description.complete ? {} : { incomplete: true }),
  };
}

const CATEGORY_SORT: ListingSort = { field: CATEGORY_DEFAULT_SORT, direction: "ASC" };

/**
 * One page of a category's listing for the given filters, sort and page. A page beyond the last
 * keeps the listing's count, facets and sorts without products (`readListingPage`), so the view
 * shows its empty state with page links back. With `chosen`, its products are shown in it.
 */
export async function fetchCategoryProducts(
  store: StoreContext,
  uid: string,
  params: ListingParams,
  chosen: readonly ChosenSwatch[] = [],
): Promise<ProductListing> {
  const filter = toMagentoFilter(params, { category_uid: { eq: uid } });
  const sort = toMagentoSort(params.sort, CATEGORY_SORT);
  return readListingPage(params.page, async (currentPage) => {
    const variables = {
      filter: filter as ProductAttributeFilterInput,
      sort: sort as ProductAttributeSortInput,
      pageSize: LISTING_PAGE_SIZE,
      currentPage,
    };
    if (chosen.length > 0) {
      const { data } = await magento(CATEGORY_PRODUCTS_IN_COLOUR_DOCUMENT, variables, {
        store,
        method: "GET",
      });
      const listing = toProductListing(data.products, LISTING_PAGE_SIZE);
      return inChosenColour(listing, data.products?.items, chosen);
    }
    const { data } = await magento(CATEGORY_PRODUCTS_DOCUMENT, variables, { store, method: "GET" });
    return toProductListing(data.products, LISTING_PAGE_SIZE);
  });
}

type ProductItem = NonNullable<NonNullable<NonNullable<ProductQuery["products"]>["items"]>[number]>;

/** What a product offers to choose, by type (spec 03, sections 4 and 4.1); null for the others. */
function toProductOptions(item: ProductItem): ProductOptions | null {
  switch (item.__typename) {
    case "ConfigurableProduct":
      return toConfigurableOptions(item.configurable_options, item.variants, item.name ?? "");
    case "BundleProduct":
      return toBundleOptions(item.items);
    case "GroupedProduct":
      return toGroupedOptions(item.items);
    case "DownloadableProduct":
      return toDownloadableOptions(
        item.links_title,
        item.links_purchased_separately,
        item.downloadable_product_links,
        item.downloadable_product_samples,
      );
    default:
      return null;
  }
}

/** Product content by URL key; NotFoundError when there is none. */
export async function fetchProduct(store: StoreContext, urlKey: string): Promise<Product> {
  const { data } = await magento(PRODUCT_DOCUMENT, { urlKey }, { store, method: "GET" });
  const item = data.products?.items?.find((product) => product?.url_key === urlKey);
  if (!item?.uid || !item.sku || !item.name || !item.url_key) {
    throw new NotFoundError(`No product with URL key ${urlKey}`);
  }
  const options = magentoHtmlOptions();
  // Measured at once, each HTML with its own deadline, so they take as long as the slowest one.
  const [description, shortDescription] = await Promise.all([
    sanitizeMagentoHtmlWithSizes(item.description?.html, options),
    sanitizeMagentoHtmlWithSizes(item.short_description?.html, options),
  ]);
  const complete = description.complete && shortDescription.complete;
  return {
    uid: item.uid,
    sku: item.sku,
    name: item.name,
    urlKey: item.url_key,
    type: toProductType(item.__typename),
    image: toImage(item.image, item.name),
    gallery: toGallery(item.image, item.media_gallery, item.name),
    description: description.html,
    shortDescription: shortDescription.html,
    metaTitle: item.meta_title?.trim() || null,
    summary: pageSummary(
      item.meta_description,
      item.short_description?.html,
      item.description?.html,
    ),
    stockStatus: toStockStatus(item.stock_status),
    breadcrumbs: toProductBreadcrumbs(item.categories),
    attributes: toAttributeInputs(item.custom_attributesV2?.items, options),
    options: toProductOptions(item),
    ...toCustomOptions("options" in item ? item.options : null),
    contentBlock: item.content_block?.identifier
      ? {
          id: item.content_block.block_id ?? null,
          identifier: item.content_block.identifier,
          content: publishedContent(
            item.content_block.blocks_json,
            item.content_block.blocks_version,
          ),
        }
      : null,
    ...(complete ? {} : { incomplete: true }),
  };
}

export async function fetchProductAttributeMetadata(
  store: StoreContext,
): Promise<AttributeMetadata[]> {
  const { data } = await magento(PRODUCT_ATTRIBUTE_METADATA_DOCUMENT, {}, { store, method: "GET" });
  return (data.attributesList?.items ?? []).flatMap((item) =>
    item?.code
      ? [{ code: item.code, label: item.label || item.code, input: item.frontend_input ?? null }]
      : [],
  );
}

/** The brands: the options of `BRAND_ATTRIBUTE`; none when the shop has no such attribute. */
export async function fetchBrands(store: StoreContext): Promise<Brand[]> {
  const { data } = await magento(
    BRANDS_DOCUMENT,
    { attributes: [{ attribute_code: BRAND_ATTRIBUTE, entity_type: "catalog_product" }] },
    { store, method: "GET" },
  );
  const attribute = data.customAttributeMetadataV2.items.find(
    (item) => item?.code === BRAND_ATTRIBUTE,
  );
  const brands: Brand[] = [];
  for (const option of attribute?.options ?? []) {
    const label = option?.label.trim();
    if (label && option?.value) brands.push({ label, value: option.value });
  }
  return brands;
}

export async function fetchProductPrices(store: StoreContext, sku: string): Promise<ProductPrices> {
  const { data } = await magento(PRODUCT_PRICES_DOCUMENT, { sku }, { store, method: "POST" });
  const item = data.products?.items?.find((product) => product?.sku === sku);
  const range = item?.price_range;
  const minimum = range?.minimum_price.final_price.value;
  const regular = range?.minimum_price.regular_price.value;
  const maximum = range?.maximum_price?.final_price.value;
  if (!item?.uid || minimum == null || regular == null) {
    throw new NotFoundError(`No price for SKU ${sku}`);
  }
  return {
    uid: item.uid,
    minimum,
    regular,
    maximum: maximum ?? minimum,
    tiers: toTierPrices(item.price_tiers),
    variants: "variants" in item ? toVariantPrices(item.variants) : [],
    children:
      item.__typename === "GroupedProduct" && "items" in item ? toChildPrices(item.items) : [],
    options: [
      ...("dynamic_price" in item
        ? toBundlePrices(item.dynamic_price, item.items)
        : "downloadable_product_links" in item
          ? toLinkPrices(item.downloadable_product_links)
          : []),
      ...toCustomOptionPrices("options" in item ? item.options : null),
    ],
  };
}

/** A product's stock and its variants' stock; NotFoundError when Magento has no product with that SKU. */
export async function fetchProductStock(store: StoreContext, sku: string): Promise<ProductStock> {
  const { data } = await magento(PRODUCT_STOCK_DOCUMENT, { sku }, { store, method: "POST" });
  const item = data.products?.items?.find((product) => product?.sku === sku);
  if (!item?.uid) throw new NotFoundError(`No stock for SKU ${sku}`);
  const variants =
    "variants" in item
      ? (item.variants ?? []).flatMap((variant) => {
          const child = variant?.product;
          return child?.uid && child.sku
            ? [{ uid: child.uid, sku: child.sku, ...toStockState(child) }]
            : [];
        })
      : [];
  const children =
    item.__typename === "GroupedProduct" && "items" in item
      ? toChildStock((item.items ?? []).map((child) => child?.product))
      : item.__typename === "BundleProduct" && "items" in item
        ? toChildStock(
            (item.items ?? []).flatMap((bundleItem) =>
              (bundleItem?.options ?? []).map((option) => option?.product),
            ),
          )
        : [];
  return { uid: item.uid, ...toStockState(item), variants, children };
}

/** A product's rails; NotFoundError when Magento has no product with that SKU. */
export async function fetchProductRails(
  store: StoreContext,
  sku: string,
): Promise<{ readonly product: { readonly uid: string }; readonly rails: ProductRails }> {
  const { data } = await magento(PRODUCT_RAILS_DOCUMENT, { sku }, { store, method: "GET" });
  const item = data.products?.items?.find((product) => product?.sku === sku);
  if (!item?.uid) throw new NotFoundError(`No product with SKU ${sku}`);
  return {
    product: { uid: item.uid },
    rails: { related: toTiles(item.related_products), upsell: toTiles(item.upsell_products) },
  };
}

/**
 * Listing tiles for the SKUs a CMS block references, in the block's order (spec 04, section 4.3): a
 * SKU Magento does not return (missing, disabled or not visible) drops out. At most
 * BLOCK_PRODUCTS_MAX SKUs are asked for.
 */
export async function fetchProductsBySku(
  store: StoreContext,
  skus: readonly string[],
): Promise<ProductTile[]> {
  const asked = skus.slice(0, BLOCK_PRODUCTS_MAX);
  if (asked.length === 0) return [];
  const { data } = await magento(
    PRODUCTS_BY_SKU_DOCUMENT,
    { skus: [...asked], pageSize: BLOCK_PRODUCTS_MAX },
    { store, method: "GET" },
  );
  const bySku = new Map(
    toTiles(data.products?.items).map((tile) => [tile.sku.toLowerCase(), tile]),
  );
  const tiles: ProductTile[] = [];
  const seen = new Set<string>();
  for (const sku of asked) {
    const key = sku.trim().toLowerCase();
    const tile = bySku.get(key);
    if (tile && !seen.has(key)) {
      seen.add(key);
      tiles.push(tile);
    }
  }
  return tiles;
}

const BLOCK_SORTS: Readonly<Record<BlockProductSort, ProductAttributeSortInput>> = {
  position: { position: "ASC" },
  name: { name: "ASC" },
  "price-asc": { price: "ASC" },
  "price-desc": { price: "DESC" },
};

/** The first `count` products of a category, in the block's order (at most BLOCK_PRODUCTS_MAX). */
export async function fetchCategoryBlockProducts(
  store: StoreContext,
  uid: string,
  sort: BlockProductSort,
  count: number,
): Promise<ProductTile[]> {
  const pageSize = Math.min(Math.max(Math.trunc(count), 1), BLOCK_PRODUCTS_MAX);
  const { data } = await magento(
    CATEGORY_BLOCK_PRODUCTS_DOCUMENT,
    { uid, sort: BLOCK_SORTS[sort], pageSize },
    { store, method: "GET" },
  );
  return toTiles(data.products?.items).slice(0, pageSize);
}

/**
 * The categories a CMS block references, in the block's order; one Magento does not return
 * (deleted, disabled or of another store) drops out.
 */
export async function fetchCategoriesByUid(
  store: StoreContext,
  uids: readonly string[],
): Promise<CategoryTile[]> {
  if (uids.length === 0) return [];
  const { data } = await magento(
    CATEGORIES_BY_UID_DOCUMENT,
    { uids: [...uids] },
    { store, method: "GET" },
  );
  const byUid = new Map<string, CategoryTile>();
  for (const item of data.categories?.items ?? []) {
    const id = item?.uid ? entityIdFromUid(item.uid) : null;
    if (!item?.uid || id === null || !item.name || !item.url_path) continue;
    byUid.set(item.uid, {
      uid: item.uid,
      id,
      name: item.name,
      path: `/${item.url_path}`,
      image: categoryImage(item.image, item.name),
    });
  }
  return uids.flatMap((uid) => {
    const tile = byUid.get(uid);
    return tile ? [tile] : [];
  });
}

/** Magento's category image as an absolute URL: GraphQL answers a full URL, or a path on the media host. */
function categoryImage(image: string | null | undefined, name: string): CatalogImage | null {
  if (!image) return null;
  try {
    return { url: new URL(image, env.magentoMediaOrigin).href, label: name };
  } catch {
    return null;
  }
}
