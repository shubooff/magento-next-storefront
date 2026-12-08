import "server-only";

import { graphql } from "@/lib/graphql/gql";

// A fragment with a field the schema does not have, used by a document in another file: the error
// is reported here once, not in the file that spreads it.
export const PRODUCT_BADGE = graphql(`
  fragment ProductBadge on ProductInterface {
    sku
    no_such_badge
  }
`);
