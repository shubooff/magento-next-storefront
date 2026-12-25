"use client";

import type { CustomField } from "@puckeditor/core";

import { MAX_CATEGORY_REFS, MAX_PRODUCT_REFS } from "@/blocks/fields/schema";
import type {
  CategoryRef,
  CmsImage,
  CmsLink,
  CmsLinkKind,
  CmsVideo,
  ImageAspect,
  ProductRef,
} from "@/blocks/fields/schema";
import { CategoryPicker } from "@/components/editor/fields/category-picker";
import {
  categoryTilesByUid as fetchCategoryTiles,
  productTilesBySku as fetchProductTiles,
} from "@/components/editor/fields/editor-api";
import type { ApiResult } from "@/components/editor/fields/editor-api";
import { ImageField } from "@/components/editor/fields/image-field";
import { AnchorField } from "@/components/editor/fields/anchor-field";
import { VideoField } from "@/components/editor/fields/video-field";
import { LinkField } from "@/components/editor/fields/link-field";
import { useMediaOrigin as useEditorMediaOrigin } from "@/components/editor/fields/media-origin";
import { ProductPicker } from "@/components/editor/fields/product-picker";
import type { CategoryTile, ProductTile } from "@/lib/catalog/types";
import { en } from "@/messages/en";

// The editor's custom Puck fields for any block (spec 04, section 4.5). Each stores the value its
// schema in `blocks/fields/schema.ts` describes, and nothing more. Import only from the editor config
// and a block's `editor.tsx`: this module is editor code (`pnpm check:bundles`).

/** Products by reference, `{ sku, id, name }[]`, at most `max` (48, the listing maximum). Default `[]`. */
export function productPickerField({
  label,
  max = MAX_PRODUCT_REFS,
}: {
  label: string;
  max?: number;
}): CustomField<ProductRef[]> {
  return {
    type: "custom",
    label,
    render: ({ value, onChange, readOnly }) => (
      <ProductPicker
        label={label}
        max={Math.min(max, MAX_PRODUCT_REFS)}
        value={value}
        onChange={onChange}
        readOnly={readOnly}
      />
    ),
  };
}

/** Categories by reference, `{ uid, id, name, url_path }[]`, at most `max` (48). Default `[]`. */
export function categoryPickerField({
  label,
  max = MAX_CATEGORY_REFS,
}: {
  label: string;
  max?: number;
}): CustomField<CategoryRef[]> {
  return {
    type: "custom",
    label,
    render: ({ value, onChange, readOnly }) => (
      <CategoryPicker
        label={label}
        max={Math.min(max, MAX_CATEGORY_REFS)}
        value={value}
        onChange={onChange}
        readOnly={readOnly}
      />
    ),
  };
}

/** A link to a product, category or CMS page by reference, or a typed URL; `null` for none. */
export function linkField({
  label,
  kinds,
}: {
  label: string;
  kinds?: readonly CmsLinkKind[];
}): CustomField<CmsLink | null> {
  return {
    type: "custom",
    label,
    render: ({ value, onChange, readOnly }) => (
      <LinkField
        label={label}
        kinds={kinds}
        value={value}
        onChange={onChange}
        readOnly={readOnly}
      />
    ),
  };
}

/**
 * An uploaded image, `{ path, width, height, alt }`, with its focal point (`focus`, unless the block
 * draws it uncropped) and its frame (`aspect`, one of `aspects`; none is the block's own frame,
 * `frame`) when the block offers them (#331, D-137); `null` for none.
 */
export function imageField<V extends CmsImage | null = CmsImage | null>({
  label,
  focus = true,
  frame,
  aspects = [],
}: {
  label: string;
  focus?: boolean;
  frame?: ImageAspect;
  aspects?: readonly ImageAspect[];
}): CustomField<V> {
  return {
    type: "custom",
    label,
    // Puck keeps a custom field's first render until its key changes: another frame, another field.
    ...(frame ? { key: frame } : {}),
    render: ({ value, onChange, readOnly }) => (
      <ImageField
        label={label}
        value={value}
        onChange={(image) => onChange(image as V)}
        readOnly={readOnly}
        focus={focus}
        frame={frame}
        aspects={aspects}
      />
    ),
  };
}

/** An uploaded video, `{ path }`; `null` for none (#227). */
export function videoField({ label }: { label: string }): CustomField<CmsVideo | null> {
  return {
    type: "custom",
    label,
    render: ({ value, onChange, readOnly }) => (
      <VideoField label={label} value={value} onChange={onChange} readOnly={readOnly} />
    ),
  };
}

/** A block's anchor (#332, D-242); empty for none. */
export function anchorField(): CustomField<string> {
  return {
    type: "custom",
    label: en.blocks.anchor.label,
    render: ({ value, onChange, readOnly }) => (
      <AnchorField value={value} onChange={onChange} readOnly={readOnly} />
    ),
  };
}

/** Magento's media origin in the editor, for a block's `editor.tsx` that shows an image. */
export function useMediaOrigin(): string {
  return useEditorMediaOrigin();
}

/**
 * Preview data for a block's editor render (spec 04, sections 4.1 and 6): the referenced products as
 * the shop's listing tiles (`ProductCard`'s data), in the order given, and the SKUs Magento does not
 * show. Through `/editor/api/products/by-sku`, uncached, at most 48.
 */
export function productTilesBySku(
  skus: readonly string[],
  signal?: AbortSignal,
): Promise<ApiResult<{ items: ProductTile[]; missing: string[] }>> {
  return fetchProductTiles(skus, signal);
}

/** The referenced categories as category tiles, and the uids Magento does not show. At most 48. */
export function categoryTilesByUid(
  uids: readonly string[],
  signal?: AbortSignal,
): Promise<ApiResult<{ items: CategoryTile[]; missing: string[] }>> {
  return fetchCategoryTiles(uids, signal);
}
