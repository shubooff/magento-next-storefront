import "server-only";

import type { Config } from "@puckeditor/core";
import { Render } from "@puckeditor/core/rsc";
import { cache } from "react";
import type { ReactNode } from "react";

import { serverConfig } from "@/blocks/config.server";
import type { PageKind } from "@/blocks/shared/placement";
import type { PublishedContent } from "@/lib/cms/types";
import { readTree } from "@/lib/cms/tree";
import type { TreeSource } from "@/lib/cms/tree";
import type { StoreContext } from "@/lib/store/request";

// Validation has left only blocks the config knows, with props of their schema.
const config: Config = serverConfig;

/** Blocks that show no image: a page's LCP image is in the first block that is not one of these. */
const TEXT_ONLY = new Set([
  "UspBar",
  "RichText",
  "Notice",
  "LinkList",
  "SpecTable",
  "Banner",
  "Faq",
]);

/** Blocks that preload their image when they lead the tree (`leadsPage`); without one they show none. */
const PRELOADS_WHEN_LEADING = new Set(["Hero", "Image"]);

type TreeBlock = { readonly type: string; readonly props: { id: string; image?: unknown } };

/** Whether the block can show an image: not text-only, and not an Image or a Hero without one. */
function showsImage(block: TreeBlock): boolean {
  if (TEXT_ONLY.has(block.type)) return false;
  return !PRELOADS_WHEN_LEADING.has(block.type) || block.props.image != null;
}

/**
 * The block that leads the page: the first top-level block that can show an image, so a promises bar
 * or a notice above the Hero does not stop its image being the page's preloaded LCP image, and an
 * Image block or a Hero without an image does not keep the next block's image from it (#273).
 */
export function leadBlockId(content: readonly TreeBlock[]) {
  return content.find(showsImage)?.props.id;
}

/**
 * Read once per request: a category's block is read by the layout, which renders it, and by the
 * page, which decides from it whether the grid's first image is preloaded (`leadsWithImage`).
 */
const readContent = cache((json: string, schemaVersion: number, source: TreeSource) =>
  readTree(json, schemaVersion, source, { config }),
);

/**
 * Whether the tree, rendered with `lead`, preloads an image: its lead block (`leadBlockId`) is a
 * block that preloads when it leads (an Image block or a Hero, which lead only with an image). A category page then gives its block the page's
 * one preloaded image instead of the grid's first card (#273, D-131).
 */
export function leadsWithImage(content: PublishedContent, source: TreeSource): boolean {
  const tree = readContent(content.json, content.schemaVersion, source);
  if (!tree) return false;
  const id = leadBlockId(tree.content);
  const leading = tree.content.find((block) => block.props.id === id);
  return leading !== undefined && PRELOADS_WHEN_LEADING.has(leading.type);
}

/**
 * A published block tree on the live site (spec 04, section 4.2): Puck's server `<Render>` with the
 * server config, after our migrations and validation (`readTree`); each block has its own error
 * boundary (`blocks/config.server.tsx`). Blocks that read Magento take the store from `puck.metadata`.
 * Nothing at all is rendered for a tree with no valid block. `lead` says the tree starts the page (a
 * CMS page, the home page, a category's block that leads with an image, `leadsWithImage`): its lead
 * block's image (`leadBlockId`) is then preloaded as the page's LCP candidate. A product's block below
 * the page's own content passes false. `empty` is what a tree with no valid block shows instead of
 * nothing (the draft preview's note). `heading`: the page shows
 * no heading of its own, so the tree gives it its `h1` (D-108): a leading Hero's title, as the Home
 * boards draw it, or else this text for screen readers only. `page`: the full-width page the tree
 * is drawn on (the home page or a CMS page), whose defaults a block's width and space follow (D-133).
 */
export function CmsContent({
  content,
  source,
  store,
  lead = true,
  empty = null,
  heading,
  page,
}: {
  content: PublishedContent;
  source: TreeSource;
  store: StoreContext;
  lead?: boolean;
  empty?: ReactNode;
  heading?: string;
  page?: PageKind;
}) {
  const tree = readContent(content.json, content.schemaVersion, source);
  const hidden = heading === undefined ? null : <h1 className="sr-only">{heading}</h1>;
  if (!tree || tree.content.length === 0) {
    return (
      <>
        {hidden}
        {empty}
      </>
    );
  }
  const leadBlock = lead ? leadBlockId(tree.content) : undefined;
  // Only a Hero with a title can be the page's heading: the first block below text-only ones, with
  // or without an image (D-108); if it fails to render, its block boundary leaves the heading for
  // screen readers in its place (`guarded`, `blocks/config.server.tsx`).
  const first = lead ? tree.content.find((block) => !TEXT_ONLY.has(block.type)) : undefined;
  const headingBlock =
    heading !== undefined &&
    first?.type === "Hero" &&
    String((first.props as { title?: unknown }).title ?? "").trim() !== ""
      ? first.props.id
      : undefined;
  return (
    <>
      {headingBlock ? null : hidden}
      <Render
        config={config}
        data={tree}
        metadata={{ store, leadBlock, headingBlock, heading, page }}
      />
    </>
  );
}
