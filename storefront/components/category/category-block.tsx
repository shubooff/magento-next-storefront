import { CATEGORY_BLOCK } from "@/components/category/layout";
import { CmsBody } from "@/components/cms/cms-body";
import { leadsWithImage } from "@/lib/cms/render";
import type { CmsBlock } from "@/lib/cms/types";
import { blockSource } from "@/lib/cms/tree";
import type { StoreContext } from "@/lib/store/request";

/**
 * Whether a category's block leads the page with an image (its lead block a Hero or an Image block
 * with one, `leadsWithImage`): that image is then the page's one preloaded image, above the grid,
 * and the grid's first card is not preloaded (spec 03, section 1; #273, D-131).
 */
export function categoryBlockLeads(block: CmsBlock | null): boolean {
  return Boolean(block?.content && leadsWithImage(block.content, blockSource(block)));
}

/**
 * A category's CMS block (spec 04, section 2: Magento's "CMS block" category setting) under its
 * header: the block's published tree; a block without one shows nothing (D-114). A block that leads
 * with an image preloads it (`categoryBlockLeads`); any other leaves the preload to the listing.
 */
export function CategoryBlock({ store, block }: { store: StoreContext; block: CmsBlock | null }) {
  if (!block?.content) return null;
  return (
    <section
      data-slot="category-block"
      data-identifier={block.identifier}
      className={CATEGORY_BLOCK}
    >
      <CmsBody
        content={block.content}
        source={blockSource(block)}
        store={store}
        lead={categoryBlockLeads(block)}
      />
    </section>
  );
}
