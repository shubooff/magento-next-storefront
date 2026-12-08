import "server-only";

import { graphql } from "@/lib/graphql/gql";
import { magento } from "@/lib/magento/magento";
import type { StoreContext } from "@/lib/store/request";

// A fragment used by a document in another file, as codegen allows.
export const PRODUCT_TILE = graphql(`
  fragment ProductTile on ProductInterface {
    uid
    sku
    name
  }
`);

const PRODUCT_TILES = graphql(`
  query ProductTiles($search: String!) {
    products(search: $search) {
      total_count
      items {
        ...ProductTile
      }
    }
  }
`);

export async function fetchProductTiles(store: StoreContext, search: string) {
  return magento(PRODUCT_TILES, { search }, { store, method: "GET" });
}
