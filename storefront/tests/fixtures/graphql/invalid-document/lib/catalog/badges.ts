import "server-only";

import { graphql } from "@/lib/graphql/gql";

export const PRODUCT_BADGES = graphql(`
  query ProductBadges($search: String!) {
    products(search: $search) {
      items {
        ...ProductBadge
      }
    }
  }
`);
