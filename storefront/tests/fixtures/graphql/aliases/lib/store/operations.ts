import "server-only";

import { graphql } from "@/lib/graphql/gql";

// Eleven aliases; Magento allows ten per document.
export const STORE_CONFIGS = graphql(`
  query StoreConfigs {
    c01: storeConfig {
      locale
    }
    c02: storeConfig {
      locale
    }
    c03: storeConfig {
      locale
    }
    c04: storeConfig {
      locale
    }
    c05: storeConfig {
      locale
    }
    c06: storeConfig {
      locale
    }
    c07: storeConfig {
      locale
    }
    c08: storeConfig {
      locale
    }
    c09: storeConfig {
      locale
    }
    c10: storeConfig {
      locale
    }
    c11: storeConfig {
      locale
    }
  }
`);
