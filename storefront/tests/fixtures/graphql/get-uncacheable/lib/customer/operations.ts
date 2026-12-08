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

const SUBSCRIBE = graphql(`
  mutation Subscribe($email: String!) {
    subscribeEmailToNewsletter(email: $email) {
      status
    }
  }
`);

// customer is @cache(cacheable: false): one such field makes the whole GET response uncacheable.
export async function fetchCustomerEmail(store: StoreContext) {
  return magento(CUSTOMER_EMAIL, {}, { store, method: "GET" });
}

// Magento refuses a mutation sent by GET.
export async function fetchSubscribe(store: StoreContext, email: string) {
  return magento(SUBSCRIBE, { email }, { store, method: "GET" });
}
