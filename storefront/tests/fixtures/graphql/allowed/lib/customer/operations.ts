import "server-only";

import { graphql } from "@/lib/graphql/gql";
import { magento } from "@/lib/magento/magento";
import type { StoreContext } from "@/lib/store/request";

const CUSTOMER_EMAIL = graphql(`
  query CustomerEmail {
    customer {
      email
    }
  }
`);

const RELATED = graphql(`
  query RelatedTiles($search: String!) {
    products(search: $search) {
      items {
        related_products {
          ...ProductTile
        }
      }
    }
  }
`);

// An uncacheable field is fine by POST.
export async function fetchCustomerEmail(store: StoreContext, token: string) {
  return magento(CUSTOMER_EMAIL, {}, { store, method: "POST", token });
}

export async function fetchRelated(store: StoreContext, search: string) {
  return magento(RELATED, { search }, { store, method: "GET" });
}
