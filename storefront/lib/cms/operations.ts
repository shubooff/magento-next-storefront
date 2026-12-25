import "server-only";

import { entityIdFromUid } from "@/lib/cache/tag-names";
import { toProductTile } from "@/lib/catalog/listing";
import type { CategoryTile, ProductTile } from "@/lib/catalog/types";
import type { CmsBlock, CmsPage, PickerCategory, PickerPage, PickerProduct } from "@/lib/cms/types";
import { publishedContent } from "@/lib/cms/content";
import { graphql } from "@/lib/graphql/gql";
import { magento, MagentoGraphQLError } from "@/lib/magento/magento";
import { NotFoundError } from "@/lib/magento/not-found";
import type { StoreContext } from "@/lib/store/request";

const CMS_PAGE_DOCUMENT = graphql(`
  query CmsPage($identifier: String!) {
    cmsPage(identifier: $identifier) {
      page_id
      identifier
      title
      meta_title
      content_heading
      meta_description
      blocks_json
      blocks_version
    }
  }
`);

/** A CMS page by identifier, with its published tree or none (the shop then does not show it). */
export async function fetchCmsPage(store: StoreContext, identifier: string): Promise<CmsPage> {
  const { data } = await magento(CMS_PAGE_DOCUMENT, { identifier }, { store, method: "GET" });
  const page = data.cmsPage;
  if (!page?.identifier || !page.title) throw new NotFoundError(`No CMS page ${identifier}`);
  return {
    id: page.page_id ?? null,
    identifier: page.identifier,
    title: page.title,
    metaTitle: page.meta_title?.trim() || null,
    heading: page.content_heading?.trim() || null,
    description: page.meta_description?.trim() || null,
    content: publishedContent(page.blocks_json, page.blocks_version),
  };
}

const CMS_BLOCK_DOCUMENT = graphql(`
  query CmsBlock($identifier: String!) {
    cmsBlocks(identifiers: [$identifier]) {
      items {
        block_id
        identifier
        blocks_json
        blocks_version
      }
    }
  }
`);

/** Magento names a block it does not have, or not active in the store, with this category alone. */
function isMissingBlock(error: unknown): boolean {
  return (
    error instanceof MagentoGraphQLError &&
    error.categories.length === 1 &&
    error.categories[0] === "graphql-no-such-entity"
  );
}

/**
 * An active CMS block of the store by identifier; null when Magento has none (its `cmsBlocks` answers
 * a missing block with a no-such-entity error), which is an answer, not a failure: a global slot
 * whose block does not exist shows nothing.
 */
export async function fetchCmsBlock(
  store: StoreContext,
  identifier: string,
): Promise<CmsBlock | null> {
  try {
    const { data } = await magento(CMS_BLOCK_DOCUMENT, { identifier }, { store, method: "GET" });
    const block = data.cmsBlocks?.items?.[0];
    if (!block?.identifier) return null;
    return {
      id: block.block_id ?? null,
      identifier: block.identifier,
      content: publishedContent(block.blocks_json, block.blocks_version),
    };
  } catch (error) {
    if (isMissingBlock(error)) return null;
    throw error;
  }
}

// The editor's pickers (spec 04, section 4.5): Magento's public GraphQL in the store of the request, by
// GET so Varnish caches it, never cached in Next.js. Only the editor's route handlers call these.

export const PICKER_PAGE_SIZE = 20;

const PICKER_PRODUCTS_DOCUMENT = graphql(`
  query EditorProductSearch($search: String!, $pageSize: Int!, $currentPage: Int!) {
    products(search: $search, pageSize: $pageSize, currentPage: $currentPage) {
      total_count
      page_info {
        current_page
        total_pages
      }
      items {
        uid
        sku
        name
        small_image {
          url
        }
      }
    }
  }
`);

// The listing tile's own fragment, so the editor canvas renders the shop's ProductCard with it.
const PRODUCTS_BY_SKU_DOCUMENT = graphql(`
  query EditorProductsBySku($skus: [String!]!, $pageSize: Int!) {
    products(filter: { sku: { in: $skus } }, pageSize: $pageSize) {
      items {
        ...ProductTile
      }
    }
  }
`);

const CATEGORIES_BY_UID_DOCUMENT = graphql(`
  query EditorCategoriesByUid($uids: [String!]!, $pageSize: Int!) {
    categories(filters: { category_uid: { in: $uids } }, pageSize: $pageSize) {
      items {
        uid
        name
        url_path
        image
      }
    }
  }
`);

const PICKER_CATEGORIES_DOCUMENT = graphql(`
  query EditorCategorySearch($search: String!, $pageSize: Int!, $currentPage: Int!) {
    categories(
      filters: { name: { match: $search } }
      pageSize: $pageSize
      currentPage: $currentPage
    ) {
      total_count
      page_info {
        current_page
        total_pages
      }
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

type PickedProductItem = {
  readonly uid: string;
  readonly sku?: string | null;
  readonly name?: string | null;
  readonly small_image?: { readonly url?: string | null } | null;
} | null;

function toPickerProducts(items: readonly PickedProductItem[] | null | undefined): PickerProduct[] {
  return (items ?? []).flatMap((item) => {
    const id = item ? entityIdFromUid(item.uid) : null;
    if (!item?.sku || !item.name || id === null) return [];
    return [{ sku: item.sku, id, name: item.name, imageUrl: item.small_image?.url || null }];
  });
}

function pageOf<T>(
  items: T[],
  answer: { total_count?: number | null; page_info?: { total_pages?: number | null } | null },
  page: number,
): PickerPage<T> {
  return {
    items,
    page,
    totalPages: Math.max(1, answer.page_info?.total_pages ?? 1),
    total: answer.total_count ?? items.length,
  };
}

/** A page of Magento's product search; products without a SKU, name or valid ID are left out. */
export async function fetchPickerProducts(
  store: StoreContext,
  search: string,
  page: number,
): Promise<PickerPage<PickerProduct>> {
  const { data } = await magento(
    PICKER_PRODUCTS_DOCUMENT,
    { search, pageSize: PICKER_PAGE_SIZE, currentPage: page },
    { store, method: "GET" },
  );
  return pageOf(toPickerProducts(data.products?.items), data.products ?? {}, page);
}

/**
 * The referenced products Magento still shows in this store (spec 04, section 4.5), as listing tiles
 * (the shop's ProductCard data): a SKU missing from the answer is a product that is missing or
 * disabled. In the order asked for.
 */
export async function fetchProductTilesBySku(
  store: StoreContext,
  skus: readonly string[],
): Promise<ProductTile[]> {
  if (skus.length === 0) return [];
  const { data } = await magento(
    PRODUCTS_BY_SKU_DOCUMENT,
    { skus: [...skus], pageSize: skus.length },
    { store, method: "GET" },
  );
  const found = new Map(
    (data.products?.items ?? []).flatMap((item) => {
      const tile = item ? toProductTile(item) : null;
      return tile ? [[tile.sku, tile] as const] : [];
    }),
  );
  return skus.flatMap((sku) => found.get(sku) ?? []);
}

/**
 * The referenced categories Magento shows in this store, as category tiles, in the order asked for; a
 * uid missing from the answer is a category that is gone or disabled.
 */
export async function fetchCategoryTilesByUid(
  store: StoreContext,
  uids: readonly string[],
): Promise<CategoryTile[]> {
  if (uids.length === 0) return [];
  const { data } = await magento(
    CATEGORIES_BY_UID_DOCUMENT,
    { uids: [...uids], pageSize: uids.length },
    { store, method: "GET" },
  );
  const found = new Map(
    (data.categories?.items ?? []).flatMap((item) => {
      const id = item ? entityIdFromUid(item.uid) : null;
      if (!item?.name || id === null) return [];
      const image = item.image && /^https?:\/\//.test(item.image) ? item.image : null;
      const tile: CategoryTile = {
        uid: item.uid,
        id,
        name: item.name,
        path: item.url_path ?? "",
        image: image ? { url: image, label: item.name } : null,
      };
      return [[item.uid, tile] as const];
    }),
  );
  return uids.flatMap((uid) => found.get(uid) ?? []);
}

/** A page of categories whose name matches; the path names the parents, outermost first. */
export async function fetchPickerCategories(
  store: StoreContext,
  search: string,
  page: number,
): Promise<PickerPage<PickerCategory>> {
  const { data } = await magento(
    PICKER_CATEGORIES_DOCUMENT,
    { search, pageSize: PICKER_PAGE_SIZE, currentPage: page },
    { store, method: "GET" },
  );
  const items = (data.categories?.items ?? []).flatMap((item) => {
    const id = item ? entityIdFromUid(item.uid) : null;
    if (!item?.name || id === null) return [];
    return [
      {
        uid: item.uid,
        id,
        name: item.name,
        urlPath: item.url_path ?? "",
        path: (item.breadcrumbs ?? []).flatMap((b) => (b?.category_name ? [b.category_name] : [])),
      },
    ];
  });
  return pageOf(items, data.categories ?? {}, page);
}
