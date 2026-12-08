import "server-only";

import type { ResolvedAction } from "@/blocks/shared/action-link";
import type { CmsLink } from "@/blocks/fields/schema";
import type { Action, ButtonStyle } from "@/blocks/shared/action";
import { getCategoriesByUid, getProductsBySku } from "@/lib/catalog/server";
import type { StoreContext } from "@/lib/store/request";

// Links in block props are typed references (spec 04, section 4.3), resolved here at render: a
// product's or category's current URL is read from Magento through the cached reads, so a changed
// URL key changes the link without touching the content.

/** The link's URL, or null when its product or category is gone (the link then renders nothing). */
export async function resolveHref(
  store: StoreContext,
  link: CmsLink | null,
): Promise<string | null> {
  if (!link) return null;
  switch (link.kind) {
    case "product": {
      const [product] = await getProductsBySku(store, [link.sku]);
      return product ? `/${product.urlKey}` : null;
    }
    case "category": {
      const [category] = await getCategoriesByUid(store, [link.uid]);
      return category ? category.path : null;
    }
    case "cms":
      return `/${link.identifier.split("/").map(encodeURIComponent).join("/")}`;
    case "url":
      return link.url;
  }
}

/**
 * A call to action with a label and a link that still resolves; otherwise null. A button keeps its
 * style (#331, D-137).
 */
export async function resolveAction(
  store: StoreContext,
  action: Action & { readonly style?: ButtonStyle },
): Promise<ResolvedAction | null> {
  const label = action.label.trim();
  if (!label) return null;
  const href = await resolveHref(store, action.link);
  if (!href) return null;
  return action.style ? { label, href, style: action.style } : { label, href };
}
