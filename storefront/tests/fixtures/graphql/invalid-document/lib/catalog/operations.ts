import "server-only";

import { graphql } from "@/lib/graphql/gql";

// A field the schema does not have.
export const PRODUCT_TILES = graphql(`
  query ProductTiles($search: String!) {
    products(search: $search) {
      items {
        sku
        no_such_field
      }
    }
  }
`);
