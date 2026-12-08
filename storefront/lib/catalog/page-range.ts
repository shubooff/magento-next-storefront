import "server-only";

import type { ProductListing } from "@/lib/catalog/types";
import { MagentoGraphQLError } from "@/lib/magento/magento";

/**
 * Magento's answer to a page beyond a listing's last: an input error about `currentPage`. The
 * refine view and search show such a page as an empty listing (spec 03, section 3.2).
 */
function isPageOutOfRange(error: unknown): boolean {
  return (
    error instanceof MagentoGraphQLError &&
    error.errors.some(
      (entry) => entry.category === "graphql-input" && /currentPage/.test(entry.message),
    )
  );
}

/**
 * One page of a listing, read by `read(page)`. A page beyond the last, which Magento answers with
 * an input error, is read again as page 1 of the same query, so the listing keeps Magento's own
 * count, page count, facets and sorts, and is returned without products at the page asked for: the
 * view shows its empty state with the real count and page links back (#209). Magento's error names
 * the page count, but not the count, and its wording is not an interface; the re-read is the same
 * query on its first page, a GET Varnish usually holds. Any other error, and a failing re-read,
 * propagate.
 */
export async function readListingPage(
  page: number,
  read: (page: number) => Promise<ProductListing>,
): Promise<ProductListing> {
  try {
    return await read(page);
  } catch (error) {
    if (page <= 1 || !isPageOutOfRange(error)) throw error;
  }
  const first = await read(1);
  return { ...first, currentPage: page, products: [] };
}
