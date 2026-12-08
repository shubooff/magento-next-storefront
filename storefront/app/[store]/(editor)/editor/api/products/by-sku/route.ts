import type { NextRequest } from "next/server";

import { MAX_PRODUCT_REFS } from "@/blocks/fields/schema";
import { editorApiError, editorApiJson, editorApiSession } from "@/lib/cms/editor-api";
import { fetchProductTilesBySku } from "@/lib/cms/operations";

// The products a block references (spec 04, sections 4.5 and 6): `?sku=A&sku=B…`, at most 48.
// Answers `{ items: ProductTile[], missing: string[] }`: the products Magento still shows in the
// session's store as listing tiles (what the shop's ProductCard renders), in the order asked, and
// the SKUs it does not show (missing or disabled). The picker's reference check and the product
// blocks' editor renders use it.

export async function GET(request: NextRequest): Promise<Response> {
  const session = await editorApiSession();
  if (!session) return editorApiError("expired");
  const skus = [...new Set(request.nextUrl.searchParams.getAll("sku"))];
  if (
    skus.length === 0 ||
    skus.length > MAX_PRODUCT_REFS ||
    skus.some((sku) => sku.length === 0 || sku.length > 64)
  ) {
    return editorApiError("invalid");
  }
  try {
    const items = await fetchProductTilesBySku(session.store, skus);
    const found = new Set(items.map((item) => item.sku));
    return editorApiJson({ items, missing: skus.filter((sku) => !found.has(sku)) });
  } catch (error) {
    console.error("editor api: product lookup failed", { error: String(error) });
    return editorApiError("failed");
  }
}
