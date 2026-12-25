import "server-only";

import type { Config } from "@puckeditor/core";

import { serverConfig } from "@/blocks/config.server";
import type { LinkListProps } from "@/blocks/LinkList/schema";
import { resolveLinks } from "@/blocks/LinkList/server";
import type { NoticeProps } from "@/blocks/Notice/schema";
import type { PromoProps } from "@/blocks/Promo/schema";
import type { RichTextProps } from "@/blocks/RichText/schema";
import { resolvePromo } from "@/blocks/Promo/server";
import type { ResolvedAction } from "@/blocks/shared/action-link";
import { resolveAction } from "@/blocks/shared/link.server";
import { blockSource, readTree } from "@/lib/cms/tree";
import { magentoHtmlOptions } from "@/lib/html/options";
import { sanitizeMagentoHtml } from "@/lib/html/sanitize";
import type { SafeHtml } from "@/lib/html/sanitize";
import type { CmsBlock, MenuExtra } from "@/lib/cms/types";
import type { StoreContext } from "@/lib/store/request";

// The global slots (spec 04, section 2): CMS blocks with fixed identifiers that the shop's chrome and
// the product page show in places of their own, not as a page of blocks. Each slot takes the blocks
// of the types it can show from the block's published tree, in order, and leaves out the rest; a
// block without a published tree shows nothing (D-114).

/** The identifiers of the global slots' CMS blocks. */
export const SLOTS = {
  announcement: "storefront-announcement",
  footer: "storefront-footer",
  navExtra: "storefront-nav-extra",
  deliveryNote: "storefront-delivery-note",
  contact: "storefront-contact",
} as const;

/** A global slot. */
export type SlotName = keyof typeof SLOTS;

/** The slot a CMS block fills, by its identifier; null for any other block. */
export function slotOf(identifier: string): SlotName | null {
  const names = Object.keys(SLOTS) as SlotName[];
  return names.find((name) => SLOTS[name] === identifier) ?? null;
}

const config: Config = serverConfig;

type SlotBlock = { readonly type: string; readonly props: Record<string, unknown> };

/** The valid blocks of a slot's published tree, validated as the live renderer does. */
function slotBlocks(block: CmsBlock): SlotBlock[] {
  if (!block.content) return [];
  const tree = readTree(block.content.json, block.content.schemaVersion, blockSource(block), {
    config,
  });
  return (tree?.content ?? []) as SlotBlock[];
}

function ofType<P>(blocks: readonly SlotBlock[], type: string): P[] {
  return blocks.flatMap((block) => (block.type === type ? [block.props as P] : []));
}

/** A line of text and its link (a Notice block). */
export type SlotNotice = { readonly text: string; readonly action: ResolvedAction | null };

/**
 * The announcement bar's or the delivery note's content: the first Notice block with text or a link;
 * null for nothing to show (no block, no published tree, or an empty one).
 */
export async function slotNotice(
  store: StoreContext,
  block: CmsBlock | null,
): Promise<SlotNotice | null> {
  if (!block) return null;
  for (const notice of ofType<NoticeProps>(slotBlocks(block), "Notice")) {
    const text = notice.text.trim();
    const action = await resolveAction(store, notice.action);
    if (text || action) return { text, action };
  }
  return null;
}

/** A column of the footer: a heading and its links. */
export type FooterColumn = { readonly heading: string; readonly links: readonly ResolvedAction[] };

/**
 * The footer's link columns after the shop's own (spec 04, section 2): one per LinkList block of
 * `storefront-footer` with a link left.
 */
export async function footerColumns(
  store: StoreContext,
  block: CmsBlock | null,
): Promise<FooterColumn[]> {
  if (!block) return [];
  const lists = ofType<LinkListProps>(slotBlocks(block), "LinkList");
  const columns = await Promise.all(
    lists.map(async (list) => ({
      heading: list.heading.trim(),
      links: await resolveLinks(store, list.links),
    })),
  );
  return columns.filter((column) => column.links.length > 0);
}

/**
 * The menu's extras from `storefront-nav-extra` (spec 04, section 2): its LinkList blocks (links under
 * "All {category}") and its Promo blocks (the panel's promotion), each for the category it names.
 */
export async function menuExtras(
  store: StoreContext,
  block: CmsBlock | null,
): Promise<MenuExtra[]> {
  if (!block) return [];
  const blocks = slotBlocks(block);
  const extras = await Promise.all(
    blocks.map(async (item): Promise<MenuExtra | null> => {
      if (item.type === "LinkList") {
        const list = item.props as LinkListProps;
        const links = await resolveLinks(store, list.links);
        return links.length > 0
          ? { kind: "links", category: list.category[0]?.uid ?? null, links }
          : null;
      }
      if (item.type === "Promo") {
        const props = item.props as PromoProps;
        const promo = await resolvePromo(store, props);
        return promo ? { kind: "promo", category: props.category[0]?.uid ?? null, promo } : null;
      }
      return null;
    }),
  );
  return extras.filter((extra) => extra !== null);
}

/**
 * The contact page's details from `storefront-contact` (spec 05 section 7; D-139): the HTML of its
 * RichText blocks, in order, each through the sanitiser as a RichText block on a page is (spec 04
 * section 9); one with no text or image (a cleared field's `<p></p>`) is left out. None for no block, no published tree or nothing in it.
 */
export function contactDetails(block: CmsBlock | null): SafeHtml[] {
  if (!block) return [];
  const options = magentoHtmlOptions();
  return ofType<RichTextProps>(slotBlocks(block), "RichText")
    .map((text) => sanitizeMagentoHtml(text.body, options))
    .filter(hasContent);
}

/**
 * Whether sanitised HTML shows anything: text other than whitespace, or an image. A cleared rich-text
 * field keeps its empty paragraph (`<p></p>`), which is no content.
 */
function hasContent(html: SafeHtml): boolean {
  if (/<img\b/i.test(html)) return true;
  const text = html.replace(/<[^>]*>/g, "").replace(/&nbsp;|&#160;/gi, " ");
  return text.trim().length > 0;
}
