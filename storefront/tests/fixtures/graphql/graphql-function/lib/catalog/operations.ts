import "server-only";

import { graphql } from "@/lib/graphql/gql";

const FIELDS = "sku";

// A plain string marked for codegen, not written with graphql().
export const PRODUCT_NAMES = /* GraphQL */ `
  query ProductNames($search: String!) {
    products(search: $search) {
      items {
        name
      }
    }
  }
`;

// An interpolation codegen cannot read.
export const PRODUCT_SKUS = graphql(`
  query ProductSkus($search: String!) {
    products(search: $search) {
      items {
        ${FIELDS}
      }
    }
  }
`);
