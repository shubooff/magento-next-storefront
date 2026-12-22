import "server-only";

import { MagentoGraphQLError } from "@/lib/magento/magento";

/** Whether Magento answered that there is no such thing, or none it shows this caller any more. */
export function isNoSuchEntity(error: unknown): boolean {
  return (
    error instanceof MagentoGraphQLError &&
    error.categories.length > 0 &&
    error.categories.every((category) => category === "graphql-no-such-entity")
  );
}
