import "server-only";

import { graphql } from "@/lib/graphql/gql";

// No operation name.
export const ANONYMOUS = graphql(`
  query {
    storeConfig {
      locale
    }
  }
`);

export const FIRST = graphql(`
  query StoreLocale {
    storeConfig {
      locale
    }
  }
`);

// The same operation name as FIRST.
export const SECOND = graphql(`
  query StoreLocale {
    storeConfig {
      base_currency_code
    }
  }
`);
