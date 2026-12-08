import type { PuckContext } from "@puckeditor/core";

import type { BlockPlacement } from "@/blocks/shared/placement";
import type { StoreContext } from "@/lib/store/request";

// Under Puck's server `<Render>` a block's props are its validated stored props plus `puck`, whose
// `metadata` is what `CmsContent` passes (spec 04, section 4.1): the store, for blocks that read
// Magento. Slot fields arrive as components.

export type ServerBlockProps<P> = Omit<P, "id"> & {
  readonly id: string;
  readonly puck: PuckContext;
  /** Its width and space on the page (`guarded`, D-133). */
  readonly placement?: BlockPlacement;
};

/**
 * Whether the block leads the page's tree (`CmsContent` passes its ID as `leadBlock`: the first block
 * that can show an image): its image is then the page's likely LCP element and is preloaded, the
 * page's one preload (spec 03).
 */
export function leadsPage(puck: PuckContext, id: string): boolean {
  return (puck.metadata as { leadBlock?: string }).leadBlock === id;
}

/**
 * Whether the block's heading is the page's `h1` (`CmsContent` passes its ID as `headingBlock`: a
 * leading Hero on a page that names no heading of its own, D-108).
 */
export function headsPage(puck: PuckContext, id: string): boolean {
  return (puck.metadata as { headingBlock?: string }).headingBlock === id;
}

/** The store `CmsContent` passed to `<Render metadata>`; a render without one is a bug. */
export function storeOf(puck: PuckContext): StoreContext {
  const store = (puck.metadata as { store?: StoreContext }).store;
  if (!store) throw new TypeError("CMS blocks rendered without the store in Puck's metadata");
  return store;
}
