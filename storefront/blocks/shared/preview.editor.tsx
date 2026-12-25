"use client";

import { cn } from "cn";
import { useEffect, useState } from "react";
import type { ReactNode } from "react";

import { categoryTilesByUid, productTilesBySku } from "@/blocks/fields/editor";
import type { StripBrand } from "@/blocks/BrandStrip/view";
import type { ResolvedAction } from "@/blocks/shared/action-link";
import type { CategoryRef, CmsLink, ProductRef } from "@/blocks/fields/schema";
import { BUTTON_STYLES } from "@/blocks/shared/action";
import type { Action, ButtonStyle } from "@/blocks/shared/action";
import type { BlockPlacement } from "@/blocks/shared/placement";
import type { CategoryTile, ProductTile } from "@/lib/catalog/types";
import type { SlotName } from "@/lib/cms/slots";
import type { MoneyFormat } from "@/lib/format/money";
import { createTranslator } from "@/lib/i18n/translate";
import type { Translate } from "@/lib/i18n/translate";
import { en } from "@/messages/en";

// What the editor canvas shows for Magento data (spec 04, section 4.1): blocks render their shared
// view with preview data from here. The browser never calls Magento (rule 12): products and categories
// come from P3-7's editor lookups (`/editor/api/products/by-sku`, `/editor/api/categories/by-uid`)
// and are never put into the stored props (no `resolveData`). Until a lookup answers, or when it
// cannot, a product or category is previewed from its stored reference (name, no image or price).
// A category grid's products have no lookup and show as placeholders.

/**
 * The page the content sits in on the shop, which the canvas draws around the blocks (#329): a CMS
 * page in the page column under its breadcrumb and heading, the store's home page full width, a
 * global slot's block in its place (#354), another block on the first category or product page that
 * shows it, else in a neutral frame (as the
 * full-page preview draws them).
 */
export type EditorFrame =
  | {
      readonly kind: "page";
      readonly title: string;
      readonly heading: string | null;
      /** The line under the heading; the shop shows it only with one. */
      readonly description: string | null;
    }
  | { readonly kind: "home"; readonly heading: string | null }
  | { readonly kind: "block" }
  | { readonly kind: "area"; readonly area: SlotName }
  | BlockPlace;

/** The category page or product page a block is drawn on (#354): the first that selects it. */
export type BlockPlace = {
  readonly kind: "category" | "product";
  readonly name: string;
  /** Other categories and products that select it, by name, and how many are not named. */
  readonly others: readonly string[];
  readonly more: number;
};

/** What the editor page passes to Puck as `metadata`, for the canvas's previews. */
export type EditorMetadata = {
  readonly mediaOrigin: string;
  readonly money: MoneyFormat;
  /** The store's brands with their links, for the BrandStrip (none when they could not be read). */
  readonly brands: readonly StripBrand[];
  /** The global slot whose block the document is (the footer's columns, the menu's extras), if any. */
  readonly slot: SlotName | null;
  readonly frame: EditorFrame;
};

/** The canvas's metadata from Puck's `puck` prop. */
export function editorMetadata(puck: { metadata?: unknown } | undefined): EditorMetadata {
  const metadata = (puck?.metadata ?? {}) as Partial<EditorMetadata>;
  return {
    mediaOrigin: metadata.mediaOrigin ?? "",
    money: metadata.money ?? { locale: "en-US", currency: "USD" },
    brands: metadata.brands ?? [],
    slot: metadata.slot ?? null,
    frame: metadata.frame ?? { kind: "block" },
  };
}

/**
 * The previews' `t()`. The editor's client code is English (D-129): it imports `messages/en` itself,
 * since `lib/i18n/messages.ts` (every catalogue) is server-only.
 */
const translate = createTranslator(en);

export function editorTranslate(): Translate {
  return translate;
}

/** Tiles for the referenced products, from the references alone. */
export function previewProducts(refs: readonly ProductRef[]): ProductTile[] {
  return refs
    .filter((ref) => ref.sku.trim() !== "")
    .map((ref) => ({
      uid: ref.id ? String(ref.id) : ref.sku,
      sku: ref.sku,
      name: ref.name || ref.sku,
      urlKey: "",
      image: null,
      price: null,
      attributes: [],
      swatches: null,
    }));
}

/** Category tiles for the referenced categories, from the references alone. */
export function previewCategories(refs: readonly CategoryRef[]): CategoryTile[] {
  return refs
    .filter((ref) => ref.uid.trim() !== "")
    .map((ref) => ({
      uid: ref.uid,
      id: ref.id,
      name: ref.name || ref.uid,
      path: `/${ref.url_path}`,
      image: null,
    }));
}

type Lookup<T> = (
  keys: readonly string[],
  signal?: AbortSignal,
) => Promise<{ ok: true; items: T[]; missing: string[] } | { ok: false }>;

/** Preview data: the lookup's items, or the fallback, and the references the lookup did not find. */
export type Preview<T> = { readonly items: T[]; readonly missing: readonly string[] };

/** The lookup's answer for `keys` once it has one, else `fallback`; asked again when the keys change. */
function useLookup<T>(lookup: Lookup<T>, keys: readonly string[], fallback: T[]): Preview<T> {
  const key = keys.join("\n");
  const [answer, setAnswer] = useState<{ key: string; preview: Preview<T> } | null>(null);
  useEffect(() => {
    if (!key) return;
    const controller = new AbortController();
    lookup(key.split("\n"), controller.signal)
      .then((result) => {
        if (result.ok && !controller.signal.aborted) {
          setAnswer({ key, preview: { items: result.items, missing: result.missing } });
        }
      })
      .catch(() => undefined);
    return () => controller.abort();
  }, [lookup, key]);
  return answer?.key === key ? answer.preview : { items: fallback, missing: [] };
}

/** Tiles for the referenced products: the lookup's (missing ones dropped), or from the references. */
export function usePreviewProducts(refs: readonly ProductRef[]): Preview<ProductTile> {
  const fallback = previewProducts(refs);
  return useLookup(
    productTilesBySku,
    fallback.map((tile) => tile.sku),
    fallback,
  );
}

/** Tiles for the referenced categories: the lookup's (missing ones dropped), or from the references. */
export function usePreviewCategories(refs: readonly CategoryRef[]): Preview<CategoryTile> {
  const fallback = previewCategories(refs);
  return useLookup(
    categoryTilesByUid,
    fallback.map((tile) => tile.uid),
    fallback,
  );
}

/** The stored names of the references whose key (SKU or UID) a lookup reported missing. */
export function missingNames<T>(
  refs: readonly T[],
  missing: readonly string[],
  key: (ref: T) => string,
  name: (ref: T) => string,
): string[] {
  const gone = new Set(missing.map((value) => value.toLowerCase()));
  return refs.filter((ref) => gone.has(key(ref).toLowerCase())).map(name);
}

/**
 * The references a lookup did not find (spec 04, section 6): the shop drops them at render, so the
 * canvas says which, above the block's preview, with the names the editor stored.
 */
export function EditorMissing({
  names,
  children,
  placement,
}: {
  names: readonly string[];
  children: ReactNode;
  /** The block's placement: the wrapper is then the canvas's top-level element, so it carries it. */
  placement?: BlockPlacement;
}) {
  if (names.length === 0) return <>{children}</>;
  return (
    <div data-width={placement?.width} className={cn(placement?.className, "flex flex-col gap-2")}>
      <p
        role="status"
        data-editor-missing=""
        className={cn(
          "rounded-md border border-dashed border-warning px-3 py-2 text-sm text-warning",
          // A full-width or edge-to-edge block's note stays in the page column.
          "band:page-inset edge:mx-4 md:edge:mx-8",
        )}
      >
        {translate("blocks.fields.missing", { items: names.join(", ") })}
      </p>
      {children}
    </div>
  );
}
/** A link's URL in the canvas, where links are not followed: a product's URL key is not known. */
export function previewHref(link: CmsLink | null): string | null {
  if (!link) return null;
  switch (link.kind) {
    case "product":
      return "#";
    case "category":
      return `/${link.url_path}`;
    case "cms":
      return `/${link.identifier}`;
    case "url":
      return link.url;
  }
}

/** A call to action on the canvas, a button keeping its style when it is a valid one (D-137). */
export function previewAction(
  action: (Action & { readonly style?: ButtonStyle }) | undefined,
): ResolvedAction | null {
  const label = action?.label.trim() ?? "";
  const href = previewHref(action?.link ?? null);
  if (!label || !href) return null;
  const style = action?.style;
  return style && (BUTTON_STYLES as readonly string[]).includes(style)
    ? { label, href, style }
    : { label, href };
}

/**
 * What the canvas shows for a block that would render nothing on the live site (no products, rows
 * or questions yet), so it can still be seen and selected; on a full-width page, in the page column
 * unless the block is drawn edge to edge (D-133).
 */
export function EditorEmpty({ block, placement }: { block: string; placement?: BlockPlacement }) {
  return (
    <div
      data-editor-empty=""
      data-width={placement?.width}
      className={cn(
        placement?.className,
        placement?.width === "full" && "top:page-pad",
        "rounded-lg border border-dashed px-4 py-8 text-center text-sm text-muted-foreground",
      )}
    >
      {translate("blocks.fields.empty", { block })}
    </div>
  );
}
