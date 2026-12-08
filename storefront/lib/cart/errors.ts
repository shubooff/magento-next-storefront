import { MagentoGraphQLError } from "@/lib/magento/magento";

// How Magento 2.4.9 answers a cart it will not use (checked against local Magento): a cart it no
// longer has, or one that is no longer active, `graphql-no-such-entity`; a customer's cart asked for
// without its token, or another customer's, `graphql-authorization`.
const GONE = new Set(["graphql-no-such-entity", "graphql-authorization"]);

// A mutation Magento refused because of what was asked (a code that does not exist, a quantity it
// will not take): those, and `graphql-input`. The cart may still be there: the action reads it.
const REFUSED = new Set([...GONE, "graphql-input", "graphql-authentication"]);

function only(error: unknown, categories: ReadonlySet<string>): error is MagentoGraphQLError {
  return (
    error instanceof MagentoGraphQLError &&
    error.categories.length > 0 &&
    error.categories.every((category) => categories.has(category))
  );
}

/** Magento answered that the cart cannot be used by this visitor (spec 05, section 4.3). */
export function isCartGone(error: unknown): error is MagentoGraphQLError {
  return only(error, GONE);
}

/** Magento refused the request as asked, rather than failing. */
export function isCartRefusal(error: unknown): error is MagentoGraphQLError {
  return only(error, REFUSED);
}
