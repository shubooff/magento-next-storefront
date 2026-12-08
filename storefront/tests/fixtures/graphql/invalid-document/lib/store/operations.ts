import "server-only";

import { graphql } from "@/lib/graphql/gql";

// A variable of the wrong type for its argument.
export const ROUTE = graphql(`
  query RouteByNumber($url: Int!) {
    route(url: $url) {
      relative_url
    }
  }
`);
