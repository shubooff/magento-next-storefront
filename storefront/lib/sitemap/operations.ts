import "server-only";

import { graphql } from "@/lib/graphql/gql";
import { magento } from "@/lib/magento/magento";
import type { StorefrontUrlPage, StorefrontUrlType } from "@/lib/sitemap/types";
import type { StoreContext } from "@/lib/store/request";

/** Magento's largest page of `storefrontUrls`. */
export const STOREFRONT_URL_PAGE_SIZE = 1000;

// storefrontUrls is uncacheable in Magento (Shubo_HeadlessGraphQl), so these go by POST; the sitemap's
// get* functions cache the result.
const STOREFRONT_URLS_DOCUMENT = graphql(`
  query StorefrontUrls($type: StorefrontUrlTypeEnum!, $after: Int!, $size: Int!) {
    storefrontUrls(type: $type, after_id: $after, page_size: $size) {
      last_id
      has_more
      items {
        id
        relative_url
        updated_at
        is_home
      }
    }
  }
`);

const STOREFRONT_URL_IDS_DOCUMENT = graphql(`
  query StorefrontUrlIds($type: StorefrontUrlTypeEnum!, $after: Int!, $size: Int!) {
    storefrontUrls(type: $type, after_id: $after, page_size: $size) {
      last_id
      has_more
      items {
        id
      }
    }
  }
`);

/** One keyset page of the store's canonical URLs of a type, ordered by ID. */
export async function fetchStorefrontUrls(
  store: StoreContext,
  type: StorefrontUrlType,
  afterId: number,
): Promise<StorefrontUrlPage> {
  const { data } = await magento(
    STOREFRONT_URLS_DOCUMENT,
    { type, after: afterId, size: STOREFRONT_URL_PAGE_SIZE },
    { store, method: "POST" },
  );
  const page = data.storefrontUrls;
  return {
    items: page.items.flatMap((item) =>
      item
        ? [
            {
              id: item.id,
              path: item.relative_url,
              lastmod: item.updated_at ?? null,
              isHome: item.is_home,
            },
          ]
        : [],
    ),
    lastId: page.last_id ?? null,
    hasMore: page.has_more,
  };
}

/** The IDs alone, for finding where each product shard starts. */
export async function fetchStorefrontUrlIds(
  store: StoreContext,
  type: StorefrontUrlType,
  afterId: number,
): Promise<{ ids: number[]; lastId: number | null; hasMore: boolean }> {
  const { data } = await magento(
    STOREFRONT_URL_IDS_DOCUMENT,
    { type, after: afterId, size: STOREFRONT_URL_PAGE_SIZE },
    { store, method: "POST" },
  );
  const page = data.storefrontUrls;
  return {
    ids: page.items.flatMap((item) => (item ? [item.id] : [])),
    lastId: page.last_id ?? null,
    hasMore: page.has_more,
  };
}
