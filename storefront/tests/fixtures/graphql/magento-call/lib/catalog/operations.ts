import "server-only";

import { graphql } from "@/lib/graphql/gql";
import { magento } from "@/lib/magento/magento";
import type { StoreContext } from "@/lib/store/request";

const PRODUCT_COUNT = graphql(`
  query ProductCount($search: String!) {
    products(search: $search) {
      total_count
    }
  }
`);

// The document is not a graphql() constant of this file.
export async function fetchInline(store: StoreContext) {
  return magento("query Inline { storeConfig { locale } }" as never, {}, { store, method: "GET" });
}

// The method is not a literal, so the GET rules cannot be checked.
export async function fetchProductCount(store: StoreContext, method: "GET" | "POST") {
  return magento(PRODUCT_COUNT, { search: "dress" }, { store, method });
}
