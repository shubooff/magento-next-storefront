import type { ReactNode } from "react";

import type { PageKind } from "@/blocks/shared/placement";
import { CmsContent } from "@/lib/cms/render";
import type { CmsPage, PublishedContent } from "@/lib/cms/types";
import type { StoreContext } from "@/lib/store/request";

/** The tag-like name a page's content is logged under: `cms_p_<id>`, else its identifier. */
export function cmsPageSource(page: Pick<CmsPage, "id" | "identifier">): string {
  return page.id === null ? page.identifier : `cms_p_${page.id}`;
}

/**
 * A CMS page's or block's content (spec 04, section 2): its published block tree (D-114: the shop
 * shows CMS content only from it). `empty` is what a tree with no valid block shows instead (the
 * draft preview's note).
 */
export function CmsBody({
  content,
  source,
  store,
  lead = true,
  empty,
  heading,
  page,
}: {
  content: PublishedContent;
  source: string;
  store: StoreContext;
  lead?: boolean;
  empty?: ReactNode;
  /** The page's `h1` when it shows none of its own (`CmsContent`). */
  heading?: string;
  /** The full-width page the tree is drawn on (`CmsContent`, D-133). */
  page?: PageKind;
}) {
  return (
    <CmsContent
      content={content}
      source={source}
      store={store}
      lead={lead}
      empty={empty}
      heading={heading}
      page={page}
    />
  );
}
